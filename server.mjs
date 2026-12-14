import express from 'express';
import cors from 'cors';
import fs from 'fs';
import crypto from 'crypto';
import PDFDocument from 'pdfkit';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DATA_DIR = path.join(__dirname, 'data');
const DB_FILE = path.join(DATA_DIR, 'yavoy-db.json');
const STORES_FILE = path.join(__dirname, 'stores.json');

const ADMIN_REPORT_WEBHOOK = process.env.ADMIN_REPORT_WEBHOOK || null;
const TELEGRAM_BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN || "9102586676:AAEbtykVOWa6MDGWCzg2KS68CJfTOLanoCo";
const TELEGRAM_CHAT_ID = process.env.TELEGRAM_CHAT_ID || "9269949108";

function normalizePhone(p = '') {
  return String(p).replace(/\D/g, '');
}

function hashSecret(val) {
  return crypto.createHash('sha256').update(String(val)).digest('hex');
}

function genCode(len = 6) {
  const max = 10 ** len;
  return String(crypto.randomInt(0, max)).padStart(len, '0');
}

function createId(prefix) {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

function formatCOP(amount = 0) {
  return `$${Number(amount || 0).toLocaleString('es-CO')}`;
}

async function enviarTelegram(texto) {
  if (!TELEGRAM_BOT_TOKEN || !TELEGRAM_CHAT_ID || !texto) return false;
  try {
    const res = await fetch(`https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: TELEGRAM_CHAT_ID, text: texto }),
    });
    return res.ok;
  } catch (err) {
    console.error('Error enviando a Telegram:', err.message);
    return false;
  }
}

async function dispatchChannelCode({ email, phone, message, code }) {
  const deliveries = [];

  if (email && process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS) {
    try {
      const nodemailer = await import('nodemailer');
      const transporter = nodemailer.createTransport({
        host: process.env.SMTP_HOST,
        port: Number(process.env.SMTP_PORT || 587),
        secure: process.env.SMTP_SECURE === 'true',
        auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
      });
      await transporter.sendMail({
        from: process.env.SMTP_FROM || process.env.SMTP_USER,
        to: email,
        subject: '¡Ya voy! — Código de confirmación',
        text: `${message}. Código: ${code}`,
      });
      deliveries.push({ channel: 'email', to: email, sent: true });
    } catch (err) {
      console.error('Error SMTP:', err.message);
      deliveries.push({ channel: 'email', to: email, sent: false });
    }
  }

  if (phone && process.env.WHATSAPP_WEBHOOK_URL) {
    try {
      const r = await fetch(process.env.WHATSAPP_WEBHOOK_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone: normalizePhone(phone), code, message }),
      });
      deliveries.push({ channel: 'whatsapp', to: normalizePhone(phone), sent: r.ok });
    } catch (err) {
      console.error('Error Webhook WhatsApp:', err.message);
      deliveries.push({ channel: 'whatsapp', to: normalizePhone(phone), sent: false });
    }
  }

  const tgSent = await enviarTelegram(`🔐 ${message}\nMedio: ${email || ''} ${normalizePhone(phone || '')}\nCódigo: ${code}`);
  deliveries.push({ channel: 'telegram', to: TELEGRAM_CHAT_ID, sent: tgSent });

  console.log(`[YAVOY CODE] ${message} -> ${code}`, deliveries);
  return deliveries;
}

function defaultDb() {
  return {
    stores: {
      'tienda-ferre': {
        storeId: 'tienda-ferre',
        name: 'Tienda Ferre',
        barrio: 'Pinares',
        phone: '3001112233',
        pin: '1234',
        status: 'closed',
        currentShiftId: null,
      },
    },
    shifts: {},
    clients: [
      {
        id: 'CLI-01',
        name: 'Laura Gómez',
        email: 'cliente@yavoy.co',
        phone: '3005551122',
        addr: 'Cra 80 # 13A-40 · Pinares',
        passHash: hashSecret('123456'),
        verified: true,
      },
    ],
    couriers: [
      {
        id: 'DOM-01',
        name: 'Mateo R.',
        cedula: '1001234567',
        phone: '3104449988',
        vehicle: 'Moto',
        plate: 'ABC12D',
        online: true,
        deliveredToday: 9,
        earnedToday: 54000,
      },
    ],
    otps: {},
  };
}


function loadDb() {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  if (!fs.existsSync(DB_FILE)) {
    const initial = defaultDb();
    fs.writeFileSync(DB_FILE, JSON.stringify(initial, null, 2));
    return initial;
  }
  try {
    const parsed = JSON.parse(fs.readFileSync(DB_FILE, 'utf8'));
    return { ...defaultDb(), ...parsed };
  } catch {
    const initial = defaultDb();
    fs.writeFileSync(DB_FILE, JSON.stringify(initial, null, 2));
    return initial;
  }
}

function saveDb(data) {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(DB_FILE, JSON.stringify(data, null, 2));
}

function syncStoresJson(data) {
  try {
    const list = Object.values(data.stores || {}).map((s) => ({
      id: s.storeId || s.id,
      name: s.name,
      pin: s.pin,
      barrio: s.barrio || '',
      phone: s.phone || '',
    }));
    fs.writeFileSync(STORES_FILE, JSON.stringify(list, null, 2));
  } catch (err) {
    console.error('Error sincronizando stores.json:', err.message);
  }
}

const db = loadDb();

const app = express();
app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));
app.use(express.static(__dirname));

app.use((req, res, next) => {
  res.header('Access-Control-Allow-Origin', '*');
  next();
});

function buildSummaryText(store, shift, eventType = 'RESUMEN') {
  const deliveries = shift?.deliveries || [];
  const lines = [
    `¡Ya voy! — ${eventType} (${store.name})`,
    `Fecha: ${shift?.date || new Date().toISOString().slice(0, 10)}`,
    `Estado tienda: ${String(store.status || 'closed').toUpperCase()}`,
    `Total domicilios del día: ${deliveries.length}`,
    '',
    'Detalle uno por uno:',
  ];

  if (deliveries.length === 0) {
    lines.push('No hay domicilios asignados registrados en este turno.');
  } else {
    deliveries.forEach((d, idx) => {
      lines.push(
        `${idx + 1}. Pedido ${d.orderId} · ${d.assignedAt} · Barrio: ${d.neighborhood} · Domiciliario: ${d.courierName} · Pedido: ${formatCOP(d.orderTotal)} · Domicilio: ${formatCOP(d.deliveryFee)} · Estado: ${d.dispatchStatus}`
      );
    });
  }

  return lines.join('\n');
}

async function sendAdminReport(payload) {
  if (TELEGRAM_BOT_TOKEN && TELEGRAM_CHAT_ID) {
    const ok = await enviarTelegram(payload.summaryText);
    return { sent: ok, channel: 'telegram' };
  }

  if (!ADMIN_REPORT_WEBHOOK) {
    return { sent: false, reason: 'no_webhook_or_telegram_configured' };
  }

  try {
    const res = await fetch(ADMIN_REPORT_WEBHOOK, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    return { sent: res.ok, channel: 'webhook', status: res.status };
  } catch (err) {
    return { sent: false, channel: 'webhook', error: err.message };
  }
}

function getTargetShift(storeId, shiftId) {
  const store = db.stores[storeId];
  if (!store) return null;

  if (shiftId && db.shifts[shiftId]) return db.shifts[shiftId];
  if (store.currentShiftId && db.shifts[store.currentShiftId]) {
    return db.shifts[store.currentShiftId];
  }

  const storeShifts = Object.values(db.shifts)
    .filter((s) => s.storeId === storeId)
    .sort((a, b) => (b.openedAt || '').localeCompare(a.openedAt || ''));

  return storeShifts[0] || null;
}

/* ==================== OTP, REGISTRO Y LOGIN SIN DUPLICADOS ==================== */

app.post('/api/auth/request-otp', async (req, res) => {
  const { role, purpose, email, phone } = req.body || {};
  const cleanEmail = String(email || '').trim().toLowerCase();
  const cleanPhone = normalizePhone(phone);
  const identifier = cleanEmail || cleanPhone;

  if (!identifier) {
    return res.status(400).json({ ok: false, error: 'Indica correo o celular para enviar el código.' });
  }

  if (purpose === 'register') {
    if (role === 'cliente' && db.clients.some((c) => c.email.toLowerCase() === cleanEmail || (cleanPhone && normalizePhone(c.phone) === cleanPhone))) {
      return res.status(409).json({ ok: false, error: 'Ese correo o celular ya está registrado. Usa otros datos.' });
    }
    if (role === 'domiciliario' && cleanPhone && db.couriers.some((d) => normalizePhone(d.phone) === cleanPhone)) {
      return res.status(409).json({ ok: false, error: 'Ese celular ya está registrado en otro domiciliario.' });
    }
  }

  const code = genCode(6);
  const key = `${role}:${purpose}:${identifier}`;
  db.otps[key] = { code, expiresAt: Date.now() + 10 * 60 * 1000 };
  saveDb(db);

  const deliveries = await dispatchChannelCode({
    email: cleanEmail,
    phone: cleanPhone,
    message: `Código de confirmación (${role} - ${purpose})`,
    code,
  });

  const externalSent = deliveries.some((d) => d.channel !== 'telegram' && d.sent);
  return res.json({
    ok: true,
    deliveries,
    devCode: externalSent ? undefined : code,
    message: externalSent
      ? 'Código enviado a tu medio de contacto.'
      : `Código generado: ${code} (también enviado a Telegram/consola).`,
  });
});

app.post('/api/cliente/register', (req, res) => {
  const { name, email, phone, addr, password, otp } = req.body || {};
  const cleanEmail = String(email || '').trim().toLowerCase();
  const cleanPhone = normalizePhone(phone);

  if (!name || !cleanEmail || !password) {
    return res.status(400).json({ ok: false, error: 'Nombre, correo y contraseña son obligatorios.' });
  }

  if (db.clients.some((c) => c.email.toLowerCase() === cleanEmail)) {
    return res.status(409).json({ ok: false, error: 'Ese correo ya está registrado. Usa otro correo.' });
  }
  if (cleanPhone && db.clients.some((c) => normalizePhone(c.phone) === cleanPhone)) {
    return res.status(409).json({ ok: false, error: 'Ese celular ya está registrado. Usa otro número.' });
  }

  const otpKey = `cliente:register:${cleanEmail}`;
  const rec = db.otps[otpKey];
  if (!rec || rec.code !== String(otp || '').trim() || Date.now() > rec.expiresAt) {
    return res.status(400).json({ ok: false, error: 'Código de confirmación inválido o vencido.' });
  }

  const client = {
    id: createId('CLI'),
    name: String(name).trim(),
    email: cleanEmail,
    phone: cleanPhone,
    addr: String(addr || '').trim(),
    passHash: hashSecret(password),
    verified: true,
  };

  db.clients.push(client);
  delete db.otps[otpKey];
  saveDb(db);

  return res.json({
    ok: true,
    client: { id: client.id, name: client.name, email: client.email, phone: client.phone, addr: client.addr },
  });
});

app.post('/api/cliente/login', (req, res) => {
  const { email, password } = req.body || {};
  const cleanEmail = String(email || '').trim().toLowerCase();
  const client = db.clients.find((c) => c.email.toLowerCase() === cleanEmail);
  if (!client || client.passHash !== hashSecret(password || '')) {
    return res.status(401).json({ ok: false, error: 'Correo o contraseña incorrectos.' });
  }
  return res.json({
    ok: true,
    client: { id: client.id, name: client.name, email: client.email, phone: client.phone, addr: client.addr },
  });
});

app.post('/api/cliente/reset-password', (req, res) => {
  const { email, otp, newPassword } = req.body || {};
  const cleanEmail = String(email || '').trim().toLowerCase();
  if (!cleanEmail || !newPassword || String(newPassword).length < 4) {
    return res.status(400).json({ ok: false, error: 'Ingresa correo y nueva contraseña (mín. 4 caracteres).' });
  }
  const otpKey = `cliente:recover:${cleanEmail}`;
  const rec = db.otps[otpKey];
  if (!rec || rec.code !== String(otp || '').trim() || Date.now() > rec.expiresAt) {
    return res.status(400).json({ ok: false, error: 'Código OTP inválido o vencido.' });
  }
  const client = db.clients.find((c) => c.email.toLowerCase() === cleanEmail);
  if (!client) {
    return res.status(404).json({ ok: false, error: 'No existe una cuenta con ese correo.' });
  }
  client.passHash = hashSecret(newPassword);
  delete db.otps[otpKey];
  saveDb(db);
  return res.json({ ok: true, message: 'Contraseña actualizada.' });
});

app.post('/api/store/register', (req, res) => {
  const { name, barrio, phone, pin } = req.body || {};
  const cleanName = String(name || '').trim();
  const cleanPhone = normalizePhone(phone);
  const cleanPin = String(pin || '').trim();

  if (!cleanName || !/^\d{4,6}$/.test(cleanPin)) {
    return res.status(400).json({ ok: false, error: 'Nombre de tienda y PIN numérico (4 a 6 dígitos) son obligatorios.' });
  }

  const allStores = Object.values(db.stores || {});
  if (allStores.some((s) => String(s.name || '').toLowerCase() === cleanName.toLowerCase())) {
    return res.status(409).json({ ok: false, error: 'Ya existe una tienda con ese nombre. Usa otro.' });
  }
  if (allStores.some((s) => String(s.pin || '').trim() === cleanPin)) {
    return res.status(409).json({ ok: false, error: 'Ese PIN ya está en uso por otra tienda. Elige otro PIN.' });
  }
  if (cleanPhone && allStores.some((s) => normalizePhone(s.phone) === cleanPhone)) {
    return res.status(409).json({ ok: false, error: 'Ese celular ya está registrado en otra tienda.' });
  }

  const storeId = createId('tienda');
  const store = {
    storeId,
    name: cleanName,
    barrio: String(barrio || '').trim(),
    phone: cleanPhone,
    pin: cleanPin,
    status: 'closed',
    currentShiftId: null,
  };

  db.stores[storeId] = store;
  saveDb(db);
  syncStoresJson(db);

  return res.json({ ok: true, store: { id: storeId, ...store } });
});

app.post('/api/domi/login', (req, res) => {
  const { cedula } = req.body || {};
  const cleanCc = String(cedula || '').replace(/\D/g, '');
  if (!/^\d{5,12}$/.test(cleanCc)) {
    return res.status(400).json({ ok: false, error: 'Ingresa una cédula válida.' });
  }
  const courier = db.couriers.find((d) => d.cedula === cleanCc);
  if (!courier) {
    return res.status(404).json({ ok: false, error: 'Esa cédula no está registrada. Usa Registrarme como domi.' });
  }
  return res.json({ ok: true, courier });
});

app.post('/api/domi/register', (req, res) => {
  const { name, cedula, phone, vehicle, plate, otp } = req.body || {};
  const cleanCc = String(cedula || '').replace(/\D/g, '');
  const cleanPhone = normalizePhone(phone);
  const cleanPlate = String(plate || '').trim().toUpperCase();

  if (!name || !/^\d{5,12}$/.test(cleanCc)) {
    return res.status(400).json({ ok: false, error: 'Nombre y cédula válida son obligatorios.' });
  }

  if (db.couriers.some((d) => d.cedula === cleanCc)) {
    return res.status(409).json({ ok: false, error: 'Esa cédula ya está registrada. Usa otra cédula.' });
  }
  if (cleanPhone && db.couriers.some((d) => normalizePhone(d.phone) === cleanPhone)) {
    return res.status(409).json({ ok: false, error: 'Ese celular ya está registrado en otro domiciliario.' });
  }
  if (cleanPlate && db.couriers.some((d) => (d.plate || '').toUpperCase() === cleanPlate)) {
    return res.status(409).json({ ok: false, error: 'Esa placa ya está registrada. Usa otra placa.' });
  }

  const otpKey = `domiciliario:register:${cleanPhone || cleanCc}`;
  const rec = db.otps[otpKey];
  if (!rec || rec.code !== String(otp || '').trim() || Date.now() > rec.expiresAt) {
    return res.status(400).json({ ok: false, error: 'Código OTP inválido o vencido.' });
  }

  const courier = {
    id: createId('DOM'),
    name: String(name).trim(),
    cedula: cleanCc,
    phone: cleanPhone,
    vehicle: vehicle || 'Moto',
    plate: cleanPlate,
    online: true,
    deliveredToday: 0,
    earnedToday: 0,
  };

  db.couriers.push(courier);
  delete db.otps[otpKey];
  saveDb(db);

  return res.json({ ok: true, courier });
});

/* ==================== TURNOS, DOMICILIOS Y REPORTES ==================== */

app.post('/api/stores/:storeId/open', async (req, res) => {
  const store = db.stores[req.params.storeId];
  if (!store) return res.status(404).json({ error: 'Tienda no encontrada' });

  const now = new Date();
  const shiftId = createId('shift');
  const shift = {
    shiftId,
    storeId: store.storeId,
    date: now.toISOString().slice(0, 10),
    openedAt: now.toISOString(),
    closedAt: null,
    status: 'open',
    deliveries: [],
  };

  db.shifts[shiftId] = shift;
  store.status = 'open';
  store.currentShiftId = shiftId;
  saveDb(db);

  const summaryText = buildSummaryText(store, shift, 'APERTURA DE TIENDA');
  const adminNotification = await sendAdminReport({
    event: 'STORE_OPEN',
    storeId: store.storeId,
    storeName: store.name,
    shiftId,
    totalDeliveries: 0,
    summaryText,
    deliveries: [],
  });

  return res.json({
    ok: true,
    store,
    shift,
    totalDeliveries: 0,
    summaryText,
    adminNotification,
  });
});

app.post('/api/stores/:storeId/assign-delivery', async (req, res) => {
  const store = db.stores[req.params.storeId];
  if (!store) return res.status(404).json({ error: 'Tienda no encontrada' });

  const shift = getTargetShift(store.storeId, req.body.shiftId);
  if (!shift || shift.status !== 'open') {
    return res.status(400).json({ error: 'La tienda no tiene una jornada abierta activa' });
  }

  const now = new Date();
  const deliveryPin = genCode(4);
  const delivery = {
    orderId: req.body.orderId || createId('YV'),
    assignedAt: req.body.assignedAt || now.toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit' }),
    neighborhood: req.body.neighborhood || 'Barrio por confirmar',
    courierName: req.body.courierName || 'Domiciliario asignado',
    orderTotal: Number(req.body.orderTotal || 0),
    deliveryFee: Number(req.body.deliveryFee || 0),
    dispatchStatus: req.body.dispatchStatus || 'ENCONTRAMOS REPARTIDOR',
    deliveryPin,
  };

  shift.deliveries.push(delivery);
  saveDb(db);

  await dispatchChannelCode({
    email: req.body.clientEmail || '',
    phone: req.body.clientPhone || '',
    message: `Pedido ${delivery.orderId} en camino. PIN de entrega`,
    code: deliveryPin,
  });

  return res.json({
    ok: true,
    storeId: store.storeId,
    shiftId: shift ? shift.shiftId : null,
    totalDeliveries: shift.deliveries.length,
    delivery,
    deliveries: shift.deliveries,
  });
});

app.post('/api/stores/:storeId/close', async (req, res) => {
  const store = db.stores[req.params.storeId];
  if (!store) return res.status(404).json({ error: 'Tienda no encontrada' });

  const shift = getTargetShift(store.storeId, req.body.shiftId);
  if (!shift) return res.status(404).json({ error: 'No hay turno para cerrar' });

  shift.closedAt = new Date().toISOString();
  shift.status = 'closed';
  store.status = 'closed';
  store.currentShiftId = null;
  saveDb(db);

  const summaryText = buildSummaryText(store, shift, 'CIERRE DE TIENDA');
  const adminNotification = await sendAdminReport({
    event: 'STORE_CLOSE',
    storeId: store.storeId,
    storeName: store.name,
    shiftId: shift ? shift.shiftId : null,
    totalDeliveries: shift.deliveries.length,
    summaryText,
    deliveries: shift.deliveries,
  });

  return res.json({
    ok: true,
    store,
    shift,
    totalDeliveries: shift.deliveries.length,
    summaryText,
    adminNotification,
  });
});

app.get('/api/stores/:storeId/summary', (req, res) => {
  const store = db.stores[req.params.storeId];
  if (!store) return res.status(404).json({ error: 'Tienda no encontrada' });

  const shift = getTargetShift(store.storeId, req.query.shiftId);
  if (!shift) {
    return res.json({
      ok: true,
      store,
      totalDeliveries: 0,
      deliveries: [],
      summaryText: `¡Ya voy! — ${store.name}\nTotal domicilios del día: 0\nSin registros aún.`,
    });
  }

  const label = (req.query.type || 'RESUMEN').toUpperCase();
  const summaryText = buildSummaryText(store, shift, label);

  return res.json({
    ok: true,
    store,
    shift,
    totalDeliveries: shift.deliveries.length,
    deliveries: shift.deliveries,
    summaryText,
  });
});

app.get('/api/stores/:storeId/summary.pdf', (req, res) => {
  const store = db.stores[req.params.storeId];
  if (!store) return res.status(404).json({ error: 'Tienda no encontrada' });

  const shift = getTargetShift(store.storeId, req.query.shiftId);
  const deliveries = shift?.deliveries || [];

  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader(
    'Content-Disposition',
    `attachment; filename="resumen-${store.storeId}-${shift?.date || 'hoy'}.pdf"`
  );

  const doc = new PDFDocument({ margin: 40 });
  doc.pipe(res);

  doc.fontSize(18).fillColor('#00A859').text('¡Ya voy! — Historial de Domicilios', { align: 'left' });
  doc.moveDown(0.5);
  doc.fontSize(11).fillColor('#111111').text(`Tienda: ${store.name} (${store.storeId})`);
  doc.text(`Fecha: ${shift?.date || new Date().toISOString().slice(0, 10)}`);
  doc.text(`Estado actual de tienda: ${String(store.status || 'closed').toUpperCase()}`);
  doc.text(`Total domicilios del día: ${deliveries.length}`);
  doc.moveDown(1);

  if (deliveries.length === 0) {
    doc.fontSize(11).fillColor('#444444').text('No hay domicilios asignados en este turno.');
  } else {
    deliveries.forEach((d, idx) => {
      doc
        .fontSize(10)
        .fillColor('#111111')
        .text(
          `${idx + 1}. Pedido ${d.orderId} | Hora: ${d.assignedAt} | Barrio: ${d.neighborhood} | Domiciliario: ${d.courierName} | Pedido: ${formatCOP(d.orderTotal)} | Domicilio: ${formatCOP(d.deliveryFee)} | Estado: ${d.dispatchStatus}`
        );
      doc.moveDown(0.4);
    });
  }

  doc.end();
});

app.get('/api/domicilios', (req, res) => {
  const lista = [];
  for (const shift of Object.values(db.shifts || {})) {
    const store = db.stores?.[shift.storeId] || {};
    for (const d of (shift.deliveries || [])) {
      lista.push({
        ...d,
        storeId: shift.storeId,
        storeName: store.name || shift.storeId || 'Tienda',
        shiftId: shift.shiftId || null,
      });
    }
  }
  res.json(lista);
});

app.get('/', (req, res) => {
  const publicIndex = path.join(__dirname, 'public', 'index.html');
  const rootIndex = path.join(__dirname, 'index.html');
  res.sendFile(fs.existsSync(publicIndex) ? publicIndex : rootIndex);
});

app.post('/api/store-login', (req, res) => {
  const { pin } = req.body || {};
  const cleanPin = String(pin || '').trim();

  const dbStore = Object.values(db.stores || {}).find((s) => String(s.pin || '').trim() === cleanPin);
  if (dbStore) {
    return res.json({
      ok: true,
      store: { id: dbStore.storeId || dbStore.id, name: dbStore.name },
    });
  }

  const storesPath = path.join(__dirname, 'stores.json');
  if (fs.existsSync(storesPath)) {
    const stores = JSON.parse(fs.readFileSync(storesPath, 'utf8'));
    const store = stores.find((s) => String(s.pin).trim() === cleanPin);
    if (store) {
      return res.json({
        ok: true,
        store: { id: store.id, name: store.name },
      });
    }
  }

  return res.status(401).json({ ok: false, error: 'PIN inválido' });
});

/* ==================== FASE 1: BOT CLIENTE + LLAVE / EFECTIVO + DESPACHO ==================== */

const clientSessions = new Map();

function formatDraftSummary(session) {
  const d = session.draft;
  return [
    '📋 *Antes de mandarlo a cocina, rectifiquemos:*',
    `- *Productos:* ${d.items || 'Por definir'}`,
    `- *Dirección:* ${d.address || 'Por definir'}`,
    `- *Método de pago:* ${d.paymentMethod || 'Por definir'}${d.paymentNotes ? ` (${d.paymentNotes})` : ''}`,
    '',
    `*Código provisional:* ${d.provisionalCode}`,
    '',
    '¿Confirmamos este pedido para pasarlo a preparación y empaque? Responde *CONFIRMAR* si está todo listo, o escribe *VOLVER* / dime qué quieres cambiar.',
  ].join('\n');
}

function createFreshSession() {
  return {
    step: 'idle',
    draft: {
      items: '',
      address: '',
      paymentMethod: '',
      paymentNotes: '',
      provisionalCode: `YVY-${crypto.randomInt(100000, 999999)}`,
    },
  };
}

function normalizePaymentMethod(rawText = '') {
  const t = rawText.toLowerCase().trim();
  if (t.includes('llave') || t.includes('bre-b') || t.includes('breb') || t.includes('transfer')) {
    return 'Llave';
  }
  if (t.includes('efectivo') || t.includes('billete') || t.includes('cash') || t.includes('plata')) {
    return 'Efectivo';
  }
  return null;
}

function saveConfirmedOrderToSystem(session, tgUser) {
  const storeKey = db.stores['tienda-ferre'] ? 'tienda-ferre' : Object.keys(db.stores || {})[0];
  const store = storeKey ? db.stores[storeKey] : null;
  if (!store) return null;

  let shift = getTargetShift(store.storeId, null);
  if (!shift || shift.status !== 'open') {
    const now = new Date();
    const shiftId = createId('shift');
    shift = {
      shiftId,
      storeId: store.storeId,
      date: now.toISOString().slice(0, 10),
      openedAt: now.toISOString(),
      closedAt: null,
      status: 'open',
      deliveries: [],
    };
    db.shifts[shiftId] = shift;
    store.status = 'open';
    store.currentShiftId = shiftId;
  }

  const now = new Date();
  const deliveryPin = genCode(4);
  const paymentLabel = session.draft.paymentNotes
    ? `${session.draft.paymentMethod} (${session.draft.paymentNotes})`
    : session.draft.paymentMethod;

  const delivery = {
    orderId: session.draft.provisionalCode,
    assignedAt: now.toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit' }),
    neighborhood: session.draft.address || 'Barrio por confirmar',
    courierName: 'Por asignar',
    clientName: tgUser?.first_name || 'Cliente Telegram',
    itemsSummary: session.draft.items,
    paymentMethod: session.draft.paymentMethod,
    paymentNotes: session.draft.paymentNotes || '',
    paymentDisplay: paymentLabel,
    orderTotal: 0,
    deliveryFee: 0,
    dispatchStatus: 'EN COCINA',
    deliveryPin,
  };

  shift.deliveries.push(delivery);
  saveDb(db);
  return delivery;
}

async function handleClientConversation(chatId, text, tgUser) {
  const lower = text.toLowerCase().trim();
  let session = clientSessions.get(chatId);

  if (!session) {
    session = createFreshSession();
    clientSessions.set(chatId, session);
  }

  if (['reiniciar', 'cancelar', 'empezar de nuevo'].includes(lower)) {
    const fresh = createFreshSession();
    fresh.step = 'items';
    clientSessions.set(chatId, fresh);
    return '¡Listo! Empezamos de nuevo sin problema. ¿Qué productos o qué antojo quieres pedir hoy?';
  }

  if (lower === 'volver' || lower === 'regresar') {
    if (session.step === 'confirm') {
      session.step = 'payment';
      return 'Volvemos al método de pago. ¿Pagarás con *Llave* o *Efectivo*? (Si es efectivo, dime también con qué billete pagas o si necesitas devuelta).';
    }
    if (session.step === 'payment') {
      session.step = 'address';
      return 'Volvemos a la dirección. ¿A qué dirección o barrio te llevamos el pedido?';
    }
    if (session.step === 'address') {
      session.step = 'items';
      return 'Volvemos a los productos. ¿Qué deseas pedir?';
    }
  }

  if (session.step === 'idle') {
    session.step = 'items';
    return [
      '¡Hola! Qué gusto saludarte. 😊',
      '',
      'Bienvenido a *¡Ya voy!* 🛵🍔 ¿Qué tal va tu día? Cuéntame, ¿con qué antojo te gustaría consentirte hoy o qué te estás imaginando para comer? Estoy aquí para ayudarte a armar tu pedido con todo el gusto.',
    ].join('\n');
  }

  if (session.step === 'items') {
    session.draft.items = text;
    session.step = 'address';
    return `Anotado: *${text}*. 👍\n\nAhora cuéntame, ¿cuál es la *dirección* y el *barrio* donde te entregamos?`;
  }

  if (session.step === 'address') {
    session.draft.address = text;
    session.step = 'payment';
    return [
      `Perfecto, dirección registrada: *${text}*. 📍`,
      '',
      '¿Cómo vas a pagar? Elige *Llave* o *Efectivo*.',
      '*(Si eliges Efectivo, cuéntame de una vez con qué billete pagas o si necesitas devuelta).*',
    ].join('\n');
  }

  if (session.step === 'payment') {
    const detected = normalizePaymentMethod(text);
    if (!detected) {
      return 'Por favor indícame si tu método de pago es *Llave* o *Efectivo* para continuar.';
    }
    session.draft.paymentMethod = detected;
    session.draft.paymentNotes = detected === 'Efectivo' ? text : '';
    session.step = 'confirm';
    return formatDraftSummary(session);
  }

  if (session.step === 'confirm') {
    if (lower === 'confirmar' || lower === 'confirmo' || lower === 'si' || lower === 'sí') {
      const saved = saveConfirmedOrderToSystem(session, tgUser);
      clientSessions.delete(chatId);
      if (!saved) {
        return '⚠️ Hubo un inconveniente al registrar el pedido en el sistema. Intenta de nuevo en un momento.';
      }
      return [
        '✅ *Pedido en cocina y en preparación.*',
        '',
        `Código: *${saved.orderId}*`,
        `Dirección: *${saved.neighborhood}*`,
        `Método de pago: *${saved.paymentDisplay}*`,
        `PIN de entrega: *${saved.deliveryPin}*`,
        '',
        'Tu orden ya quedó registrada en el sistema de ¡Ya voy! para su despacho.',
      ].join('\n');
    }

    const pm = normalizePaymentMethod(text);
    if (pm) {
      session.draft.paymentMethod = pm;
      session.draft.paymentNotes = pm === 'Efectivo' ? text : '';
      return formatDraftSummary(session);
    }

    if (lower.startsWith('direccion:') || lower.startsWith('dirección:')) {
      session.draft.address = text.replace(/^direcci[oó]n:\s*/i, '').trim();
      return formatDraftSummary(session);
    }

    if (lower.startsWith('productos:') || lower.startsWith('pedido:')) {
      session.draft.items = text.replace(/^(productos|pedido):\s*/i, '').trim();
      return formatDraftSummary(session);
    }

    return [
      'Si todo está bien, responde *CONFIRMAR*.',
      'Si quieres cambiar algo, escribe *VOLVER*, o dime *productos: ...*, *dirección: ...*, o elige *Llave* / *Efectivo*.',
    ].join('\n');
  }

  return '¡Hola! Escríbeme qué se te antoja hoy para armar tu pedido.';
}

let telegramOffset = 0;
let telegramModeActive = false;

async function sendTelegramMessage(chatId, text) {
  if (!TELEGRAM_BOT_TOKEN || !chatId || !text) return;
  try {
    await fetch(`https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: chatId,
        text,
        parse_mode: 'Markdown',
      }),
    });
  } catch {
    await fetch(`https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: chatId, text }),
    }).catch(() => {});
  }
}

async function startTelegramPolling() {
  if (!TELEGRAM_BOT_TOKEN) return;

  while (true) {
    try {
      const url = `https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/getUpdates?timeout=25&offset=${telegramOffset}`;
      const res = await fetch(url);
      if (!res.ok) {
        await new Promise((r) => setTimeout(r, 3000));
        continue;
      }

      const data = await res.json();
      const updates = Array.isArray(data.result) ? data.result : [];

      for (const upd of updates) {
        telegramOffset = upd.update_id + 1;
        const msg = upd.message;
        if (!msg || !msg.text) continue;

        const chatId = msg.chat?.id;
        const text = String(msg.text).trim();
        const lower = text.toLowerCase();

        if (lower === 'orejas') {
          telegramModeActive = true;
          clientSessions.set(chatId, createFreshSession());
          await sendTelegramMessage(chatId, 'MOD_SYSTEM_V2_ACTIVO');
          console.log(`[TG] Activado con 'orejas' desde chat ${chatId}`);
          continue;
        }

        if (telegramModeActive) {
          const reply = await handleClientConversation(chatId, text, msg.from);
          await sendTelegramMessage(chatId, reply);
          console.log(`[TG] Chat ${chatId} -> ${text}`);
        }
      }
    } catch (err) {
      console.error('Error polling Telegram:', err.message);
      await new Promise((r) => setTimeout(r, 4000));
    }
  }
}

const PORT = process.env.PORT || 3000;

// Sirve el panel en http://localhost:3000/administrador
app.get('/administrador', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'administrador.html'));
});

app.listen(PORT, '0.0.0.0', () => {
  saveDb(db);
  startTelegramPolling();
  console.log(`Servidor corriendo en http://0.0.0.0:${PORT}`);
});


