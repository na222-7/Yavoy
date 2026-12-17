// === ESCUDO ANTI-CRASH Y ANTI-FLOOD ===
process.on('uncaughtException', (err) => {
  console.error('[ANTI-CRASH] Error no capturado:', err?.message || err);
});
process.on('unhandledRejection', (reason) => {
  console.error('[ANTI-CRASH] Promesa rechazada:', reason);
});
const __yvUserCooldown = new Map();
function __yvIsSpamOrFlood(chatId, text) {
  const key = String(chatId || '');
  if (!key) return false;
  const now = Date.now();
  const last = __yvUserCooldown.get(key) || 0;
  if (now - last < 1200) return true;
  __yvUserCooldown.set(key, now);
  if (__yvUserCooldown.size > 5000) __yvUserCooldown.clear();
  if (String(text || '').length > 700) return true;
  return false;
}


import crypto from 'node:crypto';
const __yvRoleGuardV1 = true;
const __yvRoleSecret = String(process.env.ROLE_SIGN_SECRET || process.env.RESEND_API_KEY || 'yavoy-local-role-guard-2026');

function signRoleSession(role, subject = '') {
  const payload = Buffer.from(JSON.stringify({
    role: String(role || '').toLowerCase(),
    sub: String(subject || ''),
    iat: Date.now()
  })).toString('base64url');
  const sig = crypto.createHmac('sha256', __yvRoleSecret).update(payload).digest('base64url');
  return payload + '.' + sig;
}

function readVerifiedRole(req) {
  const raw = String(req.headers['x-yavoy-role-token'] || '').trim();
  const parts = raw.split('.');
  if (parts.length !== 2) return null;
  const expected = crypto.createHmac('sha256', __yvRoleSecret).update(parts[0]).digest();
  const actual = Buffer.from(parts[1], 'base64url');
  if (expected.length !== actual.length || !crypto.timingSafeEqual(expected, actual)) return null;
  try {
    return JSON.parse(Buffer.from(parts[0], 'base64url').toString('utf8'));
  } catch (_) {
    return null;
  }
}

import { checkAbuseShield, handleSmartBotTurn, buildBotRulesAddendum } from './bot-brain.mjs';
import { hashPassword, verifyPassword } from './password-hash.mjs';
import { issueEmailOtp, verifyEmailOtp, sendLegalOtpEmail } from './otp-mailer.mjs';
import { calculateFairDeliveryQuote, readjustActiveOrders, computePlatformFee, reportLocalRain } from './fair-tariff.mjs';
import mongoose from 'mongoose';
import { GoogleGenAI } from '@google/genai';
import express from 'express';
import cors from 'cors';
import fs from 'fs';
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

async function enviarTelegram(texto) { const __yvBlockPinToAdminTg = true; if (/PIN de entrega|C[oó]digo:\s*\d{4}/i.test(String(texto || ""))) return false;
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

  const tgSent = await enviarTelegram(`ðŸ” ${message}\nMedio: ${email || ''} ${normalizePhone(phone || '')}\nCódigo: ${code}`);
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

let MongoStateModel = null;
let mongoSaveTimer = null;

function saveDb(data) {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(DB_FILE, JSON.stringify(data, null, 2));
  if (MongoStateModel) {
    clearTimeout(mongoSaveTimer);
    mongoSaveTimer = setTimeout(() => {
      MongoStateModel.findByIdAndUpdate(
        'yavoy_main_state',
        { payload: data, updatedAt: new Date() },
        { upsert: true }
      ).catch(err => console.error('Error guardando en MongoDB:', err.message));
    }, 300);
  }
}

async function initMongoSync() {
  const uri = String(process.env.MONGODB_URI || '').trim();
  if (!uri) {
    console.log('MONGODB_URI no configurada: operando solo con disco local.');
    return;
  }
  try {
    await mongoose.connect(uri, { serverSelectionTimeoutMS: 8000 });
    const stateSchema = new mongoose.Schema({
      _id: String,
      payload: mongoose.Schema.Types.Mixed,
      updatedAt: Date
    }, { minimize: false });
    MongoStateModel = mongoose.models.YavoyState || mongoose.model('YavoyState', stateSchema);
    const doc = await MongoStateModel.findById('yavoy_main_state').lean();
    if (doc && doc.payload && typeof doc.payload === 'object') {
      Object.assign(db, defaultDb(), doc.payload);
      fs.writeFileSync(DB_FILE, JSON.stringify(db, null, 2));
      console.log('MongoDB Atlas conectado: datos restaurados desde la nube.');
    } else {
      await MongoStateModel.findByIdAndUpdate(
        'yavoy_main_state',
        { payload: db, updatedAt: new Date() },
        { upsert: true }
      );
      console.log('MongoDB Atlas conectado: estado inicial subido a la nube.');
    }
  } catch (err) {
    console.error('Fallo conexion MongoDB Atlas:', err.message);
  }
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

app.use('/api', (req, res, next) => {
  const claimed = String(req.headers['x-yavoy-role'] || '').trim().toLowerCase();
  const verified = readVerifiedRole(req);
  if (claimed && verified && claimed !== verified.role) {
    return res.status(403).json({ ok: false, error: 'Cambio de rol no autorizado en la sesión.' });
  }
  const p = req.path || '';
  if (verified && /^\/menu\/(save|toggle|delete)$/.test(p) && !['tienda', 'admin'].includes(verified.role)) {
    return res.status(403).json({ ok: false, error: 'Solo la tienda puede modificar el menú.' });
  }
  if (verified && p === '/domi/presence' && req.method === 'POST' && !['domiciliario', 'admin'].includes(verified.role) && !(Array.isArray(db.couriers) && db.couriers.some(c => String(c.cedula || '').replace(/\D/g, '') === String(req.body?.cedula || '').replace(/\D/g, '') && String(req.body?.cedula || '').replace(/\D/g, '').length >= 5))) {
    return res.status(403).json({ ok: false, error: 'Solo el domiciliario puede cambiar su presencia.' });
  }
  if (verified && p === '/owner/unblock-ip' && !['tienda', 'admin'].includes(verified.role)) {
    return res.status(403).json({ ok: false, error: 'Solo el propietario puede desbloquear accesos.' });
  }
  next();
});



app.get('/api/owner/blocked-ips', (req, res) => {
  const map = db.blockedClients && typeof db.blockedClients === 'object' ? db.blockedClients : {};
  const list = Object.entries(map).map(([key, v]) => ({
    key,
    strikes: Number(v.strikes || 0),
    permanent: Boolean(v.permanent),
    blockedUntil: Number(v.blockedUntil || 0),
    updatedAt: v.updatedAt || ''
  }));
  res.json({ ok: true, blocked: list });
});


// === CONTROL MAESTRO DE LICENCIA DE TIENDAS Y BAN DE IP ===
function getClientIp(req) {
  const xf = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
  return xf || String(req.socket?.remoteAddress || req.ip || '').replace(/^::ffff:/, '');
}

function isStoreServiceAuthorized(storeOrId) {
  const st = typeof storeOrId === 'string'
    ? (db.stores?.[storeOrId] || Object.values(db.stores || {}).find(x => x.storeId === storeOrId))
    : storeOrId;
  if (!st) return false;
  if (st.serviceActive === false) return false;
  return true;
}

app.use((req, res, next) => {
  db.bannedStoreIps = Array.isArray(db.bannedStoreIps) ? db.bannedStoreIps : [];
  const ip = getClientIp(req);
  const p = String(req.path || '');
  // Si la IP esta baneada por suspension de tienda, bloquear acceso a APIs operativas
  if (ip && db.bannedStoreIps.includes(ip) && p.startsWith('/api/') && !p.startsWith('/api/admin') && !p.startsWith('/api/owner')) {
    return res.status(403).json({
      ok: false,
      error: 'Acceso bloqueado: el servicio/membresía de este comercio se encuentra suspendido. Contacta a la administración de ¡Ya voy!.'
    });
  }
  // Registrar ultima IP de la tienda cuando opera
  const m = p.match(/^\/api\/stores\/([^\/]+)/);
  if (m && ip) {
    const sid = decodeURIComponent(m[1]);
    const st = db.stores?.[sid] || Object.values(db.stores || {}).find(x => x.storeId === sid);
    if (st) st.lastIp = ip;
  }
  next();
});

app.get('/api/admin/stores-license', (req, res) => {
  const list = getAllRegisteredStores().map(s => {
    const live = db.stores?.[s.storeId] || s;
    return {
      storeId: live.storeId || s.storeId,
      name: live.name || s.name,
      barrio: live.barrio || s.barrio || 'Local',
      status: live.status || 'closed',
      serviceActive: live.serviceActive !== false,
      lastIp: live.lastIp || 'Sin IP aún',
      ipBanned: Boolean(live.lastIp && Array.isArray(db.bannedStoreIps) && db.bannedStoreIps.includes(live.lastIp))
    };
  });
  return res.json({ ok: true, stores: list });
});

app.post('/api/admin/stores/:storeId/toggle-service', (req, res) => {
  const ownerPin = String(process.env.OWNER_PIN || process.env.MOD_ACCESS_PIN || '1234').trim();
  const supplied = String(req.body?.ownerPin || '').trim();
  if (supplied !== ownerPin) {
    return res.status(403).json({ ok: false, error: 'PIN de propietario incorrecto.' });
  }
  const sid = decodeURIComponent(req.params.storeId);
  let st = db.stores?.[sid] || Object.values(db.stores || {}).find(x => x.storeId === sid);
  if (!st) {
    const reg = getAllRegisteredStores().find(x => x.storeId === sid);
    if (!reg) return res.status(404).json({ ok: false, error: 'Tienda no encontrada.' });
    db.stores = db.stores || {};
    db.stores[sid] = { ...reg, status: 'closed', serviceActive: false };
    st = db.stores[sid];
  }

  const nextActive = req.body?.active === true;
  st.serviceActive = nextActive;
  db.bannedStoreIps = Array.isArray(db.bannedStoreIps) ? db.bannedStoreIps : [];

  if (!nextActive) {
    st.status = 'closed';
    if (st.lastIp && !db.bannedStoreIps.includes(st.lastIp)) {
      db.bannedStoreIps.push(st.lastIp);
    }
  } else {
    if (st.lastIp) {
      db.bannedStoreIps = db.bannedStoreIps.filter(x => x !== st.lastIp);
    }
  }
  saveDb(db);
  return res.json({
    ok: true,
    storeId: st.storeId,
    serviceActive: st.serviceActive,
    bannedIp: !nextActive ? (st.lastIp || null) : null
  });
});

app.post('/api/owner/unblock-ip', (req, res) => {
  const ownerPin = String(process.env.OWNER_PIN || process.env.MOD_ACCESS_PIN || '1234').trim();
  const supplied = String(req.body?.ownerPin || '').trim();
  if (supplied !== ownerPin) {
    return res.status(403).json({ ok: false, error: 'Solo el propietario puede desbloquear accesos con su PIN.' });
  }
  const key = String(req.body?.key || '').trim();
  if (db.blockedClients && key && db.blockedClients[key]) {
    delete db.blockedClients[key];
    saveDb(db);
  }
  res.json({ ok: true });
});


let __cachedBotUsername = '';
app.get('/api/bot-info', async (req, res) => {
  try {
    if (!__cachedBotUsername && TELEGRAM_BOT_TOKEN) {
      const r = await fetch(`https://telegram.org{TELEGRAM_BOT_TOKEN}/getMe`);
      const j = await r.json().catch(() => ({}));
      if (j?.ok && j?.result?.username) __cachedBotUsername = j.result.username;
    }
    return res.json({ ok: true, username: __cachedBotUsername || '' });
  } catch {
    return res.json({ ok: false, username: '' });
  }
});

app.get('/api/domi/presence', (req, res) => {
  const list = (Array.isArray(db.couriers) ? db.couriers : []).map((c) => ({
    cedula: String(c.cedula || ''),
    name: String(c.name || ''),
    plate: String(c.plate || ''),
    online: c.online === true,
    lastSeenAt: c.lastSeenAt || null
  }));
  res.json({ ok: true, couriers: list });
});

app.post('/api/domi/presence', (req, res) => {
  const cc = String(req.body?.cedula || '').replace(/\D/g, '');
  const rawName = String(req.body?.name || '').trim();
  const firstWord = rawName.toLowerCase().split(/\s+/)[0] || '';
  const online = req.body?.online === true;
  db.couriers = Array.isArray(db.couriers) ? db.couriers : [];

  let matched = db.couriers.filter((x) => {
    const xCc = String(x.cedula || '').replace(/\D/g, '');
    const xName = String(x.name || '').trim().toLowerCase();
    return (cc && xCc && xCc === cc) ||
           (firstWord && (xName === firstWord || xName.includes(firstWord) || rawName.toLowerCase().includes(xName)));
  });

  if (!matched.length) {
    const created = {
      cedula: cc || '0',
      name: rawName || 'jackson',
      online,
      lastSeenAt: new Date().toISOString()
    };
    db.couriers.push(created);
    matched = [created];
  } else {
    matched.forEach((x) => {
      x.online = online;
      x.lastSeenAt = new Date().toISOString();
    });
  }
  saveDb(db);
  const c = matched[0];
  res.json({
    ok: true,
    courier: { cedula: String(c.cedula || ''), name: String(c.name || ''), online: c.online === true, lastSeenAt: c.lastSeenAt }
  });
});

app.use(express.static(path.join(__dirname, 'public')));
app.use(express.static(__dirname));

app.use((req, res, next) => {
  res.header('Access-Control-Allow-Origin', '*');
  next();
});

function buildSummaryText(store, shift, eventType = 'RESUMEN') {
  const deliveries = (shift?.deliveries || []).filter(d => !d.cancelled && d.dispatchStatus !== 'cancelled');
  const cfg = db.commissionConfig || { enabled: true, feePerDelivery: 1000 };
  const totalGrossDomi = deliveries.reduce((s, d) => s + Number(d.deliveryFee || 0), 0);
  const totalPlatformFee = deliveries.reduce((s, d) => s + computePlatformFee(d.deliveryFee, cfg.feePerDelivery, cfg.enabled).platformFee, 0);
  const avgPlatformPct = totalGrossDomi > 0 ? Number(((totalPlatformFee / totalGrossDomi) * 100).toFixed(2)) : 0;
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


const __yvEmailOtpMiddleware = true;
app.post('/api/auth/request-otp', async (req, res, next) => {
  const role = String(req.body?.role || '').toLowerCase();
  const purpose = String(req.body?.purpose || 'register').toLowerCase();
  const email = String(req.body?.email || '').trim().toLowerCase();
  if (role === 'cliente') {
    if (!email || !email.includes('@')) {
      return res.status(400).json({ ok: false, error: 'Escribe un correo electrónico válido.' });
    }
    const code = issueEmailOtp(email, purpose);
    const mail = await sendLegalOtpEmail({ to: email, code, purpose });
    if (!mail.sent) {
      return res.status(500).json({ ok: false, error: mail.error });
    }
    return res.json({
      ok: true,
      message: 'Te enviamos un código de 6 dígitos a ' + email + ' (revisa bandeja principal o spam).'
    });
  }
  return next();
});


const __yvEmailRecoverHook = true;

const __yvClientLoginHashHook = true;
app.post(['/api/cliente/login', '/api/auth/login'], (req, res, next) => {
  const b = req.body || {};
  const role = String(b.role || 'cliente').toLowerCase();
  const email = String(b.email || '').trim().toLowerCase();
  const pass = String(b.password || b.pass || '').trim();
  if (role !== 'cliente' || !email || !pass) return next();

  db.clients = Array.isArray(db.clients) ? db.clients : [];
  const cli = db.clients.find((c) => String(c.email || '').toLowerCase() === email);
  if (!cli) return res.status(401).json({ ok: false, error: 'Correo o contraseña incorrectos.' });
  if (!verifyPassword(pass, cli.password)) {
    return res.status(401).json({ ok: false, error: 'Correo o contraseña incorrectos.' });
  }
  if (!String(cli.password || '').startsWith('scrypt:')) {
    cli.password = hashPassword(pass);
    saveDb(db);
  }
  return res.json({
    ok: true,
    lockedRole: 'cliente', roleToken: signRoleSession('cliente', cli.email), client: { id: cli.id, name: cli.name, email: cli.email, phone: cli.phone, addr: cli.addr }
  });
});

app.get('/api/admin/clients', (req, res) => {
  const list = (Array.isArray(db.clients) ? db.clients : []).map((c) => ({
    id: c.id || '',
    name: c.name || 'Sin nombre',
    email: c.email || '',
    phone: c.phone || '',
    addr: c.addr || '',
    dataConsentAt: c.dataConsentAt || c.termsAcceptedAt || ''
  }));
  res.json({ ok: true, total: list.length, clients: list });
});

app.post(['/api/cliente/recover', '/api/cliente/reset-password', '/api/auth/recover', '/api/auth/reset-password'], (req, res, next) => {
  const b = req.body || {};
  const email = String(b.email || '').trim().toLowerCase();
  const otp = String(b.otp || b.code || '').trim();
  const newPass = String(b.password || b.newPassword || b.pass || '').trim();
  if (!email || !otp) return next();
  if (!verifyEmailOtp(email, otp, 'recover')) {
    return res.status(400).json({ ok: false, error: 'Código OTP inválido o vencido.' });
  }
  db.clients = Array.isArray(db.clients) ? db.clients : [];
  const cli = db.clients.find((c) => String(c.email || '').toLowerCase() === email);
  if (!cli) {
    return res.status(404).json({ ok: false, error: 'No hay una cuenta de cliente con ese correo.' });
  }
  if (newPass.length < 4) {
    return res.status(400).json({ ok: false, error: 'La nueva contraseña debe tener al menos 4 caracteres.' });
  }
  cli.password = hashPassword(newPass);
  if (typeof hashSecret === 'function') cli.passHash = hashSecret(newPass);
  cli.passwordUpdatedAt = new Date().toISOString();
  saveDb(db);
  return res.json({ ok: true, message: 'Contraseña actualizada correctamente.' });
});

app.post('/api/cliente/register', (req, res, next) => {
  const { name, email, phone, addr, password, otp, termsAccepted, dataConsent } = req.body || {};
  if (!termsAccepted || !dataConsent) {
    return res.status(400).json({
      ok: false,
      error: 'Debes aceptar los Términos y Condiciones y la autorización de datos personales.'
    });
  }
  const cleanEmail = String(email || '').trim().toLowerCase();
  if (!verifyEmailOtp(cleanEmail, otp, 'register')) {
    return res.status(400).json({ ok: false, error: 'Código de correo inválido o vencido.' });
  }
  db.clients = Array.isArray(db.clients) ? db.clients : [];
  if (db.clients.some((c) => String(c.email || '').toLowerCase() === cleanEmail)) {
    return res.status(400).json({ ok: false, error: 'Ese correo ya está registrado.' });
  }
  const nowIso = new Date().toISOString();
  const client = {
    id: 'cli-' + Date.now().toString(36),
    name: String(name || '').trim(),
    email: cleanEmail,
    phone: String(phone || '').trim(),
    addr: String(addr || '').trim(),
    password: hashPassword(password || ''),
    termsAcceptedAt: nowIso,
    dataConsentAt: nowIso
  };
  db.clients.push(client);
  saveDb(db);
  return res.json({
    ok: true,
    client: { id: client.id, name: client.name, email: client.email, phone: client.phone, addr: client.addr }
  });
});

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
  if (req.body && req.body.dataConsent === false) {
    return res.status(400).json({ ok: false, error: 'Debes autorizar el tratamiento de datos personales (Ley 1581 de 2012).' });
  }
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
  if (store.serviceActive === false) {
    return res.status(403).json({ ok: false, error: 'Servicio suspendido por membresía/administración. Solicita autorización al administrador.' });
  }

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
  if (store.serviceActive === false) {
    return res.status(403).json({ ok: false, error: 'Servicio suspendido: esta tienda no tiene autorización activa para despachar pedidos a la nube.' });
  }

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
    deliveryFee: (await (async () => {
      const q = await calculateFairDeliveryQuote({
        store,
        neighborhood: req.body.neighborhood,
        destLat: req.body.destLat,
        destLng: req.body.destLng,
        distanceKm: req.body.distanceKm,
        tip: req.body.tip || 0
      });
      req._fairQuote = q;
      return q.deliveryFee;
    })()),
    baseFee: req._fairQuote?.base || 6500,
    kmCost: req._fairQuote?.kmCost || 0,
    nightFee: req._fairQuote?.nightFee || 0,
    rainFee: req._fairQuote?.rainFee || 0,
    rainPoint: req._fairQuote?.rainPoint || 'ninguno',
    distanceKm: req._fairQuote?.distanceKm || 1,
    tip: req._fairQuote?.tip || 0,
    dispatchStatus: req.body.dispatchStatus || 'ENCONTRAMOS REPARTIDOR',
    deliveryPin,
  };

  if (!Array.isArray(shift.deliveries)) shift.deliveries = [];
  if (!Array.isArray(shift.deliveries)) shift.deliveries = []; shift.deliveries.push(delivery); store.currentShiftId = shift.shiftId; console.log('[PEDIDO-BOT]', delivery.orderId, 'store:', store.storeId, 'shift:', shift.shiftId);
  store.currentShiftId = shift.shiftId;
  saveDb(db);
  console.log('[PEDIDO-BOT] Guardado:', delivery.orderId, 'store:', store.storeId, 'shift:', shift.shiftId, 'total:', delivery.orderTotal, 'domi:', delivery.deliveryFee);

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

// Hora exacta de Colombia (America/Bogota)
function getColombiaTimeStr() {
  return new Date().toLocaleTimeString('es-CO', {
    timeZone: 'America/Bogota',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: true
  });
}

// Asignar pedido en cola automaticamente a un domiciliario disponible
function tryAutoAssignCourier(delivery, specificCourier = null) {
  if (!delivery || delivery.cancelled) return false;
  if (delivery.courierId && delivery.courierName && delivery.courierName !== 'Por asignar') return false;

  const activeCountByCourier = new Map();
  for (const sh of Object.values(db.shifts || {})) {
    for (const d of (sh.deliveries || [])) {
      if (!d.cancelled && d.courierId && !['done', 'entregado', 'completado'].includes(String(d.dispatchStatus).toLowerCase())) {
        const cid = String(d.courierId);
        activeCountByCourier.set(cid, (activeCountByCourier.get(cid) || 0) + 1);
      }
    }
  }
  const isCourierFull = (cid) => (activeCountByCourier.get(String(cid)) || 0) >= 3;

  let candidate = null;
  if (specificCourier && specificCourier.online !== false && !isCourierFull(specificCourier.id)) {
    candidate = specificCourier;
  } else if (Array.isArray(db.couriers)) {
    candidate = db.couriers.find(c => c.online !== false && !isCourierFull(c.id));
  }

  if (!candidate) return false;

  const nowStr = getColombiaTimeStr();
  delivery.courierId = candidate.id;
  delivery.courierName = candidate.name;
  delivery.dispatchStatus = 'Asignado y en ruta';
  delivery.assignedAt = nowStr;
  if (!Array.isArray(delivery.auditLog)) delivery.auditLog = [];
  delivery.auditLog.push({
    time: nowStr,
    role: 'Sistema Automático',
    detail: 'Asignado automáticamente a ' + candidate.name + ' (CC: ' + candidate.cedula + ') · En ruta'
  });

  if (delivery.telegramChatId && typeof sendTelegramMessage === 'function') {
    sendTelegramMessage(
      delivery.telegramChatId,
      `🛵 *¡Tu pedido ${delivery.orderId} ya está asignado y en ruta!*\n\nRepartidor: *${candidate.name}*\nVehículo: *${candidate.vehicle || 'Moto'} ${candidate.plate ? '(' + candidate.plate + ')' : ''}*\nHora: *${nowStr}*\nPIN de entrega: *${delivery.deliveryPin}*`
    ).catch(() => {});
  }
  return true;
}

// Motor de cronometro de etapas: 5 min preparacion -> 2 min empaque -> 2 min buscando RT -> en cola hasta asignar
function processOrderLifecycle() {
  if (Array.isArray(db.couriers)) {
    const before = db.couriers.length;
    db.couriers = db.couriers.filter(c => String(c.cedula || c.cc || c.id || '').trim() !== '1001234567' && !/mateo r./i.test(String(c.name || c.nombre || '')));
    if (db.couriers.length !== before && typeof saveDb === 'function') saveDb(db);
  }
  let changed = false;
  const now = Date.now();

  for (const shift of Object.values(db.shifts || {})) {
    for (const d of (shift.deliveries || [])) {
      if (d.cancelled) continue;
      const stLower = String(d.dispatchStatus || '').toLowerCase();
      if (['done', 'entregado', 'completado', 'asignado y en ruta', 'en ruta', 'route'].includes(stLower)) continue;

      if (!d.createdAtMs) {
        d.createdAtMs = now;
        changed = true;
      }

      const elapsedSec = Math.floor((now - d.createdAtMs) / 1000);
      let nextStatus = d.dispatchStatus;

      if (elapsedSec < 300) {
        // 0 a 5 minutos: Preparacion con contador
        const remMin = Math.ceil((300 - elapsedSec) / 60);
        nextStatus = `En preparación (${remMin} min)`;
      } else if (elapsedSec < 420) {
        // 5 a 7 minutos (2 min): Proceso de empaque
        nextStatus = 'En proceso de empaque';
      } else if (elapsedSec < 540) {
        // 7 a 9 minutos (2 min): Buscando RT disponible
        nextStatus = 'Buscando RT disponible';
        if (tryAutoAssignCourier(d)) {
          changed = true;
          continue;
        }
      } else {
        // Mas de 9 minutos (+2 min buscando sin exito): En cola hasta encontrar domiciliario
        nextStatus = 'Sé paciente, ya estás en cola';
        if (tryAutoAssignCourier(d)) {
          changed = true;
          continue;
        }
      }

      if (d.dispatchStatus !== nextStatus) {
        d.dispatchStatus = nextStatus;
        changed = true;
      }
    }
  }

  if (changed) saveDb(db);
}

setInterval(processOrderLifecycle, 5000);

// Detectar presencia cuando el domiciliario entra o hace ping y asignarle pedido en cola si no tiene ruta
app.post('/api/domi/presence', (req, res) => {
  const { cedula } = req.body || {};
  const cleanCc = String(cedula || '').replace(/\D/g, '');
  const courier = (db.couriers || []).find(c => String(c.cedula) === cleanCc);
  if (!courier) {
    return res.status(404).json({ ok: false, kicked: true, error: 'Domiciliario eliminado o no registrado' });
  }
  courier.online = true;
  courier.lastSeen = getColombiaTimeStr();
  if (typeof req.body?.lat === 'number' && typeof req.body?.lng === 'number') { courier.lat = req.body.lat; courier.lng = req.body.lng; }

  // Buscar pedidos esperando domiciliario (buscando RT o en cola) y asignar uno automaticamente
  let assignedOrder = null;
  for (const shift of Object.values(db.shifts || {})) {
    for (const d of (shift.deliveries || [])) {
      if (d.cancelled) continue;
      const st = String(d.dispatchStatus || '').toLowerCase();
      if (st.includes('buscando rt') || st.includes('en cola') || st === 'pending' || st === 'por asignar') {
        if (tryAutoAssignCourier(d, courier)) {
          assignedOrder = d;
          break;
        }
      }
    }
    if (assignedOrder) break;
  }

  saveDb(db);
  return res.json({ ok: true, courier, assignedOrder, serverTime: getColombiaTimeStr(),
        courierLat: (courier && courier.lat) || null,
        courierLng: (courier && courier.lng) || null });
});

// === YAVOY_CANCEL_HISTORIAL_START ===
function purgeOrderEverywhere(rawId) {
  const targetId = decodeURIComponent(String(rawId || '')).trim().replace(/^#/, '').toLowerCase();
  let removed = null;
  for (const shift of Object.values(db.shifts || {})) {
    if (!Array.isArray(shift.deliveries)) continue;
    const store = (db.stores && db.stores[shift.storeId]) || {};
    shift.deliveries = shift.deliveries.filter(d => {
      const cleanOrder = String(d.orderId || d.id || '').trim().replace(/^#/, '').toLowerCase();
      if (cleanOrder === targetId) {
        removed = { ...d, storeName: store.name || shift.storeId || 'Tienda Yavoy' };
        return false;
      }
      return true;
    });
  }
  if (Array.isArray(db.orders)) {
    db.orders = db.orders.filter(o => String(o.orderId || o.id || '').trim().replace(/^#/, '').toLowerCase() !== targetId);
  }
  saveDb(db);
  return removed;
}

app.delete('/api/domicilios/:id', (req, res) => {
  const removed = purgeOrderEverywhere(req.params.id);
  return res.json({ ok: true, deleted: true, delivery: removed });
});

app.post('/api/domicilios/:id/cancel', (req, res) => {
  const removed = purgeOrderEverywhere(req.params.id);
  return res.json({ ok: true, deleted: true, delivery: removed });
});

app.get('/api/domicilios/historial', (req, res) => {
  const hist = [];
  for (const shift of Object.values(db.shifts || {})) {
    const store = (db.stores && db.stores[shift.storeId]) || {};
    for (const d of (shift.deliveries || [])) {
      if (d.cancelled || d.dispatchStatus === 'cancelled' || d.dispatchStatus === 'delivered' || d.dispatchStatus === 'completed') {
        hist.push({
          ...d,
          storeId: shift.storeId,
          storeName: store.name || shift.storeId || 'Tienda Yavoy'
        });
      }
    }
  }
  res.json(hist);
});
// === YAVOY_CANCEL_HISTORIAL_END ===

app.get('/api/domicilios', (req, res) => {
  processOrderLifecycle();
  const list = [];
  for (const shift of Object.values(db.shifts || {})) {
    const store = (db.stores && db.stores[shift.storeId]) || {};
    for (const d of (shift.deliveries || [])) {
      // Ocultar en TODOS los roles operativos los pedidos cancelados/eliminados desde /administrador
      if (d.cancelled || d.dispatchStatus === 'cancelled') continue;
      const { deliveryPin: _hiddenPin, ...safeDelivery } = d;
      list.push({
        ...safeDelivery,
        storeId: shift.storeId,
        storeName: store.name || shift.storeId || 'Tienda Yavoy',
        serverTime: getColombiaTimeStr(),
        courierLat: (typeof courier !== "undefined" && courier && courier.lat) || null,
        courierLng: (typeof courier !== "undefined" && courier && courier.lng) || null
      });
    }
  }
  res.json(list.reverse());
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
    'ðŸ“‹ *Antes de mandarlo a cocina, rectifiquemos:*',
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
}


function getAllRegisteredStores() {
  const map = new Map();
  for (const [k, v] of Object.entries(db.stores || {})) {
    if (v && typeof v === 'object') {
      const id = String(v.storeId || k).trim();
      map.set(id, { ...v, storeId: id, name: v.name || id });
    }
  }
  try {
    const sp = path.join(__dirname, 'stores.json');
    if (fs.existsSync(sp)) {
      const raw = JSON.parse(fs.readFileSync(sp, 'utf8'));
      const arr = Array.isArray(raw) ? raw : (raw.stores || []);
      for (const s of arr) {
        const id = String(s.id || s.storeId || '').trim();
        if (id && !map.has(id)) {
          map.set(id, { storeId: id, name: s.name || id, barrio: s.location || s.barrio || 'Dosquebradas', pin: s.pin, status: 'open' });
        }
      }
    }
  } catch {}
  return Array.from(map.values());
}

function resolveSessionStore(session) {
  const all = getAllRegisteredStores();
  const wanted = String(session?.draft?.storeId || '').trim().toLowerCase();
  if (wanted) {
    const hit = all.find(s => s.storeId.toLowerCase() === wanted || s.name.toLowerCase() === wanted);
    if (hit) return hit;
  }
  return all.find(s => s.storeId === 'tienda-ferre') || all[0] || {};
}

function detectStoreFromText(text) {
  const low = String(text || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  if (!low) return null;
  const all = getAllRegisteredStores();
  for (const s of all) {
    const n = s.name.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
    const id = s.storeId.toLowerCase().replace(/[-_]+/g, ' ');
    if ((n.length >= 3 && low.includes(n)) || (id.length >= 3 && low.includes(id))) {
      return s;
    }
  }
  return null;
}


function getLiveDeliveryStatsForBot() {
  const allStores = typeof getAllRegisteredStores === 'function' ? getAllRegisteredStores() : [];
  const openStores = allStores.filter(s => s.serviceActive !== false && String(s.status || 'open').toLowerCase() === 'open');
  const onlineCouriers = (Array.isArray(db.couriers) ? db.couriers : []).filter(c => c.online === true).length;
  let activeDeliveries = 0;
  for (const sh of Object.values(db.shifts || {})) {
    for (const d of (sh.deliveries || [])) {
      if (!d.cancelled && !['done', 'entregado', 'completado'].includes(String(d.dispatchStatus || '').toLowerCase())) {
        activeDeliveries++;
      }
    }
  }
  const loadFactor = onlineCouriers > 0 ? Math.ceil(activeDeliveries / onlineCouriers) : activeDeliveries;
  const minEta = Math.min(45, 20 + loadFactor * 5);
  const maxEta = minEta + 8;
  const flowLabel = loadFactor <= 1 ? 'Flujo rápido 🟢' : (loadFactor === 2 ? 'Flujo moderado 🟡' : 'Alta demanda 🟠');
  const storesListText = openStores.length
    ? openStores.map(s => '• *' + s.name + '* (' + (s.barrio || 'Dosquebradas / Pereira') + ')').join('\n')
    : '• *Tienda Ferre* (Pinares)';
  return { openStores, onlineCouriers, activeDeliveries, minEta, maxEta, flowLabel, storesListText };
}

function saveConfirmedOrderToSystem(session, tgUser, chatId = null) {
  const storeEntries = Object.entries(db.stores || {}); const preferredId = session?.draft?.storeId || 'tienda-ferre'; const foundEntry = storeEntries.find(([k, v]) => k === preferredId || v?.storeId === preferredId) || storeEntries.find(([, v]) => v?.status === 'open') || storeEntries[0]; const storeKey = foundEntry ? foundEntry[0] : null;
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
    orderId: session.draft.provisionalCode || ('YVY-' + Math.floor(100000 + Math.random() * 900000)),
    assignedAt: getColombiaTimeStr(), createdAtMs: Date.now(), telegramChatId: chatId,
    neighborhood: session.draft.address || 'Barrio por confirmar',
    courierName: 'Por asignar',
    clientName: tgUser?.first_name || 'Cliente Telegram',
    itemsSummary: session.draft.items,
    paymentMethod: session.draft.paymentMethod,
    paymentNotes: session.draft.paymentNotes || '',
    paymentDisplay: paymentLabel,
    storeId: store.storeId,
    courierId: null,
    orderTotal: Number(session.draft.subtotal || 0),
    deliveryFee: Number(session.draft.deliveryFee || 0),
    amount: Number(session.draft.subtotal || 0) + Number(session.draft.deliveryFee || 0),
    totalAmount: Number(session.draft.subtotal || 0) + Number(session.draft.deliveryFee || 0),
    rainFee: Number(session.draft.rainFee || 0),
    nightFee: Number(session.draft.nightFee || 0),
    auditLog: [],
    dispatchStatus: 'En preparación (5 min)',
    deliveryPin,
  };

  if (!Array.isArray(shift.deliveries)) shift.deliveries = [];
  shift.deliveries.push(delivery);
  store.currentShiftId = shift.shiftId;
  saveDb(db);
  console.log('[PEDIDO-BOT] Guardado:', delivery.orderId, 'store:', store.storeId, 'shift:', shift.shiftId, 'total:', delivery.orderTotal, 'domi:', delivery.deliveryFee);
  return delivery;
}

// === UPGRADE V3: TARIFAS ZONA, VISION COMPROBANTES LLAVE Y ALERTAS ADMIN ===
const adminChatIds = new Set(
  String(process.env.ADMIN_TELEGRAM_CHAT_ID || '')
    .split(',')
    .map(s => s.trim())
    .filter(Boolean)
);

function estimateDeliveryFee(addressText) {
  const a = String(addressText || '').toLowerCase();
  if (!a) return 5000;
  if (/(dosquebradas|santa monica|santa mónica|pradera|la pradera|valher|los naranjos|bosques de la acuarela|guaduales|milán|milan|playa rica|el progreso)/i.test(a)) return 4000;
  if (/(frailes|japon|japón|campestre|bade|san diego|molinos|barro blanco|la capilla|santa isabel|boqueron|boquerón)/i.test(a)) return 5000;
  if (/(pereira|centro|circunvalar|alamos|álamos|pinares|invico|kennedy|boston|providencia|maraya|jardín|jardin)/i.test(a)) return 6500;
  if (/(cuba|san joaquin|san joaquín|villa verde|el poblado|samaritana|consota|cerritos|belmonte|galicia)/i.test(a)) return 8000;
  return 5000;
}

async function notifyAdminsTelegram(message) {
  for (const id of adminChatIds) {
    await sendTelegramMessage(id, message).catch(() => {});
  }
}

async function analyzePaymentReceiptPhoto(fileId) {
  if (!TELEGRAM_BOT_TOKEN || !fileId) return null;
  try {
    const fRes = await fetch(`https://telegram.org{TELEGRAM_BOT_TOKEN}/getFile?file_id=${encodeURIComponent(fileId)}`);
    const fJson = await fRes.json();
    const filePath = fJson?.result?.file_path;
    if (!filePath) return null;

    const imgRes = await fetch(`https://telegram.org{TELEGRAM_BOT_TOKEN}/${filePath}`);
    if (!imgRes.ok) return null;
    const buf = Buffer.from(await imgRes.arrayBuffer());
    const base64Data = buf.toString('base64');

    const prompt = `Analiza esta imagen enviada como comprobante de pago en Colombia (Nequi, Daviplata, Bancolombia, Llave Bre-B o transferencia).
Extrae el valor en pesos colombianos (solo dígitos numéricos en amountNumber, ej: 20000), el destinatario/llave y el número de aprobación o referencia.
Responde ÃšNICAMENTE con un JSON válido (sin markdown):
{"isReceipt":true,"amount":"$20.000","amountNumber":20000,"recipient":"nombre o llave","reference":"ref o aprobación","status":"Aprobada"}
Si definitivamente NO es un comprobante de pago (ej. una selfie o paisaje), responde: {"isReceipt":false}`;

    // 1. Intentar con OpenAI Vision (gpt-4o-mini) primero por alta velocidad y estabilidad
    if (process.env.OPENAI_KEY) {
      try {
        const oRes = await fetch('https://openai.com', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${process.env.OPENAI_KEY}`
          },
          body: JSON.stringify({
            model: 'gpt-4o-mini',
            messages: [{
              role: 'user',
              content: [
                { type: 'text', text: prompt },
                { type: 'image_url', image_url: { url: `data:image/jpeg;base64,${base64Data}` } }
              ]
            }],
            max_tokens: 250,
            temperature: 0.1
          })
        });
        if (oRes.ok) {
          const oJson = await oRes.json();
          const raw = (oJson?.choices?.[0]?.message?.content || '').replace(/```json|```/g, '').trim();
          const parsed = JSON.parse(String(raw).replace(/^\uFEFF/, ''));
          if (parsed && typeof parsed.isReceipt === 'boolean') return parsed;
        }
      } catch (e) { console.error('OpenAI Vision fallback:', e?.message || e); }
    }

    // 2. Respaldo con Gemini Vision
    if (yavoyAi) {
      const resp = await yavoyAi.models.generateContent({
        model: 'gemini-3.5-flash-lite',
        contents: [prompt, { inlineData: { mimeType: 'image/jpeg', data: base64Data } }]
      });
      const raw = (resp?.text || '').replace(/```json|```/g, '').trim();
      return JSON.parse(String(raw).replace(/^\uFEFF/, ''));
    }
    return null;
  } catch (err) {
    console.error('Error analizando comprobante Vision:', err?.message || err);
    return null;
  }
}
// === UPGRADE V4: INVENTARIO ESTRICTO, TOTAL REAL, MEMORIA Y APROBACION LLAVE ===
// === PANEL INTERACTIVO /MOD (MENU, VARIANTES, PRECIOS Y ROLES) ===
const MOD_ACCESS_PIN = String(process.env.MOD_PIN || '2026').trim();
const modAwaitingPin = new Set();
function isChatAuthorizedMod(id) { const s = String(id); if (adminChatIds.has(s)) return true; const st = loadRolesState(); if (Array.isArray(st.rolPorChat) && st.rolPorChat.some(r => String(r.chatId) === s)) { adminChatIds.add(s); return true; } return false; }
function authorizeChatMod(id, u) { const s = String(id); adminChatIds.add(s); const st = loadRolesState(); if (!Array.isArray(st.rolPorChat)) st.rolPorChat = []; if (!st.rolPorChat.some(r => String(r.chatId) === s)) { st.rolPorChat.push({ chatId: s, nombre: u?.first_name || 'Admin', rol: 'Administrador', fecha: getColombiaTimeStr() }); saveRolesState(st); } }
const modPendingPriceEdit = new Map();

function loadRolesState() {
  try {
    const rPath = path.join(__dirname, 'estado_roles.json');
    if (fs.existsSync(rPath)) return JSON.parse(fs.readFileSync(rPath, 'utf8'));
  } catch (err) { console.error('Error en bloque interno:', err?.message || err); }
  return { rolPorChat: [], perfilesAcceso: [], pinesActivos: [], solicitudesPendientes: [], contadorSolicitudes: 1, historialCambios: [] };
}

function saveRolesState(state) {
  try {
    fs.writeFileSync(path.join(__dirname, 'estado_roles.json'), JSON.stringify(state, null, 2), 'utf8');
  } catch (err) { console.error('Error en bloque interno:', err?.message || err); }
}

function loadRawMenu() {
  try {
    const mPath = path.join(__dirname, 'menu_rapido.json');
    if (fs.existsSync(mPath)) return JSON.parse(fs.readFileSync(mPath, 'utf8'));
  } catch (err) { console.error('Error en bloque interno:', err?.message || err); }
  return { productos: [] };
}

function saveRawMenu(menuObj) {
  try {
    fs.writeFileSync(path.join(__dirname, 'menu_rapido.json'), JSON.stringify(menuObj, null, 2), 'utf8');
  } catch (err) { console.error('Error en bloque interno:', err?.message || err); }
}

async function sendTelegramKeyboard(chatId, text, inlineKeyboard) {
  if (!TELEGRAM_BOT_TOKEN || !chatId) return;
  const apiUrl = `https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/sendMessage`;
  try {
    const r = await fetch(apiUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: chatId,
        text,
        parse_mode: 'Markdown',
        reply_markup: { inline_keyboard: inlineKeyboard }
      })
    });
    if (r.ok) return;
  } catch (err) { console.error('Error en bloque interno:', err?.message || err); }

  await fetch(apiUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      chat_id: chatId,
      text: String(text || '').replace(/[*_`]/g, ''),
      reply_markup: { inline_keyboard: inlineKeyboard }
    })
  }).catch((e) => console.error('Error teclado TG:', e?.message || e));
}
async function showModMainPanel(chatId) {
  const menu = loadRawMenu();
  const prods = Array.isArray(menu.productos) ? menu.productos : [];
  const rows = [];
  for (let i = 0; i < prods.length; i += 2) {
    const row = [];
    for (let j = i; j < i + 2 && j < prods.length; j++) {
      const pr = prods[j];
      const icon = pr.disponible ? 'ðŸŸ¢' : 'ðŸ”´';
      row.push({ text: `${icon} ${pr.nombre}`, callback_data: `mod_cat:${pr.id}` });
    }
    rows.push(row);
  }
  rows.push([{ text: 'ðŸ‘¥ Ver Roles y Estado', callback_data: 'mod_roles' }]);
  await sendTelegramKeyboard(
    chatId,
    'ðŸ› ï¸ *PANEL DE CONTROL /MOD — ¡YA VOY!*\n\nToca una categoría para *encender/apagar*, ver sus *variantes* o ponerles *precio* en vivo (el bot de clientes se actualiza al instante):',
    rows
  );
}

async function showModCategoryPanel(chatId, prodId) {
  const menu = loadRawMenu();
  const pr = (menu.productos || []).find(x => x.id === prodId);
  if (!pr) return;
  const rows = [
    [{ text: pr.disponible ? 'ðŸ”´ Apagar Categoría completa' : 'ðŸŸ¢ Encender Categoría completa', callback_data: `mod_tog_cat:${pr.id}` }]
  ];
  (pr.variantes || []).forEach((v, idx) => {
    const icon = v.disponible ? 'ðŸŸ¢' : 'ðŸ”´';
    const precioTxt = Number(v.precio || 0) > 0 ? ` ($${Number(v.precio).toLocaleString('es-CO')})` : ' (Sin precio)';
    rows.push([
      { text: `${icon} ${v.nombre}${precioTxt}`, callback_data: `mod_tog_var:${pr.id}:${idx}` },
      { text: 'ðŸ’² Precio', callback_data: `mod_price_var:${pr.id}:${idx}` }
    ]);
  });
  rows.push([{ text: 'â¬…ï¸ Volver al menú /mod', callback_data: 'mod_home' }]);
  await sendTelegramKeyboard(
    chatId,
    `ðŸ“¦ *Categoría: ${pr.nombre}* (${pr.disponible ? 'ACTIVA ðŸŸ¢' : 'APAGADA ðŸ”´'})\n\n• Toca una variante para activar/desactivar.\n• Toca *ðŸ’² Precio* para fijar su valor en pesos:`,
    rows
  );
}
const pendingLlaveApprovals = new Map();

function getStrictAvailableMenu() {
  try {
    return readPersistentMenuList().filter((it) => {
      if (!it) return false;
      if (it.agotado === true || it.available === false || it.disponible === false) return false;
      if (it.stock !== undefined && Number(it.stock) <= 0) return false;
      return true;
    });
  } catch (_) {
    return [];
  }
}

function formatMenuForChat(menuList) {
  if (!menuList || menuList.length === 0) {
    return 'En este momento estamos actualizando nuestra carta en cocina, dime qué se te antoja y te confirmo al instante.';
  }
  return menuList.map(item => {
    if (item.variantes && item.variantes.length > 0) {
      const vText = item.variantes.map(v => v.precio > 0 ? `${v.nombre} ($${v.precio.toLocaleString('es-CO')})` : v.nombre).join(', ');
      return `• *${item.nombre}:* ${vText}`;
    }
    return item.precioBase > 0 ? `• *${item.nombre}* — $${item.precioBase.toLocaleString('es-CO')} COP` : `• *${item.nombre}*`;
  }).join('\n');
}

function getActiveCustomerOrders(chatId) {
  const active = [];
  const target = String(chatId);
  for (const shift of Object.values(db.shifts || {})) {
    for (const d of (shift.deliveries || [])) {
      if (d.cancelled || String(d.telegramChatId || '') !== target) continue;
      const st = String(d.dispatchStatus || '').toLowerCase();
      if (!['done', 'entregado', 'completado', 'cancelled'].includes(st)) active.push(d);
    }
  }
  return active;
}

async function sendTelegramPhotoWithButtons(chatId, fileId, caption, inlineKeyboard) {
  if (!TELEGRAM_BOT_TOKEN || !chatId || !fileId) return;
  try {
    await fetch(`https://telegram.org{TELEGRAM_BOT_TOKEN}/sendPhoto`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: chatId,
        photo: fileId,
        caption,
        parse_mode: 'Markdown',
        reply_markup: inlineKeyboard ? { inline_keyboard: inlineKeyboard } : undefined
      })
    });
  } catch (e) { console.error('Error foto admin TG:', e?.message || e); }
}
const yavoyAi = process.env.GEMINI_API_KEY ? new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY }) : null;

async function askGeminiAssistant(session, userText) {
  const strictMenu = getStrictAvailableMenu();
  const activeStoreObj = resolveSessionStore(session);
  const allStoresNames = getAllRegisteredStores().map(s => s.name + ' (' + (s.barrio || 'Local') + ')').join(', ');
  const liveStats = getLiveDeliveryStatsForBot();
  const storeContextLine = (session?.draft?.storeId
    ? 'TIENDA ELEGIDA POR EL CLIENTE: ' + (activeStoreObj.name || session.draft.storeId) + ' (Ubicación: ' + (activeStoreObj.barrio || 'Local') + ').'
    : 'TIENDAS ABIERTAS DISPONIBLES AHORA:\n' + liveStats.storesListText) +
    '\nESTADÍSTICAS DE ENTREGA EN VIVO (Dosquebradas y Pereira): ' + liveStats.flowLabel +
    ' | Tiempo estimado actual: ' + liveStats.minEta + ' a ' + liveStats.maxEta + ' min' +
    ' | Domiciliarios en línea: ' + Math.max(1, liveStats.onlineCouriers) +
    ' | Pedidos en curso: ' + liveStats.activeDeliveries +
    '. (Cuando saludes o el cliente pregunte qué hay abierto o cuánto demora, muéstrale de forma breve y atractiva las tiendas abiertas hoy y esta estadística de tiempo estimado de entrega).';
  const menuDesc = storeContextLine + '\n' + (strictMenu.length > 0 ? formatMenuForChat(strictMenu) : 'Sin productos disponibles cargados en este momento.');
  const _q1 = await calculateFairDeliveryQuote({ store: resolveSessionStore(session), neighborhood: session.draft.address }); const fee = _q1.deliveryFee; session.draft.deliveryFee = fee; session.draft.rainFee = _q1.rainFee; session.draft.rainPoint = _q1.rainPoint; session.draft.nightFee = _q1.nightFee;
  if (!Array.isArray(session.history)) session.history = [];
  session.history.push({ role: 'Cliente', text: userText });
  if (session.history.length > 8) session.history = session.history.slice(-8);
  const historyText = session.history.map(h => `${h.role}: ${h.text}`).join('\n');

  const systemPrompt = `Eres el asesor de "¡Ya voy!" en Pereira y Dosquebradas (Colombia).
Tono y personalidad:
- Hablas como un anfitrión paisa de Pereira/Dosquebradas: cálido, formal, respetuoso, ágil y natural ("con todo el gusto", "claro que sí", "qué más pues", "de una").
- JAMÁS muestres rasgos de robot ni uses respuestas frías o mecánicas. Ten memoria y coherencia lógica en todo el chat.

REGLAS ESTRICTAS:
${buildBotRulesAddendum()}
3. CUMPLIMIENTO LEGAL (Ley 1581 de 2012, Decreto 1377 de 2013 y Ley 1480 de 2011): Antes de confirmar cualquier pedido o recoger datos personales (propios o de un tercero que recibe), informa siempre el valor total cerrado (productos + domicilio + recargos aplicables) y pide que el cliente confirme respondiendo "ACEPTO" tras revisar Términos y Condiciones (https://yavoy-nd6a.onrender.com/terminos.html) y Política de Privacidad (https://yavoy-nd6a.onrender.com/privacidad.html). Aclara que los datos se tratan únicamente para gestionar, entregar y dar soporte al pedido.

1. SOLO ofrece lo que está en DISPONIBLES HOY. Si algo NO aparece aquí, está AGOTADO: jamás lo ofrezcas ni digas que tenemos de todo.
2. PEDIDOS PARA OTRA PERSONA (regalo o tercero): el pago es OBLIGATORIO por transferencia cubriendo productos + domicilio completo antes de despachar. Pide siempre nombre de quien recibe, dirección/barrio de destino y referencia del comprobante; aclara que quien recibe paga $0 en puerta y la tienda entrega el valor del envío al domiciliario.
 Si algo NO aparece aquí, está AGOTADO: jamás lo ofrezcas ni digas que tenemos de todo.
DISPONIBLES HOY:
${menuDesc}
2. Si pide algo agotado, discúlpate amablemente y ofrécele solo lo que SÍ está en DISPONIBLES HOY.
3. Calcula SIEMPRE el subtotal de productos + domicilio (Dosquebradas: $4.000-$5.000; Pereira: $6.500-$8.000; actual: $${fee.toLocaleString('es-CO')}) y dale siempre el VALOR TOTAL A PAGAR (Productos + Domicilio = Total).
4. Solicita con naturalidad: productos disponibles, dirección exacta y barrio en Pereira/Dosquebradas, y pago ("Llave" o "Efectivo" indicando billete para devuelta).
5. Al tener todo completo y con el TOTAL calculado, presenta el resumen y pide confirmar ("sí", "listo", "confirmar", "de una").

Estado actual:
- Productos: ${session.draft.items || 'Pendiente'}
- Subtotal: $${Number(session.draft.subtotal || 0).toLocaleString('es-CO')}
- Dirección: ${session.draft.address || 'Pendiente'}
- Domicilio: $${fee.toLocaleString('es-CO')}
- Total: $${(Number(session.draft.subtotal || 0) + fee).toLocaleString('es-CO')}
- Pago: ${session.draft.paymentMethod || 'Pendiente'} ${session.draft.paymentNotes ? '(' + session.draft.paymentNotes + ')' : ''}

Historial:
${historyText}

Al final agrega SIEMPRE en una última línea oculta:
DATA_JSON:{"items":"...","subtotal":0,"address":"...","paymentMethod":"Llave|Efectivo|","paymentNotes":"...","readyToConfirm":false}`;

  const applyParsedJson = async (rawReply) => {
    const cleanedRaw = String(rawReply || '').replace(/```json|```/gi, '');
    const match = cleanedRaw.match(/DATA_JSON:\s*(\{[\s\S]*?\})(?:\s*$|\n)/);
    let cleanText = cleanedRaw.replace(/DATA_JSON:\s*\{[\s\S]*?\}(?:\s*$|\n)/, '').trim();
    if (match) {
      try {
        const parsed = JSON.parse(String(match[1]).replace(/^\uFEFF/, ''));
        if (parsed.items && parsed.items !== 'Pendiente') session.draft.items = String(parsed.items).trim();
        if (Number(parsed.subtotal) > 0) session.draft.subtotal = Number(parsed.subtotal);
        if (parsed.address && parsed.address !== 'Pendiente') {
          session.draft.address = String(parsed.address).trim();
          const _q2 = await calculateFairDeliveryQuote({ store: resolveSessionStore(session), neighborhood: session.draft.address });
          session.draft.deliveryFee = _q2.deliveryFee;
          session.draft.rainFee = _q2.rainFee;
          session.draft.rainPoint = _q2.rainPoint;
          session.draft.nightFee = _q2.nightFee;
        }
        if (parsed.paymentMethod === 'Llave' || parsed.paymentMethod === 'Efectivo') session.draft.paymentMethod = parsed.paymentMethod;
        if (parsed.paymentNotes) session.draft.paymentNotes = String(parsed.paymentNotes).trim();
        if (session.draft.items && session.draft.address && session.draft.paymentMethod) {
          session.step = 'confirm';
        }
      } catch (err) {
        console.error('Error parseando DATA_JSON del bot:', err?.message || err, match[1]);
      }
    } else {
      console.warn('Gemini respondió sin bloque DATA_JSON válido');
    }
    if (cleanText) session.history.push({ role: 'Asesor', text: cleanText });
    return cleanText || null;
  };
  if (yavoyAi) {
    const modelos = [process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite'];
    for (const modelName of [...new Set(modelos)]) {
      try {
        const resp = await yavoyAi.models.generateContent({ model: modelName, contents: `${systemPrompt}\n\nResponde al cliente:` });
        const out = await applyParsedJson(resp?.text || '');
        if (out) return out;
      } catch (err) { console.error('Error modelo Gemini', modelName, err?.message || err); }
    }
  }
  }

// === BRIDGE WEB /ADMINISTRADOR <-> TELEGRAM ===
async function showFlotaPanel(chatId) {
  const list = Array.isArray(db.couriers) ? db.couriers : [];
  const rows = list.map(r => [{
    text: `${r.online !== false ? 'ðŸŸ¢' : 'ðŸ”´'} ${r.name} (${r.vehicle || 'Moto'})`,
    callback_data: `flota_tog:${r.id}`
  }]);
  rows.push([{ text: 'â¬…ï¸ Volver a /mod', callback_data: 'mod_home' }]);
  await sendTelegramKeyboard(chatId, '🛵 *CONTROL DE FLOTA (DOMICILIARIOS)*\n\nToca un repartidor para ponerlo en línea o desconectarlo en el panel web:', rows);
}


const activeAdminChatChannel = new Map();

async function showChatsInbox(chatId) {
  const chats = (db && db.chats) || {};
  const slugs = Object.keys(chats);
  if (!slugs.length) {
    await sendTelegramMessage(chatId, 'ðŸ’¬ *Buzón de Soporte Web*\n\nTodavía no hay mensajes de tiendas. Cuando una tienda escriba, te notificaré aquí al instante.');
    return;
  }
  const rows = slugs.slice(0, 10).map(slug => {
    const msgs = Array.isArray(chats[slug]) ? chats[slug] : [];
    const last = msgs[msgs.length - 1];
    const preview = last ? String(last.text || '').slice(0, 22) : 'Sin mensajes';
    return [{ text: 'ðŸ’¬ ' + slug + ': ' + preview, callback_data: 'open_chat:' + slug }];
  });
  rows.push([{ text: 'â¬…ï¸ Volver a /mod', callback_data: 'mod_home' }]);
  await sendTelegramKeyboard(chatId, 'ðŸ’¬ *NOTIFICACIONES Y CHATS DE TIENDAS*\n\nToca una tienda para abrir la conversación directa:', rows);
}

async function openDirectStoreChat(chatId, slug) {
  activeAdminChatChannel.set(String(chatId), slug);
  const msgs = (db && db.chats && Array.isArray(db.chats[slug])) ? db.chats[slug] : [];
  const recent = msgs.slice(-8);
  const formatted = recent.length > 0
    ? recent.map(m => (String(m.sender || '').toLowerCase() === 'gerencia' ? 'ðŸŸ¢ Gerencia: ' : 'ðŸª ' + (m.senderName || m.sender || slug) + ': ') + m.text + ' (_' + (m.time || '') + '_)').join('\n')
    : '_(no hay mensajes anteriores en este canal)_';
  await sendTelegramKeyboard(
    chatId,
    'ðŸ’¬ *CHAT DIRECTO ACTIVO CON: ' + slug + '*\n\n' + formatted + '\n\nâœï¸ *Escribe tu mensaje normalmente aquí* (va directo a la web):',
    [[
      { text: 'ðŸ”´ Salir sin cerrar', callback_data: 'close_direct_chat' },
      { text: 'ðŸ—‘ï¸ Finalizar y Limpiar Chat', callback_data: 'finalize_store_chat:' + slug }
    ]]
  );
}

async function handleAdminWebBridge(chatId, text) {
  const clean = String(text || '').trim();
  const lower = clean.toLowerCase();
  const _shieldKey = 'tg:' + String(chatId);
  const _shield = checkAbuseShield(db, _shieldKey, clean);
  if (_shield.changed && typeof saveDb === 'function') saveDb(db);
  if (_shield.blocked) return _shield.reply;
  const _smartReply = (typeof session !== 'undefined' && session) ? handleSmartBotTurn(session, clean) : null;
  if (_smartReply) return _smartReply;
  if (['/chats', 'chats', '/chat', 'chat', '/abrirchat', 'abrir chat', '/notificaciones', 'notificaciones'].includes(lower)) {
    await showChatsInbox(chatId);
    return null;
  }
  if (lower === '/finalizarchat' && activeAdminChatChannel.has(String(chatId))) {
    const sl = activeAdminChatChannel.get(String(chatId));
    activeAdminChatChannel.delete(String(chatId));
    const port = process.env.PORT || 3000;
    await fetch('http://127.0.0.1:' + port + '/api/chat/' + encodeURIComponent(sl) + '/close', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }
    }).catch(() => {});
    return 'ðŸ—‘ï¸ *Chat finalizado y caché limpiado* para *' + sl + '*.';
  }
  if (lower === '/salirchat') {
    activeAdminChatChannel.delete(String(chatId));
    return 'ðŸŸ¢ Saliste del chat directo con la tienda.';
  }
  if (activeAdminChatChannel.has(String(chatId)) && !clean.startsWith('/')) {
    const slug = activeAdminChatChannel.get(String(chatId));
    const port = process.env.PORT || 3000;
    await fetch('http://127.0.0.1:' + port + '/api/chat/' + encodeURIComponent(slug), {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sender: 'gerencia', senderName: 'Gerencia ¡Ya voy!', text: clean, role: 'gerencia' })
    }).catch(() => {});
    return 'âœ… Enviado a *' + slug + '* (_escribe otro mensaje, /finalizarchat o /salirchat_)';
  }

  if (['/kpi', 'kpi', '/resumen', 'resumen'].includes(lower)) {
    let total = 0, inRoute = 0, pending = 0, money = 0, ownerCut = 0;
    for (const sh of Object.values(db.shifts || {})) {
      for (const d of (sh.deliveries || [])) {
        if (d.cancelled || d.dispatchStatus === 'cancelled') continue;
        total++;
        const st = String(d.dispatchStatus || '').toLowerCase();
        if (st.includes('route') || st.includes('en ruta')) inRoute++;
        else if (!['done', 'entregado', 'completado'].includes(st)) pending++;
        const fee = Number(d.deliveryFee || d.amount || 5000);
        money += Number(d.totalAmount || fee);
        ownerCut += Math.round(fee * 0.2);
      }
    }
    return `ðŸ“Š *KPIs PANEL /ADMINISTRADOR*\n• Ganancia Dueño (20%): *$${ownerCut.toLocaleString('es-CO')} COP*\n• Dinero movido: *$${money.toLocaleString('es-CO')} COP*\n• Ã“rdenes activas: *${total}*\n• En ruta: *${inRoute}* | Pendientes: *${pending}*`;
  }

  if (['/flota', 'flota'].includes(lower)) {
    await showFlotaPanel(chatId);
    return null;
  }
  if (lower.startsWith('/despachar')) {
    const parts = clean.replace(/^\/despachar\s*/i, '').split('|').map(s => s.trim());
    if (parts.length < 2 || !parts[0]) return 'âš ï¸ Uso: `/despachar Tienda Ferre | La Pradera | 5000 | Efectivo`';
    const [tienda, barrio, tarifaStr = '5000', pago = 'Efectivo'] = parts;
    const fee = Number(String(tarifaStr).replace(/[^\d]/g, '')) || 5000;
    const shiftKeys = Object.keys(db.shifts || {});
    const shiftId = shiftKeys[0] || 'shift_default';
    if (!db.shifts[shiftId]) db.shifts[shiftId] = { storeId: 'store_yavoy', deliveries: [] };
    const orderId = 'YVY-' + Math.floor(100000 + Math.random() * 900000);
    const pin = String(Math.floor(1000 + Math.random() * 9000));
    db.shifts[shiftId].deliveries.push({
      orderId, itemsSummary: `Despacho Directo - ${tienda}`, neighborhood: barrio,
      amount: fee, deliveryFee: fee, totalAmount: fee, paymentMethod: pago, paymentDisplay: pago,
      deliveryPin: pin, dispatchStatus: 'En preparación (5 min)', createdAtMs: Date.now(), courierName: 'Por asignar'
    });
    saveDb(db);
    return `âœ… *Orden despachada al radar web*\n• Código: *${orderId}*\n• Tienda: *${tienda}*\n• Barrio: *${barrio}*\n• Tarifa: *$${fee.toLocaleString('es-CO')} COP*`;
  }

  if (lower.startsWith('/cancelar')) {
    const id = clean.replace(/^\/cancelar\s*/i, '').trim();
    if (!id) return 'âš ï¸ Uso: `/cancelar YVY-123456`';
    let found = null;
    for (const sh of Object.values(db.shifts || {})) {
      for (const d of (sh.deliveries || [])) {
        if (String(d.orderId || '').toLowerCase() === id.toLowerCase()) {
          d.cancelled = true; d.dispatchStatus = 'cancelled'; d.cancelledBy = 'Admin Tg'; found = d;
        }
      }
    }
    if (!found) return `âŒ No se encontró el pedido *${id}*.`;
    saveDb(db);
    if (found.telegramChatId) await sendTelegramMessage(found.telegramChatId, `âš ï¸ Tu pedido *${found.orderId}* ha sido cancelado por la administración.`);
    return `ðŸ—‘ï¸ *Pedido ${found.orderId} cancelado* y eliminado de todas las pantallas web.`;
  }

  if (lower.startsWith('/soporte')) {
    const parts = clean.replace(/^\/soporte\s*/i, '').split('|').map(s => s.trim());
    if (parts.length < 2) return 'âš ï¸ Uso: `/soporte tienda-ferre | Ya va el domiciliario en camino`';
    const [storeSlug, msgText] = parts;
    const port = process.env.PORT || 3000;
    await fetch(`http://127.0.0.1:${port}/api/chat/${encodeURIComponent(storeSlug)}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sender: 'gerencia', senderName: 'Gerencia ¡Ya voy!', text: msgText, role: 'gerencia' })
    }).catch(() => {});
    return `ðŸ’¬ Mensaje enviado al Chat Soporte web de *${storeSlug}*.`;
  }

  return undefined;
}
async function handleAdminConversation(chatId, text, tgUser) {
  const bridgeRes = await handleAdminWebBridge(chatId, text);
  if (bridgeRes !== undefined) return bridgeRes;
  const clean = String(text || '').trim();
  const lower = clean.toLowerCase();

  if (lower === '/mod' || lower === 'mod' || lower === 'menu' || lower === 'carta' || lower === 'productos') {
    await showModMainPanel(chatId);
    return null;
  }

  if (lower === '/pedidos' || lower === 'pedidos' || lower === 'ordenes' || lower === 'órdenes') {
    const active = [];
    for (const shift of Object.values(db.shifts || {})) {
      for (const d of (shift.deliveries || [])) {
        if (!d.cancelled && !['done', 'entregado', 'completado', 'cancelled'].includes(String(d.dispatchStatus || '').toLowerCase())) {
          active.push(d);
        }
      }
    }
    if (active.length === 0) return 'Ordenes activas: No hay pedidos pendientes ni en ruta en este momento.';
    const lines = active.slice(-15).map(d => `*${d.orderId}* | ${d.itemsSummary}\nDir: ${d.neighborhood} | Pago: ${d.paymentDisplay || d.paymentMethod}\nEstado: *${d.dispatchStatus}* (${d.courierName || 'Sin RT'})`);
    return `*ORDENES ACTIVAS (${active.length}):*\n\n${lines.join('\n\n')}`;
  }

  if (lower === '/cierre' || lower === 'cierre' || lower === '/caja' || lower === 'caja') {
    let count = 0, totalEfectivo = 0, totalLlave = 0;
    for (const shift of Object.values(db.shifts || {})) {
      for (const d of (shift.deliveries || [])) {
        if (d.cancelled) continue;
        count++;
        const val = Number(d.totalAmount || d.amount || 0);
        if (String(d.paymentMethod || '').toLowerCase().includes('llave')) totalLlave += val;
        else totalEfectivo += val;
      }
    }
    return `*RESUMEN DE CAJA Y OPERACION*\n• Pedidos validos: *${count}*\n• Total Efectivo: *$${totalEfectivo.toLocaleString('es-CO')} COP*\n• Total Llave: *$${totalLlave.toLocaleString('es-CO')} COP*\n• Pagos Llave por aprobar: *${pendingLlaveApprovals.size}*`;
  }

  if (lower === '/repartidores' || lower === 'repartidores' || lower === 'domiciliarios') {
    const list = Array.isArray(db.couriers) ? db.couriers : [];
    if (list.length === 0) return 'No hay repartidores registrados en el sistema.';
    const lines = list.map(c => `• *${c.name}* (${c.vehicle || 'Moto'}) — ${c.online !== false ? 'En linea' : 'Desconectado'}`);
    return `*REPARTIDORES (${list.length}):*\n\n${lines.join('\n')}`;
  }

  if (lower === '/variables' || lower === 'variables' || lower === '/estado' || lower === 'estado') {
    const strictMenu = getStrictAvailableMenu();
    return `*VARIABLES Y ESTADO DEL SISTEMA*\n• Rol actual: *Administrador autorizado*\n• PIN de acceso (/mod): \`${MOD_ACCESS_PIN}\`\n• Motor Gemini: *${process.env.GEMINI_API_KEY ? 'Conectado' : 'Sin clave'}*\n• Motor OpenAI: *${process.env.OPENAI_KEY ? 'Conectado' : 'Sin clave'}*\n• Categorias activas: *${strictMenu.length}*\n• Admins conectados: *${adminChatIds.size}*`;
  }

  if (lower === 'comandos' || lower === '/comandos' || lower === '/ayuda' || lower === 'ayuda' || lower === 'hola' || lower === '/start') {
    return `*PANEL ADMINISTRATIVO — COMANDOS DISPONIBLES*\n\n• \`/mod\` — Panel interactivo de menu, variantes y precios.\n• \`/pedidos\` — Ver ordenes activas en cocina, cola o ruta.\n• \`/cierre\` — Consultar resumen de caja (Efectivo vs. Llave).\n• \`/repartidores\` — Ver estado de los domiciliarios.\n• \`/variables\` — Ver estado de variables, motores IA y PIN.\n• \`/salirmod\` — Cerrar sesion de administrador (volver a modo cliente).\n• /kpi — KPIs del radar web\n• /despachar Tienda | Barrio | Tarifa | Pago — Despacho rapido\n• /cancelar YVY-XXXXXX — Cancelar orden en web\n• /soporte tienda-ferre | mensaje — Chat soporte web\n• /flota — Activar/desactivar domiciliarios`;
  }

  return '*Modo Administrador activo.* Escribe `comandos` para ver las opciones de gestion, `/mod` para editar el menu o `/salirmod` para volver al modo cliente.';
}
async function handleClientConversation(chatId, text, tgUser) {
  const clean = String(text || '').trim();
  const lower = clean.toLowerCase();
  let session = clientSessions.get(chatId);
  if (!session) { session = createFreshSession(); session.history = []; clientSessions.set(chatId, session); }

  if (!session.legalConsentAccepted && /(acepto|acept[oó]|s[ií]\s+acept[oó]|autorizo|de acuerdo|listo(\s+el\s+pedido)?|confirmo|dale|de\s+una)\b/i.test(clean)) {
    session.legalConsentAccepted = true;
    session.legalConsentAt = new Date().toISOString();
  }


  const activeOrders = getActiveCustomerOrders(chatId);

  if (lower.startsWith('/start ') || lower.startsWith('start ')) {
    const payload = clean.split(/\s+/)[1] || '';
    const storeSlug = payload.replace(/^tienda[_-]/i, '').trim();
    session = createFreshSession();
    session.step = 'items';
    session.history = [];
    if (storeSlug) {
      const matched = detectStoreFromText(storeSlug) || getAllRegisteredStores().find(s => s.storeId.toLowerCase() === storeSlug.toLowerCase());
      if (matched) {
        session.draft.storeId = matched.storeId;
        session.draft.storeName = matched.name;
      }
    }
    clientSessions.set(chatId, session);
  } else if (['/start', 'start', 'reiniciar', 'cancelar'].includes(lower)) {
    session = createFreshSession();
    session.step = 'items';
    session.history = [];
    clientSessions.set(chatId, session);
  }
  const mentionedStore = detectStoreFromText(clean);
  if (mentionedStore && session?.draft) {
    session.draft.storeId = mentionedStore.storeId;
    session.draft.storeName = mentionedStore.name;
  }

  if (!session.warnedActiveOrder && activeOrders.length > 0 && !session.draft.items) {
    session.warnedActiveOrder = true;
    const ord = activeOrders[0];
    const aiCtx = await askGeminiAssistant(session, `${clean} [Nota interna: el cliente tiene activo el pedido ${ord.orderId} en "${ord.dispatchStatus}". Avísale con calidez que aún tiene esa orden pendiente/en ruta y que si desea realizar otro pedido claro que se puede, pero saldría aparte con diferencia en el tiempo de llegada]`);
    if (aiCtx) return aiCtx;
  }
  const isConfirmWord = /^(confirmar|confirmo|confirmado|acepto|acept[oó]|aceptar|si|s[ií]|dale|listo|ok|okay|vale|perfecto|de una|hagale|h[aá]gale|claro|correcto|exacto|enviar|env[ií]alo|m[aá]ndalo|procede|todo bien|est[aá] bien)\b/.test(lower);
  const hasAllDraft = Boolean(session.draft?.items && session.draft?.address && session.draft?.paymentMethod);
  if (hasAllDraft && isConfirmWord && session.step !== 'awaiting_receipt') session.step = 'confirm';
  if (session.step === 'confirm' && isConfirmWord) {
    const _q3 = await calculateFairDeliveryQuote({ store: resolveSessionStore(session), neighborhood: session.draft.address }); const fee = _q3.deliveryFee; session.draft.deliveryFee = fee; session.draft.rainFee = _q3.rainFee; session.draft.rainPoint = _q3.rainPoint; session.draft.nightFee = _q3.nightFee;
    const sub = Number(session.draft.subtotal || 0);
    const total = sub + fee;
    const isLlave = String(session.draft.paymentMethod || '').toLowerCase().includes('llave');

    if (isLlave) {
      const tempCode = 'PAY-' + Math.floor(1000 + Math.random() * 9000);
      session.step = 'awaiting_receipt';
      session.pendingPaymentCode = tempCode;
      pendingLlaveApprovals.set(tempCode, { tempCode, chatId, tgUser, draft: { ...session.draft, deliveryFee: fee, totalAmount: total }, createdAt: getColombiaTimeStr() });
      await notifyAdminsTelegram(`â³ *PEDIDO ESPERANDO PAGO LLAVE (${tempCode})*\nCliente: *${tgUser?.first_name || 'Cliente'}*\nPedido: *${session.draft.items}*\nDirección: *${session.draft.address}*\nTotal: *$${total.toLocaleString('es-CO')} COP*\n*(Aún NO pasa a cocina hasta aprobar comprobante)*.`);
      return `¡De una! Ya tengo tu pedido listo (*${tempCode}*), pero antes de pasarlo a cocina necesitamos confirmar tu transferencia por *Llave / Bre-B*. ðŸ“²\n\n• *Pedido:* ${session.draft.items}\n• *Dirección:* ${session.draft.address}\n${sub > 0 ? `• *Subtotal:* $${sub.toLocaleString('es-CO')} COP\n` : ''}• *Domicilio:* $${fee.toLocaleString('es-CO')} COP\n• *Total a transferir:* *$${total.toLocaleString('es-CO')} COP*\n\nPor favor realiza la transferencia y *envíame por aquí mismo la foto del comprobante*. Apenas verifiquemos el ingreso en el banco, pasa directo a cocina. ðŸ‘¨â€ðŸ³ðŸ”¥`;
    }
    const saved = saveConfirmedOrderToSystem(session, tgUser, chatId);
    clientSessions.delete(chatId);
    if (!saved) return 'âš ï¸';
    await notifyAdminsTelegram(`ðŸš¨ *NUEVO PEDIDO EN COCINA (EFECTIVO)*\nCódigo: *${saved.orderId}*\nCliente: *${tgUser?.first_name || 'Cliente TG'}*\nPedido: *${saved.itemsSummary}*\nDirección: *${saved.neighborhood}*\nTotal: *$${total.toLocaleString('es-CO')} COP*\nPago: *${saved.paymentDisplay}*`);
    return `âœ… *¡Listo pues! Tu pedido ya quedó confirmado y pasó directo a cocina (5 min).* ðŸ”¥\n\n• *Código:* ${saved.orderId}\n• *Pedido:* ${saved.itemsSummary}\n• *Dirección:* ${saved.neighborhood}\n${sub > 0 ? `• *Subtotal:* $${sub.toLocaleString('es-CO')} COP\n` : ''}• *Domicilio:* $${fee.toLocaleString('es-CO')} COP\n• *Total a pagar en efectivo:* *$${total.toLocaleString('es-CO')} COP*\n• *Pago:* ${saved.paymentDisplay}\n• 🔐 *PIN de entrega (4 dígitos):* `${saved.deliveryPin}` _(entrégalo al domiciliario al recibir)_\n\nYa mismo empezamos a prepararlo y te aviso por aquí cuando salga el domiciliario. 🛵`;
  }

  if (session.step === 'awaiting_receipt') {
    return 'Estoy pendiente de la *foto o captura de tu comprobante de Llave* para confirmar el ingreso con el banco y mandar tu pedido a cocina de una vez. ðŸ“²';
  }

  const aiReply = await askGeminiAssistant(session, clean);
  if (aiReply) return aiReply;

  return `¡Con todo el gusto! Hoy tenemos disponible:\n\n${formatMenuForChat(getStrictAvailableMenu())}\n\nCuéntame qué deseas pedir y a qué dirección de Pereira o Dosquebradas te lo enviamos. ðŸ˜Š`;
}

let telegramOffset = 0;
let telegramModeActive = true;

async function sendTelegramMessage(chatId, text) { if (String(chatId) === String(TELEGRAM_CHAT_ID) && /NUEVO PEDIDO EN COCINA|PEDIDO ESPERANDO PAGO/i.test(String(text || "")) && /PIN de entrega/i.test(String(text || ""))) return;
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
  try {
    await fetch(`https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/setMyCommands`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        commands: [
          { command: 'start', description: 'Iniciar o ver carta disponible' },
          { command: 'adm', description: 'Entrar al modo Administrador' },
          { command: 'mod', description: 'Editar menu, variantes y precios' },
          { command: 'chat', description: 'Buzon y chat directo con tiendas' },
          { command: 'kpi', description: 'Ver KPIs del panel web' },
          { command: 'pedidos', description: 'Ver ordenes activas' },
          { command: 'cierre', description: 'Resumen de caja Efectivo y Llave' },
          { command: 'flota', description: 'Activar o desactivar domiciliarios' },
          { command: 'comandos', description: 'Lista de comandos disponibles' },
          { command: 'salirmod', description: 'Cerrar sesion de Administrador' }
        ]
      })
    });
  } catch (err) { console.error('Error en bloque interno:', err?.message || err); }
  if (!TELEGRAM_BOT_TOKEN) return;
  try { await fetch(`https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/deleteWebhook?drop_pending_updates=false`); } catch (err) { console.error('Error en bloque interno:', err?.message || err); }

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

        if (upd.callback_query) {
          const cb = upd.callback_query;
          const cbData = String(cb.data || '');
          const adminId = cb.from?.id;
          await fetch(`https://telegram.org{TELEGRAM_BOT_TOKEN}/answerCallbackQuery`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ callback_query_id: cb.id })
          }).catch(() => {});

          if ((cbData.startsWith('mod_') || cbData.startsWith('approve_pay:') || cbData.startsWith('reject_pay:')) && !isChatAuthorizedMod(adminId)) { await sendTelegramMessage(adminId, 'No tienes permisos de administrador.'); continue; }
          if (cbData.startsWith('flota_tog:')) { const cid = cbData.split(':')[1]; const cr = (db.couriers || []).find(x => String(x.id) === String(cid)); if (cr) { cr.online = cr.online === false; saveDb(db); } await showFlotaPanel(adminId); continue; }
          if (cbData.startsWith('open_chat:')) {
            await openDirectStoreChat(adminId, cbData.split(':')[1]);
            continue;
          }
          if (cbData === 'close_direct_chat') {
            activeAdminChatChannel.delete(String(adminId));
            await sendTelegramMessage(adminId, 'ðŸŸ¢ Saliste del chat directo. Ya puedes usar tus comandos normales.');
            continue;
          }
          if (cbData.startsWith('finalize_store_chat:')) {
            const sl = cbData.split(':')[1];
            activeAdminChatChannel.delete(String(adminId));
            const port = process.env.PORT || 3000;
            await fetch('http://127.0.0.1:' + port + '/api/chat/' + encodeURIComponent(sl) + '/close', {
              method: 'POST', headers: { 'Content-Type': 'application/json' }
            }).catch(() => {});
            await sendTelegramMessage(adminId, 'ðŸ—‘ï¸ *Chat finalizado y caché limpiado* para *' + sl + '* (sincronizado con la web).');
            continue;
          }
          if (cbData === 'mod_home') {
            await showModMainPanel(adminId);
            continue;
          }
          if (cbData.startsWith('mod_cat:')) {
            await showModCategoryPanel(adminId, cbData.split(':')[1]);
            continue;
          }
          if (cbData.startsWith('mod_tog_cat:')) {
            const pid = cbData.split(':')[1];
            const menu = loadRawMenu();
            const pr = (menu.productos || []).find(x => x.id === pid);
            if (pr) { pr.disponible = !pr.disponible; saveRawMenu(menu); }
            await showModCategoryPanel(adminId, pid);
            continue;
          }
          if (cbData.startsWith('mod_tog_var:')) {
            const [, pid, idxStr] = cbData.split(':');
            const idx = Number(idxStr);
            const menu = loadRawMenu();
            const pr = (menu.productos || []).find(x => x.id === pid);
            if (pr && pr.variantes && pr.variantes[idx]) {
              pr.variantes[idx].disponible = !pr.variantes[idx].disponible;
              saveRawMenu(menu);
            }
            await showModCategoryPanel(adminId, pid);
            continue;
          }
          if (cbData.startsWith('mod_price_var:')) {
            const [, pid, idxStr] = cbData.split(':');
            const idx = Number(idxStr);
            const menu = loadRawMenu();
            const pr = (menu.productos || []).find(x => x.id === pid);
            if (pr && pr.variantes && pr.variantes[idx]) {
              modPendingPriceEdit.set(String(adminId), { prodId: pid, varIdx: idx });
              await sendTelegramMessage(adminId, `ðŸ’² Escribe ahora el nuevo precio en pesos para *${pr.nombre} - ${pr.variantes[idx].nombre}* (ej: \`16000\`):`);
            }
            continue;
          }
          if (cbData === 'mod_roles') {
            const st = loadRolesState();
            const activeCount = getActiveCustomerOrders('').length;
            const summary = [
              'ðŸ‘¥ *ESTADO DE ROLES Y OPERACIÃ“N*',
              `• Chats con rol asignado: *${(st.rolPorChat || []).length}*`,
              `• Perfiles registrados: *${(st.perfilesAcceso || []).length}*`,
              `• Solicitudes pendientes: *${(st.solicitudesPendientes || []).length}*`,
              `• Cambios registrados: *${(st.historialCambios || []).length}*`,
              `• Admins recibiendo alertas: *${adminChatIds.size}*`
            ].join('\n');
            await sendTelegramKeyboard(adminId, summary, [[{ text: 'â¬…ï¸ Volver al menú /mod', callback_data: 'mod_home' }]]);
            continue;
          }
          if (cbData.startsWith('approve_pay:')) {
            const code = cbData.split(':')[1];
            const pending = pendingLlaveApprovals.get(code);
            if (!pending) { await sendTelegramMessage(adminId, `â„¹ï¸ La orden *${code}* ya fue procesada.`); continue; }
            pendingLlaveApprovals.delete(code);
            const tempSess = createFreshSession();
            tempSess.draft = pending.draft;
            const saved = saveConfirmedOrderToSystem(tempSess, pending.tgUser, pending.chatId);
            clientSessions.delete(pending.chatId);
            if (saved) {
              await sendTelegramMessage(adminId, `âœ… *Pago aprobado.* El pedido *${saved.orderId}* ya entró a cocina y a tu pantalla web.`);
              await sendTelegramMessage(pending.chatId, `âœ… *¡Transferencia confirmada en caja! Tu pedido ya pasó a cocina (5 min).* ðŸ‘¨â€ðŸ³ðŸ”¥\n\n• *Código:* ${saved.orderId}\n• *Pedido:* ${saved.itemsSummary}\n• *Dirección:* ${saved.neighborhood}\n• *Total pagado:* $${Number(pending.draft.totalAmount || 0).toLocaleString('es-CO')} COP (Llave)\n• 🔐 *PIN de entrega (4 dígitos):* `${saved.deliveryPin}` _(entrégalo al domiciliario al recibir)_\n\n¡Muchas gracias por tu paciencia! Te aviso por aquí apenas salga el domiciliario. 🛵`);
            }
          } else if (cbData.startsWith('reject_pay:')) {
            const code = cbData.split(':')[1];
            const pending = pendingLlaveApprovals.get(code);
            if (pending) {
              pendingLlaveApprovals.delete(code);
              await sendTelegramMessage(adminId, `âŒ Comprobante rechazado para *${code}*.`);
              await sendTelegramMessage(pending.chatId, 'âš ï¸ *No pudimos confirmar el ingreso de la transferencia en nuestra cuenta bancaria.* Por favor verifica el comprobante o envíanos una captura legible para pasar tu pedido a cocina.');
            }
          }
          continue;
        }
        const msg = upd.message;
        if (!msg) continue;
        const chatId = msg.chat?.id;

        if (Array.isArray(msg.photo) && msg.photo.length > 0) {
          const bestPhoto = msg.photo[msg.photo.length - 1];
          await sendTelegramMessage(chatId, 'ðŸ” ¡Recibido! Ya mismo estoy revisando tu comprobante y validando el ingreso con caja para pasarlo a cocina...');
          const receipt = await analyzePaymentReceiptPhoto(bestPhoto.file_id);
          const sess = clientSessions.get(chatId);
          const payCode = sess?.pendingPaymentCode || ('PAY-' + Math.floor(1000 + Math.random() * 9000));

          if (!pendingLlaveApprovals.has(payCode) && sess?.draft?.items) {
            pendingLlaveApprovals.set(payCode, { tempCode: payCode, chatId, tgUser: msg.from, draft: { ...sess.draft }, createdAt: getColombiaTimeStr() });
          }

          if (receipt && receipt.isReceipt) {
            const captionAdmin = `ðŸ’³ *VALIDAR INGRESO BANCARIO LLAVE (${payCode})*\nCliente: *${msg.from?.first_name || chatId}*\nPedido: *${sess?.draft?.items || 'Ver chat'}*\nTotal esperado: *$${Number(sess?.draft?.totalAmount || 0).toLocaleString('es-CO')} COP*\nValor leído en foto: *${receipt.amount || 'No visible'}*\nDestino: *${receipt.recipient || 'Llave'}*\nRef: *${receipt.reference || 'N/A'}*\n\nðŸ‘‡ *Revisa tu app del banco y toca un botón:*`;
            const buttons = [[
              { text: 'âœ… Confirmar ingreso y mandar a Cocina', callback_data: `approve_pay:${payCode}` },
              { text: 'âŒ No llegó / Rechazar', callback_data: `reject_pay:${payCode}` }
            ]];
            for (const aId of adminChatIds) {
              await sendTelegramPhotoWithButtons(aId, bestPhoto.file_id, captionAdmin, buttons);
            }
            const expected = Number(sess?.draft?.totalAmount || 0); const paidNum = Number(receipt.amountNumber || 0); const diffNote = (expected > 0 && paidNum > 0 && paidNum !== expected) ? `\nâš ï¸ *Nota:* El valor leído en el comprobante es *${receipt.amount}* y el total de tu orden es *$${expected.toLocaleString('es-CO')}*. Ya lo envié a caja para que lo revisen de inmediato.` : ''; await sendTelegramMessage(chatId, `â³ *Comprobante recibido ().* En un momentico confirmamos el ingreso en el banco y tu orden entra directo a cocina.¡No te preocupes que estamos agilizando!${diffNote}`);
          } else {
            await sendTelegramMessage(chatId, 'âš ï¸ No alcancé a ver un comprobante de transferencia claro en esa imagen. Por favor envíame una captura donde se vea el valor y el número de aprobación de tu *Llave / Bre-B*.');
          }
          continue;
        }

        if (!msg.text) continue;
        const text = String(msg.text).trim();
        const lower = text.toLowerCase();

        if (lower === '/salirmod' || lower === 'cerrar mod') {
          adminChatIds.delete(String(chatId));
          modAwaitingPin.delete(String(chatId));
          const st = loadRolesState();
          st.rolPorChat = (st.rolPorChat || []).filter(r => String(r.chatId) !== String(chatId));
          saveRolesState(st);
          await sendTelegramMessage(chatId, 'Sesion de administrador cerrada.');
          continue;
        }

        if (modAwaitingPin.has(String(chatId))) {
          modAwaitingPin.delete(String(chatId));
          if (text === MOD_ACCESS_PIN) {
            authorizeChatMod(chatId, msg.from);
            await sendTelegramMessage(chatId, '*Acceso concedido.* Este chat quedo autorizado como Administrador.');
            await showModMainPanel(chatId);
          } else {
            await sendTelegramMessage(chatId, '*PIN incorrecto.* Acceso denegado.');
          }
          continue;
        }

        if (lower === '/mod' || lower === 'mod' || lower === '/admin' || lower === 'admin alertas') {
          if (!isChatAuthorizedMod(chatId)) {
            modAwaitingPin.add(String(chatId));
            await sendTelegramMessage(chatId, '*Acceso restringido.* Por favor ingresa el *PIN de Administrador* para abrir el panel:');
            continue;
          }
          if (lower === '/mod' || lower === 'mod') {
            await showModMainPanel(chatId);
          } else {
            await sendTelegramMessage(chatId, `*Alertas de Administrador activas* para este chat (\`${chatId}\`).`);
          }
          continue;
        }

        if (modPendingPriceEdit.has(String(chatId))) {
          const editTarget = modPendingPriceEdit.get(String(chatId));
          modPendingPriceEdit.delete(String(chatId));
          const numPrice = Number(text.replace(/[^\d]/g, ''));
          if (numPrice > 0) {
            const menu = loadRawMenu();
            const pr = (menu.productos || []).find(x => x.id === editTarget.prodId);
            if (pr && pr.variantes && pr.variantes[editTarget.varIdx]) {
              pr.variantes[editTarget.varIdx].precio = numPrice;
              saveRawMenu(menu);
              await sendTelegramMessage(chatId, `âœ… Precio actualizado: *${pr.nombre} (${pr.variantes[editTarget.varIdx].nombre})* = *$${numPrice.toLocaleString('es-CO')} COP*`);
              await showModCategoryPanel(chatId, pr.id);
              continue;
            }
          }
          await sendTelegramMessage(chatId, 'âš ï¸ Precio inválido. Escribe un número en pesos, por ejemplo `15000`.');
          continue;
        }
if (lower === 'orejas') {
          telegramModeActive = true;
          clientSessions.set(chatId, createFreshSession());
          await sendTelegramMessage(chatId, 'MOD_SYSTEM_V2_ACTIVO');
          continue;
        }

        if (isChatAuthorizedMod(chatId)) {
          const adminReply = await handleAdminConversation(chatId, text, msg.from);
          if (adminReply) await sendTelegramMessage(chatId, adminReply);
          console.log(`[TG-ADMIN] Chat ${chatId} -> ${text}`);
          continue;
        }

        if (isChatAuthorizedMod(chatId)) {
          const adminReply = await handleAdminConversation(chatId, text, msg.from);
          if (adminReply) await sendTelegramMessage(chatId, adminReply);
          console.log(`[TG-ADMIN] Chat ${chatId} -> ${text}`);
          continue;
        }

        if (isChatAuthorizedMod(chatId)) {
          const adminReply = await handleAdminConversation(chatId, text, msg.from);
          if (adminReply) await sendTelegramMessage(chatId, adminReply);
          console.log(`[TG-ADMIN] Chat ${chatId} -> ${text}`);
          continue;
        }

        if (telegramModeActive) {
          globalThis.__yavoyAntiSpam = globalThis.__yavoyAntiSpam || new Map();
          const _normTxt = String(text || '').trim().toLowerCase();
          const _prevHit = globalThis.__yavoyAntiSpam.get(String(chatId));
          const _nowHit = Date.now();
          if (_prevHit && _prevHit.t === _normTxt && (_nowHit - _prevHit.ts) < 4500) {
            continue;
          }
          globalThis.__yavoyAntiSpam.set(String(chatId), { t: _normTxt, ts: _nowHit });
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


// ==================== API CONEXION ADMINISTRADOR <-> DOMIS, PEDIDOS Y AUDITORIA ====================
app.get('/api/orders', (req, res) => {
  try {
    const includeHistory = req.query.history === '1';
    const allOrders = [];
    for (const shift of Object.values(db.shifts || {})) {
      const store = (db.stores && db.stores[shift.storeId]) || {};
      const deliveries = Array.isArray(shift.deliveries) ? shift.deliveries : [];
      for (const d of deliveries) {
        const isCancelled = Boolean(d.cancelled || d.dispatchStatus === 'cancelled');
        if (isCancelled && !includeHistory) continue;

        let outcome = 'En curso';
        if (isCancelled) outcome = 'Cancelado';
        else if (['done', 'entregado', 'completado'].includes(String(d.dispatchStatus).toLowerCase())) outcome = 'Exitoso';

        allOrders.push({
          id: d.orderId || d.id,
          orderId: d.orderId || d.id,
          tienda: store.name || shift.storeId || 'Tienda Yavoy',
          barrio: d.neighborhood || 'Dosquebradas / Pereira',
          tarifa: isCancelled ? 0 : Number(d.deliveryFee || 5000),
          tarifaOriginal: Number(d.deliveryFee || 5000),
          pago: d.paymentDisplay || d.paymentMethod || 'Efectivo',
          dispatchStatus: isCancelled ? 'cancelled' : (d.dispatchStatus || 'pending'),
          outcome,
          cancelled: isCancelled,
          modifiedByHighRole: Boolean(d.modifiedByHighRole),
          auditNote: d.auditNote || '',
          auditLog: Array.isArray(d.auditLog) ? d.auditLog : [],
          courierName: (!d.courierName || d.courierName === 'Por asignar') ? null : d.courierName,
          courierId: d.courierId || null,
          deliveryPin: d.deliveryPin || '----',
          clientName: d.clientName || 'Cliente',
          itemsSummary: d.itemsSummary || ''
        });
      }
    }
    res.json(allOrders.reverse());
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

function __yvNormId(v) {
  return String(v || '').replace(/^#/, '').trim().toUpperCase();
}
function __yvFindDelivery(orderId, deliveryPin) {
  const target = __yvNormId(orderId);
  const targetPin = String(deliveryPin || '').replace(/\D/g, '');
  const pools = [];
  for (const shift of Object.values(db.shifts || {})) {
    if (shift && Array.isArray(shift.deliveries)) pools.push(shift.deliveries);
    if (shift && Array.isArray(shift.orders)) pools.push(shift.orders);
  }
  for (const val of Object.values(db || {})) {
    if (Array.isArray(val)) pools.push(val);
  }
  let pinFallback = null;
  for (const list of pools) {
    for (const d of list) {
      if (!d || typeof d !== 'object') continue;
      const keys = [d.orderId, d.id, d.code, d.orderCode, d.shortId, d.folio].map(__yvNormId).filter(Boolean);
      if (target && keys.some(function (k) { return k === target || k.endsWith('-' + target) || target.endsWith('-' + k); })) {
        return d;
      }
      const dpin = String(d.deliveryPin || d.pin || '').replace(/\D/g, '');
      if (!pinFallback && targetPin.length === 4 && dpin === targetPin && (d.orderId || d.id || d.code)) {
        pinFallback = d;
      }
    }
  }
  return pinFallback;
}
function __yvUnifiedChatKey(rawKey, rawPin) {
  const hit = __yvFindDelivery(rawKey, rawPin);
  if (hit) {
    const id = __yvNormId(hit.orderId || hit.id || hit.code);
    if (id) return id;
  }
  const cleanK = __yvNormId(rawKey);
  const cleanP = String(rawPin || '').replace(/\D/g, '');
  const base = resolveCanonicalOrderChatKey(cleanK || rawKey, cleanP || rawPin);
  return __yvNormId(base || cleanK);
}

app.post('/api/orders/assign', (req, res) => {
  try {
    const { orderId, courierName, courierId, status, actorRole, note, deliveryPin } = req.body || {};
    let updated = null;
    const nowStr = new Date().toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit' });

    const __yvHit = __yvFindDelivery(orderId, deliveryPin);
    for (const shift of [{ deliveries: __yvHit ? [__yvHit] : [] }, ...Object.values(db.shifts || {})]) {
      const found = (shift.deliveries || []).find(d => d === __yvHit || __yvNormId(d.orderId || d.id) === __yvNormId(orderId));
      if (found) {
        if (!Array.isArray(found.auditLog)) found.auditLog = [];
        const changes = [];
        if (courierName !== undefined && courierName !== found.courierName) {
          found.courierName = courierName;
          changes.push('Asignado a ' + courierName);
        }
        if (courierId !== undefined) found.courierId = courierId;
        if (found.cancelled || found.pinVerifiedAtMs) {
          return res.status(409).json({ ok: false, error: 'Este pedido ya está cerrado.' });
        }
        if (String(status || '').toLowerCase() === 'entregado' && found.deliveryPin) {
          if (Number(found.pinAttempts || 0) >= 5) {
            return res.status(429).json({ ok: false, error: 'Demasiados intentos de PIN. Contacta a Gerencia.' });
          }
          if (String(deliveryPin || '').replace(/\D/g, '') !== String(found.deliveryPin).trim()) {
            found.pinAttempts = Number(found.pinAttempts || 0) + 1;
            saveDb(db);
            return res.status(400).json({ ok: false, error: 'PIN incorrecto. Pídele el código de 4 dígitos al cliente.' });
          }
          found.pinAttempts = 0;
          const cc = String(courierId || found.courierId || '').replace(/\D/g, '');
          const cObj = (db.couriers || []).find(c => String(c.cedula) === cc || String(c.name || '').toLowerCase() === String(found.courierName || '').toLowerCase());
          found.pinVerifiedAtMs = Date.now();
          if (cObj && String(found.dispatchStatus || '').toLowerCase() !== 'entregado') {
            cObj.deliveredToday = Number(cObj.deliveredToday || 0) + 1;
            cObj.earnedToday = Number(cObj.earnedToday || 0) + Number(found.deliveryFee || 0);
          }
        }
        if (status && status !== found.dispatchStatus) {
          found.dispatchStatus = status;
          if (String(status).toLowerCase().includes('ruta') && !found.pickedUpAtMs) found.pickedUpAtMs = Date.now();
          changes.push('Estado -> ' + status);
        }

        const roleLabel = actorRole || 'Administrador / Gerencia';
        const reasonText = (note && String(note).trim()) ? String(note).trim() : changes.join(' · ');
        if (reasonText) {
          found.modifiedByHighRole = true;
          found.auditNote = '[' + nowStr + '] ' + roleLabel + ': ' + reasonText;
          found.auditLog.push({ time: nowStr, role: roleLabel, detail: reasonText });
        }

        updated = found;
        break;
      }
    }
    if (updated) {
      saveDb(db);
      return res.json({ ok: true, order: updated });
    }
    return res.status(404).json({ ok: false, error: 'Pedido no encontrado' });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

app.delete('/api/orders/:orderId', (req, res) => {
  try {
    const targetId = String(req.params.orderId);
    const reason = (req.body && req.body.reason) ? String(req.body.reason).trim() : 'Cancelado y retirado de operación por Gerencia';
    const actorRole = (req.body && req.body.actorRole) ? String(req.body.actorRole).trim() : 'Administrador';
    const nowStr = new Date().toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit' });
    let cancelledOrder = null;

    for (const shift of Object.values(db.shifts || {})) {
      if (Array.isArray(shift.deliveries)) {
        const found = shift.deliveries.find(d => String(d.orderId || d.id) === targetId);
        if (found) {
          found.cancelled = true;
          found.dispatchStatus = 'cancelled';
          found.courierName = 'Cancelado';
          found.modifiedByHighRole = true;
          found.auditNote = '[' + nowStr + '] CANCELADO por ' + actorRole + ': ' + reason;
          if (!Array.isArray(found.auditLog)) found.auditLog = [];
          found.auditLog.push({ time: nowStr, role: actorRole, detail: 'CANCELADO: ' + reason });
          cancelledOrder = found;
          break;
        }
      }
    }
    if (cancelledOrder) {
      saveDb(db);
      return res.json({ ok: true, order: cancelledOrder });
    }
    return res.status(404).json({ ok: false, error: 'Pedido no encontrado' });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

app.get('/api/domis', (req, res) => {
  try {
    if (!Array.isArray(db.couriers)) db.couriers = [];
    const list = db.couriers.map((d, idx) => ({
      id: d.id || ('DOM-' + idx),
      cedula: d.cedula || '',
      nombre: d.name || ('Domiciliario ' + (idx + 1)),
      telefono: d.phone || '',
      vehiculo: d.vehicle || 'Moto',
      placa: d.plate || '',
      online: d.online !== false,
      zona: (d.online !== false ? 'En línea' : 'Desconectado') + (d.vehicle ? ' · ' + d.vehicle : '') + (d.plate ? ' (' + d.plate + ')' : ''),
      estado: d.online !== false ? 'Libre' : 'Ocupado',
      clase: d.online !== false ? 'badge-green' : 'badge-amber',
      entregas: Number(d.deliveredToday || 0),
      efectivo: Number(d.earnedToday || 0)
    }));
    res.json(list);
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

app.post('/api/admin/domis', (req, res) => {
  try {
    if (!Array.isArray(db.couriers)) db.couriers = [];
    const { name, cedula, phone, vehicle, plate } = req.body || {};
    const cleanCc = String(cedula || '').replace(/\D/g, '');
    if (!name || !cleanCc) return res.status(400).json({ ok: false, error: 'Nombre y cédula son obligatorios' });
    if (db.couriers.some(d => d.cedula === cleanCc)) return res.status(409).json({ ok: false, error: 'Ya existe un domiciliario con esa cédula' });

    const nuevo = {
      id: createId('DOM'),
      name: String(name).trim(),
      cedula: cleanCc,
      phone: normalizePhone(phone || ''),
      vehicle: vehicle || 'Moto',
      plate: String(plate || '').trim().toUpperCase(),
      online: true,
      deliveredToday: 0,
      earnedToday: 0
    };
    db.couriers.push(nuevo);
    saveDb(db);
    res.json({ ok: true, courier: nuevo });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

app.patch('/api/admin/domis/:id/toggle', (req, res) => {
  try {
    if (!Array.isArray(db.couriers)) db.couriers = [];
    const domi = db.couriers.find(d => String(d.id) === String(req.params.id) || String(d.cedula) === String(req.params.id));
    if (!domi) return res.status(404).json({ ok: false, error: 'Domiciliario no encontrado' });
    domi.online = !domi.online;
    saveDb(db);
    res.json({ ok: true, courier: domi });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

app.delete('/api/admin/domis/:id', (req, res) => {
  try {
    if (!Array.isArray(db.couriers)) db.couriers = [];
    const target = String(req.params.id);
    const before = db.couriers.length;
    db.couriers = db.couriers.filter(d => String(d.id) !== target && String(d.cedula) !== target);
    if (db.couriers.length < before) {
      saveDb(db);
      return res.json({ ok: true });
    }
    res.status(404).json({ ok: false, error: 'Domiciliario no encontrado' });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});
// ==================== API CHAT EN TIEMPO REAL (GERENCIA <-> TIENDAS Y DOMICILIARIOS) ====================

function normChatSlug(raw) {
  return decodeURIComponent(String(raw || ""))
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

app.get('/api/chat/channels-legacy', (req, res) => {
  try {
    const channels = [];
    const seen = new Set();

    for (const st of Object.values(db.stores || {})) {
      const id = String(st.storeId || st.id || st.name);
      if (!id || seen.has(id)) continue;
      seen.add(id);
      channels.push({
        id,
        nombre: st.name || id,
        tipo: 'Tienda',
        zona: 'ðŸª Tienda Aliada · Canal Directo',
        telefono: st.phone || ''
      });
    }

    const storesPath = path.join(__dirname, 'stores.json');
    if (fs.existsSync(storesPath)) {
      const fileStores = JSON.parse(fs.readFileSync(storesPath, 'utf8'));
      for (const st of (Array.isArray(fileStores) ? fileStores : [])) {
        const id = String(st.id || st.name);
        if (!id || seen.has(id)) continue;
        seen.add(id);
        channels.push({
          id,
          nombre: st.name || id,
          tipo: 'Tienda',
          zona: 'ðŸª Tienda Aliada · Canal Directo',
          telefono: st.phone || ''
        });
      }
    }

    for (const d of (Array.isArray(db.couriers) ? db.couriers : [])) {
      const id = 'domi-' + String(d.cedula || d.id);
      if (seen.has(id)) continue;
      seen.add(id);
      channels.push({
        id,
        nombre: `${d.name} (Domi)`,
        tipo: 'Domiciliario',
        zona: `🛵 Domiciliario · CC ${d.cedula || ''} (${d.online !== false ? 'En línea' : 'Pausado'})`,
        telefono: d.phone || ''
      });
    }

    res.json(channels);
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});


app.get("/api/chat/all-channels", (req, res) => {
  try {
    if (!db || typeof db !== "object") global.db = {};
    if (!db.chats || typeof db.chats !== "object") db.chats = {};
    const l = [], s = new Set();
    const toArr = (v) => Array.isArray(v) ? v : (v && typeof v === "object" ? Object.values(v) : []);
    const add = (id, n, cat, m) => {
      id = normChatSlug(id) || String(id || "").trim().toLowerCase();
      if (!id || s.has(id)) return;
      s.add(id);
      const ms = Array.isArray(db.chats[id]) ? db.chats[id] : [];
      const lt = ms[ms.length - 1];
      l.push({ id, nombre: n || id, categoria: cat, meta: m || "", lastText: lt ? String(lt.text || "").slice(0, 60) : "" });
    };

    // Tiendas (ingles y espanol + stores.json)
    for (const st of [...toArr(db.stores), ...toArr(db.tiendas)]) {
      const slug = String(st.nombre || st.name || st.storeId || st.id || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
      add(slug, st.nombre || st.name || slug, "tienda", "Comercio Aliado");
    }
    const sp = path.join(__dirname, "stores.json");
    if (fs.existsSync(sp)) {
      try {
        const rawStores = JSON.parse(fs.readFileSync(sp, "utf8"));
        for (const st of toArr(rawStores.stores || rawStores.tiendas || rawStores)) {
          const slug = String(st.nombre || st.name || st.storeId || st.id || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
          add(slug, st.nombre || st.name || slug, "tienda", "Comercio Aliado");
        }
      } catch (err) { console.error('Error en bloque interno:', err?.message || err); }
    }

    // Domiciliarios (ingles y espanol)
    for (const d of [...toArr(db.couriers), ...toArr(db.domiciliarios), ...toArr(db.repartidores)]) {
      const cc = String(d.cedula || d.cc || d.id || "").trim();
      const nom = d.nombre || d.name || "Domiciliario";
      if (cc) add("domi-" + cc, nom + " (CC " + cc + ")", "domiciliario", "Domiciliario");
    }

    // Todos los hilos guardados en db.chats (sin duplicar tiendas registradas)
    for (const k of Object.keys(db.chats)) {
      const normK = normChatSlug(k);
      if (!normK || s.has(normK)) continue;
      const w = normK.toLowerCase();
      if (w.startsWith("domi-")) add(normK, "Domi ? " + normK.slice(5), "domiciliario", "Domiciliario");
      else if (/^(usuario|cliente)-/.test(w)) add(normK, "Usuario ? " + normK.replace(/^(usuario|cliente)-/i, ""), "usuario", "Cliente / Usuario");
      else if (/^(domicilio|orden|pedido)-/.test(w)) add(normK, "Domicilio ? " + normK, "domicilio", "Seguimiento Domicilio");
      else add(normK, k, "tienda", "Comercio Aliado");
    }

    res.json(l);
  } catch (err) {
    res.json([]);
  }
});

app.get('/api/chat/:channelId', (req, res) => {
  if (!db.chats || typeof db.chats !== 'object') db.chats = {};
  const raw = decodeURIComponent(String(req.params.channelId || '')).trim();
  const slug = normChatSlug(raw) || raw.toLowerCase();

  // Fusionar mensajes si existian claves duplicadas (ej: TestDosquebradas y testdosquebradas)
  let merged = [];
  for (const k of Object.keys(db.chats)) {
    if (normChatSlug(k) === slug && Array.isArray(db.chats[k])) {
      merged = merged.concat(db.chats[k]);
      if (k !== slug) delete db.chats[k];
    }
  }
  if (merged.length > 0) {
    // Ordenar por id/timestamp y quitar duplicados exactos
    const seen = new Set();
    db.chats[slug] = merged.filter(m => {
      const sig = String(m.id || '') + '|' + String(m.text || '') + '|' + String(m.time || '');
      if (seen.has(sig)) return false;
      seen.add(sig);
      return true;
    }).sort((a, b) => (Number(a.id) || 0) - (Number(b.id) || 0));
  }
  res.json(Array.isArray(db.chats[slug]) ? db.chats[slug] : []);
});


app.post("/api/chat/:channelId/close", (req, res) => {
  try {
    if (!db.chats || typeof db.chats !== "object") db.chats = {};
    const raw = decodeURIComponent(String(req.params.channelId || "")).trim();
    const slug = raw.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
    const hora = new Date().toLocaleTimeString("es-CO", { timeZone: "America/Bogota", hour: "2-digit", minute: "2-digit", hour12: true });
    const closedMsg = [{
      sender: "system",
      senderName: "Sistema",
      role: "system",
      closed: true,
      text: "Chat finalizado por Gerencia",
      time: hora
    }];
    for (const k of Object.keys(db.chats)) {
      const kSlug = k.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
      if (k.toLowerCase() === raw.toLowerCase() || kSlug === slug) {
        db.chats[k] = closedMsg;
      }
    }
    db.chats[raw] = closedMsg;
    if (slug) db.chats[slug] = closedMsg;
    if (typeof saveDb === "function") saveDb(db);
    res.json({ ok: true, messages: closedMsg });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

app.post("/api/chat/:channelId", (req, res) => {
  try {
    if (!db.chats || typeof db.chats !== 'object') db.chats = {};
    const rawCh = decodeURIComponent(String(req.params.channelId || '')).trim();
    const ch = normChatSlug(rawCh) || rawCh.toLowerCase();
    const { sender, senderName, text } = req.body || {};
    if (!text || !String(text).trim()) {
      return res.status(400).json({ ok: false, error: 'Mensaje vacío' });
    }
    if (!Array.isArray(db.chats[ch])) db.chats[ch] = [];

    const nowTime = new Date().toLocaleTimeString('es-CO', {
      timeZone: 'America/Bogota',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true
    });

    const msg = {
      id: Date.now(),
      sender: sender || 'owner',
      senderName: senderName || (sender === 'owner' ? 'Gerencia ¡Ya voy!' : 'Aliado'),
      text: String(text).trim(),
      time: nowTime
    };

    db.chats[ch].push(msg);
    saveDb(db);
    res.json({ ok: true, message: msg, messages: db.chats[ch] });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});
app.listen(PORT, '0.0.0.0', () => {
  saveDb(db);
  initMongoSync();
  startTelegramPolling();
  console.log(`Orejeas volando 🐇 en http://0.0.0.0:${PORT}`);
});




// --- LIMPIEZA REAL DE ORDENES EN SERVIDOR ---
app.post("/api/orders/clear-test", (req, res) => {
  try {
    if (Array.isArray(globalThis.orders)) globalThis.orders.length = 0;
    if (Array.isArray(globalThis.pedidos)) globalThis.pedidos.length = 0;
    if (Array.isArray(globalThis.deliveries)) globalThis.deliveries.length = 0;
    return res.json({ ok: true, cleared: true });
  } catch (err) {
    return res.status(500).json({ ok: false, error: String(err) });
  }
});

app.delete("/api/orders/:id", (req, res) => {
  const id = String(req.params.id || "");
  for (const arr of [globalThis.orders, globalThis.pedidos, globalThis.deliveries]) {
    if (Array.isArray(arr)) {
      const idx = arr.findIndex((o) => String(o?.id ?? o?.orderId ?? o?.codigo ?? "") === id);
      if (idx !== -1) arr.splice(idx, 1);
    }
  }
  return res.json({ ok: true, deletedId: id });
});
// --- FIN LIMPIEZA REAL DE ORDENES ---


// --- CHAT SOPORTE SINCRONIZADO TIENDA <-> GERENCIA ---
globalThis.supportChatMessages = globalThis.supportChatMessages || [];

app.get("/api/support-chat", (req, res) => {
  const store = String(req.query.store || "").trim();
  const list = store
    ? globalThis.supportChatMessages.filter((m) => m.store.toLowerCase() === store.toLowerCase())
    : globalThis.supportChatMessages;
  return res.json({ ok: true, messages: list });
});

app.post("/api/support-chat", (req, res) => {
  const { store, sender, role, text } = req.body || {};
  const cleanText = String(text || "").trim();
    if (cleanText && !['gerencia', 'admin', 'administrador', 'system'].includes(String(sender || '').toLowerCase())) {
      const lbl = senderName || sender || ch;
      for (const aId of adminChatIds) {
        sendTelegramKeyboard(aId, 'ðŸ’¬ *NUEVO MENSAJE DE TIENDA*\nðŸª *' + lbl + ':* ' + cleanText, [[{ text: 'ðŸ’¬ Abrir Chat y Responder', callback_data: 'open_chat:' + ch }]]).catch(() => {});
      }
    }
  const cleanStore = String(store || "Tienda General").trim();
  if (!cleanText) return res.status(400).json({ ok: false, error: "Mensaje vacío" });

  const msg = {
    id: Date.now() + "-" + Math.random().toString(36).slice(2, 6),
    store: cleanStore,
    sender: String(sender || cleanStore).trim(),
    role: String(role || "tienda").trim(),
    text: cleanText,
    time: new Date().toLocaleTimeString("es-CO", { hour: "2-digit", minute: "2-digit" })
  };
  globalThis.supportChatMessages.push(msg);
  if (globalThis.supportChatMessages.length > 300) globalThis.supportChatMessages.shift();
  return res.json({ ok: true, message: msg });
});
// --- FIN CHAT SOPORTE ---


// --- BLINDAJE 500 EN /api/chat/channels Y /api/chat/:channelId ---
app.get("/api/chat/channels", (req, res) => {
  try {
    const safeDb = (typeof db === "object" && db) ? db : {};
    const storesObj = (typeof safeDb.stores === "object" && safeDb.stores) ? safeDb.stores : {};
    const couriersArr = Array.isArray(safeDb.couriers) ? safeDb.couriers : [];
    const chatsObj = (typeof safeDb.chats === "object" && safeDb.chats) ? safeDb.chats : {};

    const list = [];
    const seen = new Set();

    for (const [id, st] of Object.entries(storesObj)) {
      const rawName = (st && (st.name || st.storeName)) || String(id || "");
      const slugName = rawName.trim().toLowerCase().replace(/\s+/g, "-");
      const chId = (chatsObj[slugName] && chatsObj[slugName].length > 0) ? slugName : String(id || slugName || "tienda-ferre");
      if (seen.has(chId)) continue;
      seen.add(chId);
      const msgs = Array.isArray(chatsObj[chId]) ? chatsObj[chId] : [];
      const last = msgs[msgs.length - 1];
      list.push({
        id: chId,
        name: (st && (st.name || st.storeName)) || chId,
        nombre: (st && (st.name || st.storeName)) || chId,
        zona: "Comercio Aliado · Soporte Directo",
        role: "tienda",
        lastMessage: last ? String(last.text || "") : "Canal activo",
        lastTime: last ? String(last.time || "") : ""
      });
    }

    for (const c of couriersArr) {
      const chId = "domi-" + String(c?.cedula || c?.id || Math.random().toString(36).slice(2, 6));
      if (seen.has(chId)) continue;
      seen.add(chId);
      const msgs = Array.isArray(chatsObj[chId]) ? chatsObj[chId] : [];
      const last = msgs[msgs.length - 1];
      list.push({
        id: chId,
        name: (c && c.name) || "Domiciliario",
        role: "domiciliario",
        nombre: (c && (c.nombre || c.name)) || chId,
        zona: "Domiciliario · En Turno",
        lastMessage: last ? String(last.text || "") : "En turno",
        lastTime: last ? String(last.time || "") : ""
      });
    }

    if (list.length === 0) {
      list.push({
        id: "tienda-ferre",
        name: "Tienda Ferre",
        role: "tienda",
        lastMessage: "Canal activo con Tienda Ferre.",
        lastTime: ""
      });
    }

    return res.json({ ok: true, channels: list });
  } catch (err) {
    return res.json({
      ok: true,
      channels: [{ id: "tienda-ferre", name: "Tienda Ferre", role: "tienda", lastMessage: "Canal activo", lastTime: "" }]
    });
  }
});

app.get("/api/chat/:channelId", (req, res) => {
  try {
    if (typeof db !== "object" || !db) return res.json([]);
    if (!db.chats || typeof db.chats !== "object") db.chats = {};
    const ch = String(req.params.channelId || "tienda-ferre");
    const arr = Array.isArray(db.chats[ch]) ? db.chats[ch] : [];
    return res.json(arr);
  } catch (_) {
    return res.json([]);
  }
});

app.post("/api/chat/:channelId", (req, res) => {
  try {
    if (typeof db !== "object" || !db) return res.status(500).json({ ok: false, error: "DB no inicializada" });
    if (!db.chats || typeof db.chats !== "object") db.chats = {};
    const ch = String(req.params.channelId || "tienda-ferre");
    const { sender, senderName, text } = req.body || {};
    const cleanText = String(text || "").trim();
    if (!cleanText) return res.status(400).json({ ok: false, error: "Mensaje vacío" });
    if (!Array.isArray(db.chats[ch])) db.chats[ch] = [];

    const msg = {
      id: Date.now() + "-" + Math.random().toString(36).slice(2, 6),
      sender: String(sender || "gerencia"),
      senderName: String(senderName || "Gerencia"),
      text: cleanText,
      time: new Date().toLocaleTimeString("es-CO", { timeZone: "America/Bogota", hour: "2-digit", minute: "2-digit" })
    };
    db.chats[ch].push(msg);
    if (typeof saveDb === "function") {
      try { saveDb(db); } catch (err) { console.error('Error en bloque interno:', err?.message || err); }
    }
    return res.json({ ok: true, message: msg, messages: db.chats[ch] });
  } catch (err) {
    return res.status(500).json({ ok: false, error: String(err?.message || err) });
  }
});
// --- FIN BLINDAJE CHAT ---








app.post('/api/tariff/quote', async (req, res) => {
  try {
    const store = (db.stores && db.stores[req.body?.storeId]) || {};
    const quote = await calculateFairDeliveryQuote({
      store,
      neighborhood: req.body?.neighborhood || '',
      destLat: req.body?.destLat,
      destLng: req.body?.destLng,
      distanceKm: req.body?.distanceKm,
      tip: req.body?.tip || 0
    });
    res.json({ ok: true, quote });
  } catch (e) {
    res.status(500).json({ ok: false, error: e.message });
  }
});

setInterval(() => {
  readjustActiveOrders(db, saveDb, async (d, reason) => {
    if (d.telegramChatId && typeof sendTelegramMessage === 'function') {
      await sendTelegramMessage(
        d.telegramChatId,
        '🌧️🌙 Actualización justa de tarifa en tu pedido *' + d.orderId + '*: ' + reason + '. Nuevo valor de domicilio: *$' + Number(d.deliveryFee || 0).toLocaleString('es-CO') + ' COP*.'
      );
    }
  }).catch(() => {});
}, 180000);



app.get('/api/admin/commission', (req, res) => {
  db.commissionConfig = db.commissionConfig || { enabled: true, feePerDelivery: 1000 };
  res.json({ ok: true, config: db.commissionConfig });
});

app.post('/api/admin/commission', (req, res) => {
  db.commissionConfig = {
    enabled: req.body?.enabled !== false,
    feePerDelivery: Math.max(0, Number(req.body?.feePerDelivery ?? 1000))
  };
  saveDb(db);
  res.json({ ok: true, config: db.commissionConfig });
});


app.get('/api/admin/liquidacion.pdf', (req, res) => {
  const cfg = db.commissionConfig || { enabled: true, feePerDelivery: 1000 };
  const company = db.companyInfo || {};
  const operatorName = process.env.YAVOY_OPERATOR_NAME || company.operatorName || '¡Ya voy!';
  const nit = process.env.YAVOY_NIT || company.nit || '000000000-0';
  const cityLabel = process.env.YAVOY_CITY || company.city || 'Dosquebradas - Pereira';
  const nowStr = new Date().toLocaleString('es-CO', { timeZone: 'America/Bogota' });

  const orders = [];
  for (const shift of Object.values(db.shifts || {})) {
    const store = (db.stores && db.stores[shift.storeId]) || {};
    for (const d of (shift.deliveries || [])) {
      if (d.cancelled || String(d.dispatchStatus || '').toLowerCase() === 'cancelled') continue;
      orders.push({ ...d, storeName: store.name || shift.storeId || 'Tienda Yavoy' });
    }
  }

  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', 'attachment; filename="liquidacion-yavoy.pdf"');

  const doc = new PDFDocument({ size: 'LETTER', margin: 36 });
  doc.pipe(res);

  const pageW = doc.page.width;
  const contentW = pageW - 72;

  doc.rect(0, 0, pageW, 96).fill('#0f172a');
  doc.rect(0, 96, pageW, 5).fill('#00A859');

  const mascotPath = path.join(__dirname, 'public', 'mascot.png');
  if (fs.existsSync(mascotPath)) {
    try {
      doc.image(mascotPath, 34, 12, { height: 74 });
    } catch (err) { console.error('Error en bloque interno:', err?.message || err); }
  }

  doc.fillColor('#ffffff').font('Helvetica-Bold').fontSize(15)
    .text('¡Ya voy! — Soluciones Logísticas y Domicilios', 118, 22, { width: pageW - 154 });
  doc.fillColor('#cbd5e1').font('Helvetica').fontSize(9.5)
    .text('Operado por: ' + operatorName + ' | NIT: ' + nit + ' | ' + cityLabel, 118, 46, { width: pageW - 154 });
  doc.fillColor('#86efac').font('Helvetica-Bold').fontSize(8.8)
    .text('REPORTE DE LIQUIDACIÓN  ·  Emitido: ' + nowStr + ' (Hora Colombia)', 118, 69, { width: pageW - 154 });

  let y = 114;
  doc.roundedRect(36, y, contentW, 28, 6).fill('#f0fdf4').stroke('#bbf7d0');
  doc.fillColor('#166534').font('Helvetica-Bold').fontSize(9).text(
    cfg.enabled
      ? 'Regla activa: ' + formatCOP(cfg.feePerDelivery) + ' fijos por domicilio (% equiv. sobre tarifa; propinas 100% al domiciliario)'
      : 'Regla activa: Comisión desactivada ($0 por domicilio)',
    46, y + 9, { width: contentW - 20 }
  );

  y += 40;
  const cols = [
    { label: 'ID', x: 36, w: 68 },
    { label: 'TIENDA', x: 104, w: 86 },
    { label: 'BARRIO / DESTINO', x: 190, w: 104 },
    { label: 'DOMICILIARIO', x: 294, w: 78 },
    { label: 'TARIFA', x: 372, w: 54 },
    { label: 'COMISIÓN', x: 426, w: 72 },
    { label: 'NETO / PROP.', x: 498, w: 78 }
  ];

  const drawHeader = (posY) => {
    doc.rect(36, posY, contentW, 22).fill('#0f172a');
    doc.fillColor('#ffffff').font('Helvetica-Bold').fontSize(7.5);
    cols.forEach((c) => doc.text(c.label, c.x + 4, posY + 7, { width: c.w - 6, lineBreak: false }));
  };

  drawHeader(y);
  y += 22;

  let sumGross = 0;
  let sumComm = 0;
  let sumTips = 0;

  if (!orders.length) {
    doc.rect(36, y, contentW, 28).fill('#f8fafc');
    doc.fillColor('#475569').font('Helvetica').fontSize(9.5)
      .text('No hay domicilios registrados para liquidar en este corte.', 46, y + 9);
    y += 34;
  } else {
    orders.forEach((d, idx) => {
      if (y > 650) { doc.addPage(); y = 40; drawHeader(y); y += 22; }
      const calc = computePlatformFee(d.deliveryFee, cfg.feePerDelivery, cfg.enabled);
      const tip = Math.max(0, Number(d.tip || 0));
      sumGross += calc.grossFee;
      sumComm += calc.platformFee;
      sumTips += tip;
      doc.rect(36, y, contentW, 22).fill(idx % 2 === 0 ? '#ffffff' : '#f8fafc');
      doc.strokeColor('#e2e8f0').moveTo(36, y + 22).lineTo(36 + contentW, y + 22).stroke();
      doc.fillColor('#0f172a').font('Helvetica').fontSize(7.5);
      doc.text(String(d.orderId || '-'), cols[0].x + 4, y + 7, { width: cols[0].w - 6, lineBreak: false });
      doc.text(String(d.storeName || '-'), cols[1].x + 4, y + 7, { width: cols[1].w - 6, lineBreak: false });
      doc.text(String(d.neighborhood || '-'), cols[2].x + 4, y + 7, { width: cols[2].w - 6, lineBreak: false });
      doc.text(String(d.courierName || 'Por asignar'), cols[3].x + 4, y + 7, { width: cols[3].w - 6, lineBreak: false });
      doc.text(formatCOP(calc.grossFee), cols[4].x + 4, y + 7, { width: cols[4].w - 6, lineBreak: false });
      doc.text(formatCOP(calc.platformFee) + ' (' + calc.platformPct + '%)', cols[5].x + 4, y + 7, { width: cols[5].w - 6, lineBreak: false });
      doc.text(formatCOP(calc.courierNetFee) + ' / ' + formatCOP(tip), cols[6].x + 4, y + 7, { width: cols[6].w - 6, lineBreak: false });
      y += 22;
    });
  }

  if (y > 650) { doc.addPage(); y = 44; } else { y += 16; }
  const avgPct = sumGross > 0 ? ((sumComm / sumGross) * 100).toFixed(2) : '0.00';
  const cards = [
    { t: 'DOMICILIOS', v: String(orders.length), bg: '#f8fafc' },
    { t: 'TOTAL TARIFAS', v: formatCOP(sumGross), bg: '#f8fafc' },
    { t: 'COMISIÓN (' + avgPct + '%)', v: formatCOP(sumComm), bg: '#f0fdf4' },
    { t: 'NETO DOMI + PROPINAS', v: formatCOP((sumGross - sumComm) + sumTips), bg: '#eff6ff' }
  ];
  const cardW = (contentW - 24) / 4;
  cards.forEach((c, i) => {
    const cx = 36 + i * (cardW + 8);
    doc.roundedRect(cx, y, cardW, 48, 6).fill(c.bg).stroke('#cbd5e1');
    doc.fillColor('#475569').font('Helvetica-Bold').fontSize(7.2).text(c.t, cx + 8, y + 10, { width: cardW - 16 });
    doc.fillColor('#0f172a').font('Helvetica-Bold').fontSize(10.5).text(c.v, cx + 8, y + 25, { width: cardW - 16 });
  });

  doc.fillColor('#64748b').font('Helvetica').fontSize(8).text(
    '¡Ya voy! — Soluciones Logísticas y Domicilios · ' + operatorName + ' · NIT: ' + nit + ' · ' + cityLabel,
    36, doc.page.height - 34, { width: contentW, align: 'center' }
  );

  doc.end();
});


app.post('/api/domi/rain-report', (req, res) => {
  const lat = Number(req.body?.lat);
  const lng = Number(req.body?.lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
    return res.status(400).json({ ok: false, error: 'Activa el GPS para reportar lluvia en tu zona.' });
  }
  const result = reportLocalRain({ courierId: req.body?.cedula || req.ip, lat, lng });
  res.json({ ok: true, ...result });
});


const INCIDENT_MESSAGES = {
  pinchazo: (id) => 'Hola, te informamos desde ¡Ya voy! que tu domiciliario tuvo un pinchazo o falla mecánica con el pedido ' + id + '. Ya estamos gestionando la solución para entregarte lo antes posible.',
  trancon: (id) => 'Hola, hay congestión vehicular o vía cerrada en la ruta de tu pedido ' + id + '. Tu domiciliario sigue en camino y llegará en unos minutos adicionales.',
  lluvia: (id) => 'Hola, está cayendo lluvia fuerte en el sector de tu pedido ' + id + '. Por seguridad vial, tu domiciliario avanza con precaución.',
  tienda: (id) => 'Hola, tu pedido ' + id + ' sigue en preparación o empaque en la tienda. Apenas sea entregado al domiciliario sale directo hacia tu dirección.',
  emergencia: (id) => 'Hola, tu domiciliario reportó un incidente vial con el pedido ' + id + '. Gerencia ya está revisando tu caso para reasignarlo de inmediato.'
};

app.post('/api/orders/incident', async (req, res) => {
  const orderId = String(req.body?.orderId || '').trim();
  const reason = String(req.body?.reason || '').trim().toLowerCase();
  const buildMsg = INCIDENT_MESSAGES[reason];
  if (!orderId || !buildMsg) {
    return res.status(400).json({ ok: false, error: 'Selecciona un motivo válido.' });
  }

  let target = __yvFindDelivery(orderId, req.body?.pin);
  if (!target) {
    return res.status(404).json({ ok: false, error: 'Pedido no encontrado.' });
  }

  const clientMessage = buildMsg(target.orderId);
  const nowStr = new Date().toLocaleTimeString('es-CO', { timeZone: 'America/Bogota', hour: '2-digit', minute: '2-digit' });
  target.incidentReason = reason;
  target.incidentAt = nowStr;
  if (['pinchazo', 'tienda', 'lluvia', 'emergencia'].includes(reason)) {
    target.slaExcused = true;
  }
  if (!Array.isArray(target.auditLog)) target.auditLog = [];
  target.auditLog.push({ time: nowStr, role: 'Domiciliario (novedad)', detail: reason + ' -> aviso enviado al cliente' });
  saveDb(db);

  let telegramSent = false;
  if (target.telegramChatId && typeof sendTelegramMessage === 'function') {
    await sendTelegramMessage(target.telegramChatId, clientMessage);
    telegramSent = true;
  }

  return res.json({ ok: true, clientMessage, telegramSent, slaExcused: Boolean(target.slaExcused) });
});



function readPersistentMenuList() {
  if (typeof db === 'object' && db && Array.isArray(db.menuItems) && db.menuItems.length > 0) {
    return db.menuItems;
  }
  const file = path.join(__dirname, 'menu_rapido.json');
  const raw = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : [];
  const list = Array.isArray(raw) ? raw : (raw.items || raw.menu || raw.productos || []);
  if (typeof db === 'object' && db && list.length > 0) {
    db.menuItems = list;
  }
  return list;
}

function writePersistentMenuList(list) {
  const clean = Array.isArray(list) ? list : [];
  if (typeof db === 'object' && db) {
    db.menuItems = clean;
    if (typeof saveDb === 'function') saveDb(db);
  }
  try {
    const file = path.join(__dirname, 'menu_rapido.json');
    fs.writeFileSync(file, JSON.stringify(clean, null, 2), 'utf8');
  } catch (err) { console.error('Error en bloque interno:', err?.message || err); }
}

app.get('/api/menu', (req, res) => {
  try {
    const list = readPersistentMenuList();
    const items = list.map((it, idx) => {
      const soldOut =
        it.agotado === true ||
        it.available === false ||
        it.disponible === false ||
        (it.stock !== undefined && Number(it.stock) <= 0);
      return {
        id: it.id || ('item-' + (idx + 1)),
        cat: String(it.cat || it.categoria || 'todos').toLowerCase(),
        storeId: it.storeId || 'tienda-ferre',
        store: it.store || it.tienda || 'Tienda Ferre',
        name: it.name || it.nombre || 'Producto',
        desc: it.desc || it.descripcion || '',
        price: Math.max(0, Number(it.price ?? it.precio ?? 0)),
        image: typeof it.image === 'string' ? it.image : (typeof it.imagen === 'string' ? it.imagen : ''),
        available: !soldOut
      };
    });
    res.json({ ok: true, items });
  } catch (err) {
    res.json({ ok: true, items: [] });
  }
});


app.post('/api/menu/toggle', (req, res) => {
  try {
    const targetId = String(req.body?.id || '').trim();
    const targetName = String(req.body?.name || '').trim().toLowerCase();
    const nextAvailable = Boolean(req.body?.available);
    const list = readPersistentMenuList().slice();

    let updated = null;
    for (let i = 0; i < list.length; i++) {
      const it = list[i];
      const itemId = String(it.id || ('item-' + (i + 1)));
      const itemName = String(it.name || it.nombre || '').trim().toLowerCase();
      if ((targetId && itemId === targetId) || (targetName && itemName === targetName)) {
        it.available = nextAvailable;
        it.disponible = nextAvailable;
        it.agotado = !nextAvailable;
        updated = { id: itemId, name: it.name || it.nombre || 'Producto', available: nextAvailable };
        break;
      }
    }

    if (!updated) {
      return res.status(404).json({ ok: false, error: 'Producto no encontrado en menu_rapido.json.' });
    }
    writePersistentMenuList(list);
    return res.json({ ok: true, item: updated });
  } catch (err) {
    return res.status(500).json({ ok: false, error: err.message });
  }
});


app.post('/api/menu/save', (req, res) => {
  try {
    const id = String(req.body?.id || '').trim();
    const name = String(req.body?.name || '').trim();
    const cat = String(req.body?.cat || 'hamburguesas').trim().toLowerCase();
    const desc = String(req.body?.desc || '').trim();
    const price = Math.max(0, Number(req.body?.price || 0));
    const store = String(req.body?.store || 'Tienda Ferre').trim();
    const rawImg = typeof req.body?.image === 'string' ? req.body.image.trim() : '';
    const validImg = /^data:image\/(png|jpeg|jpg|webp);base64,/i.test(rawImg) && rawImg.length <= 360000 ? rawImg : '';

    if (!name || price < 0) {
      return res.status(400).json({ ok: false, error: 'Escribe el nombre del producto.' });
    }

    const list = readPersistentMenuList().slice();

    let saved = null;
    if (id) {
      const idx = list.findIndex((it, i) => String(it.id || ('item-' + (i + 1))) === id);
      if (idx >= 0) {
        list[idx].name = name;
        list[idx].cat = cat;
        list[idx].desc = desc;
        list[idx].price = price;
        list[idx].store = store;
        if (validImg) list[idx].image = validImg;
        saved = list[idx];
      }
    }
    if (!saved) {
      saved = {
        id: 'item-' + Date.now().toString(36),
        name,
        cat,
        desc,
        price,
        store,
        image: validImg,
        available: true,
        disponible: true,
        agotado: false
      };
      list.push(saved);
    }

    writePersistentMenuList(list);
    return res.json({ ok: true, item: saved });
  } catch (err) {
    return res.status(500).json({ ok: false, error: err.message });
  }
});


app.post('/api/menu/delete', (req, res) => {
  try {
    const targetId = String(req.body?.id || '').trim();
    const targetName = String(req.body?.name || '').trim().toLowerCase();
    const list = readPersistentMenuList().slice();

    const next = list.filter((it, i) => {
      const itemId = String(it.id || ('item-' + (i + 1)));
      const itemName = String(it.name || it.nombre || '').trim().toLowerCase();
      if (targetId && itemId === targetId) return false;
      if (!targetId && targetName && itemName === targetName) return false;
      return true;
    });

    if (next.length === list.length) {
      return res.status(404).json({ ok: false, error: 'Producto no encontrado.' });
    }
    writePersistentMenuList(next);
    return res.json({ ok: true, remaining: next.length });
  } catch (err) {
    return res.status(500).json({ ok: false, error: err.message });
  }
});


// === CHAT EN TIEMPO REAL CLIENTE <-> DOMICILIARIO (ROBUSTO ALTA CARGA) ===
function normalizeOrderChatKey(raw) {
  const s = String(raw || '').trim().toUpperCase().replace(/^#/, '');
  const m = s.match(/^YV-[A-Z0-9]+-([A-Z0-9]{3,6})$/);
  return (m ? m[1] : s).replace(/[^A-Z0-9_-]/g, '').slice(0, 32) || '';
}

function resolveCanonicalOrderChatKey(rawKey, rawPin) {
  const k = normalizeOrderChatKey(rawKey);
  const pin = String(rawPin || '').replace(/\D/g, '').slice(0, 6);
  try {
    for (const shift of Object.values(db.shifts || {})) {
      for (const d of (shift.deliveries || [])) {
        const dId = normalizeOrderChatKey(d.orderId || d.id || '');
        const dPin = String(d.deliveryPin || d.pin || '').replace(/\D/g, '');
        if ((k && dId && (k === dId || String(d.orderId || '').toUpperCase().endsWith(k))) || (pin && dPin && pin === dPin)) {
          return dId || ('PIN-' + dPin);
        }
      }
    }
  } catch (err) { console.error('Error en bloque interno:', err?.message || err); }
  if (k) return k;
  if (pin) return 'PIN-' + pin;
  return 'GENERAL';
}

app.get('/api/order-chat/:orderKey', (req, res) => {
  const key = __yvUnifiedChatKey(req.params.orderKey, req.query?.pin);
  db.orderChats = db.orderChats || {};
  const list = Array.isArray(db.orderChats[key]) ? db.orderChats[key] : [];
  res.json({ ok: true, key, count: list.length, messages: list });
});

app.post('/api/order-chat/:orderKey', (req, res) => {
  const key = __yvUnifiedChatKey(req.params.orderKey, req.body?.pin || req.query?.pin);
  const text = String(req.body?.text || '').trim().slice(0, 400);
  const fromRaw = String(req.body?.from || 'Cliente').trim();
  const from = /domi|repartidor|courier/i.test(fromRaw) ? 'Domiciliario' : 'Cliente';
  if (!text) return res.status(400).json({ ok: false, error: 'Mensaje vacío' });
  db.orderChats = db.orderChats || {};
  if (!Array.isArray(db.orderChats[key])) db.orderChats[key] = [];
  const entry = {
    id: Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 6),
    from,
    text,
    ts: Date.now(),
    time: new Date().toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Bogota' })
  };
  db.orderChats[key].push(entry);
  if (db.orderChats[key].length > 150) db.orderChats[key] = db.orderChats[key].slice(-150);
  if (typeof saveDb === 'function') saveDb(db);
  res.json({ ok: true, key, message: entry, messages: db.orderChats[key] });
});

// === LIMPIEZA AUTOMATICA DE CHATS DE PEDIDOS CERRADOS ===
const ORDER_CHAT_CLOSED_TTL_MS = 4 * 60 * 60 * 1000;
const ORDER_CHAT_ORPHAN_TTL_MS = 24 * 60 * 60 * 1000;

function cleanupFinishedOrderChats() {
  if (!db || !db.orderChats || typeof db.orderChats !== 'object') return 0;
  const now = Date.now();
  const statusByKey = new Map();

  try {
    for (const shift of Object.values(db.shifts || {})) {
      for (const d of (shift.deliveries || [])) {
        const st = String(d.dispatchStatus || '').toLowerCase();
        const isClosed = Boolean(d.cancelled) || ['done', 'entregado', 'completado', 'cancelled'].includes(st);
        const dId = normalizeOrderChatKey(d.orderId || d.id || '');
        const dPin = String(d.deliveryPin || d.pin || '').replace(/\D/g, '');
        if (dId) statusByKey.set(dId, isClosed);
        if (dPin) statusByKey.set('PIN-' + dPin, isClosed);
      }
    }
  } catch (err) { console.error('Error en bloque interno:', err?.message || err); }

  let removed = 0;
  for (const [key, list] of Object.entries(db.orderChats)) {
    const msgs = Array.isArray(list) ? list : [];
    const lastTs = msgs.length ? Number(msgs[msgs.length - 1]?.ts || 0) : 0;
    const ageMs = lastTs > 0 ? (now - lastTs) : ORDER_CHAT_ORPHAN_TTL_MS;
    const known = statusByKey.has(key);
    const isClosed = known ? statusByKey.get(key) : false;

    if ((isClosed && ageMs >= ORDER_CHAT_CLOSED_TTL_MS) || (!known && ageMs >= ORDER_CHAT_ORPHAN_TTL_MS)) {
      delete db.orderChats[key];
      removed++;
    }
  }

  if (removed > 0 && typeof saveDb === 'function') saveDb(db);
  return removed;
}

setTimeout(() => { try { cleanupFinishedOrderChats(); } catch (err) { console.error('Error en bloque interno:', err?.message || err); } }, 15000);
setInterval(() => { try { cleanupFinishedOrderChats(); } catch (err) { console.error('Error en bloque interno:', err?.message || err); } }, 30 * 60 * 1000);

// === PURGA AUTOMATICA DE PEDIDOS PEGADOS O DUPLICADOS ===
function purgeStuckDeliveries() {
  if (!db || !db.shifts || typeof db.shifts !== 'object') return 0;
  let removed = 0;
  for (const shift of Object.values(db.shifts)) {
    if (!Array.isArray(shift.deliveries)) continue;
    const seen = new Set();
    const clean = [];
    for (const d of shift.deliveries) {
      if (!d || typeof d !== 'object') { removed++; continue; }
      const id = String(d.orderId || d.id || '').trim();
      if (!id || seen.has(id)) { removed++; continue; }
      seen.add(id);
      clean.push(d);
    }
    shift.deliveries = clean;
  }
  if (removed > 0 && typeof saveDb === 'function') saveDb(db);
  return removed;
}
setTimeout(() => { try { purgeStuckDeliveries(); } catch (err) { console.error('Error en bloque interno:', err?.message || err); } }, 5000);

app.get('/api/couriers', (req, res) => { res.json({ ok: true, couriers: Array.isArray(db.couriers) ? db.couriers : [] }); });

const __yvPurgeDeliveredHistory = true;
function purgeDeliveredAndLegacy() { if (!db || !db.shifts) return 0; const rx = /ko6n|ia5u|9756|laguitos\s*dosquebrdas/i; let r = 0; for (const sh of Object.values(db.shifts)) { if (!Array.isArray(sh.deliveries)) continue; const before = sh.deliveries.length; sh.deliveries = sh.deliveries.filter(d => { const st = String((d && (d.dispatchStatus || d.status)) || '').toLowerCase(); return !rx.test(JSON.stringify(d || '')) && !['done', 'entregado', 'completado', 'cancelled'].includes(st); }); r += before - sh.deliveries.length; } if (r > 0 && typeof saveDb === 'function') saveDb(db); return r; }
setTimeout(() => { try { purgeDeliveredAndLegacy(); } catch (err) { console.error('Error en bloque interno:', err?.message || err); } }, 3000);
