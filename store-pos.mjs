import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const POS_FILE = path.join(process.cwd(), 'store-pos-data.json');

function readAll() {
  if (!fs.existsSync(POS_FILE)) return {};
  try { return JSON.parse(fs.readFileSync(POS_FILE, 'utf8')) || {}; } catch { return {}; }
}

function writeAll(all) {
  fs.writeFileSync(POS_FILE, JSON.stringify(all, null, 2), 'utf8');
}

function toCents(val) {
  const n = Number(String(val ?? 0).replace(/[^0-9.-]/g, ''));
  return Number.isFinite(n) ? Math.round(n * 100) : 0;
}

function getBucket(all, storeId) {
  const id = String(storeId || 'tienda-ferre').trim().toLowerCase() || 'tienda-ferre';
  if (!all[id]) {
    all[id] = {
      storeId: id,
      approvalChatId: '',
      baseCents: 0,
      openedAt: new Date().toISOString(),
      products: [],
      sales: [],
      pendingTransfers: [],
      purchases: [],
      closures: [],
    };
  }
  return all[id];
}
function computeSummary(bucket) {
  const byMethod = { efectivo: 0, nequi: 0, daviplata: 0, bancolombia: 0, tarjeta: 0 };
  let totalSalesCents = 0;
  for (const s of bucket.sales) {
    totalSalesCents += s.totalCents;
    byMethod[byMethod[s.method] !== undefined ? s.method : 'efectivo'] += s.totalCents;
  }
  let cashPurchasesCents = 0;
  let totalPurchasesCents = 0;
  for (const p of bucket.purchases) {
    totalPurchasesCents += p.totalCents;
    if (p.fromDrawer) cashPurchasesCents += p.totalCents;
  }
  return {
    baseCents: bucket.baseCents,
    totalSalesCents,
    byMethod,
    totalPurchasesCents,
    cashPurchasesCents,
    expectedDrawerCents: bucket.baseCents + byMethod.efectivo - cashPurchasesCents,
    salesCount: bucket.sales.length,
    pendingTransfersCount: (bucket.pendingTransfers || []).length,
  };
}

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Content-Length': Buffer.byteLength(body, 'utf8') });
  res.end(body);
}

function readJson(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (c) => { raw += c; if (raw.length > 4 * 1024 * 1024) reject(new Error('Carga muy grande')); });
    req.on('end', () => {
      if (!raw.trim()) return resolve({});
      try { resolve(JSON.parse(raw)); } catch { reject(new Error('JSON invalido')); }
    });
    req.on('error', reject);
  });
}

async function notifyTransfer(sale, bucket, baseUrl) {
  const token = String(process.env.TELEGRAM_BOT_TOKEN || process.env.BOT_TOKEN || '').trim();
  const chatId = String(bucket.approvalChatId || process.env.POS_APPROVAL_CHAT_ID || process.env.TELEGRAM_ADMIN_CHAT_ID || '').trim();
  if (!token || !chatId) return;
  const peso = String.fromCharCode(36);
  const money = peso + (sale.totalCents / 100).toLocaleString('es-CO', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const caption = 'TRANSFERENCIA ' + sale.id + '\nTienda: ' + bucket.storeId + '\nMesa: ' + sale.table + '\nMedio: ' + sale.method.toUpperCase() + '\nTotal: ' + money;
  const confirmUrl = baseUrl + '/api/pos/sale/confirm?storeId=' + encodeURIComponent(bucket.storeId) + '&saleId=' + encodeURIComponent(sale.id);
  const api = 'https://api.telegram.org/bot' + token;
  const m = String(sale.proofImage || '').match(/^data:(image\/[a-zA-Z0-9+.-]+);base64,(.+)$/);
  if (m) {
    const form = new FormData();
    form.append('chat_id', chatId);
    form.append('caption', caption);
    form.append('reply_markup', JSON.stringify({ inline_keyboard: [[{ text: 'Confirmar OK', url: confirmUrl }]] }));
    form.append('photo', new Blob([Buffer.from(m[2], 'base64')], { type: m[1] }), sale.id + '.jpg');
    await fetch(api + '/sendPhoto', { method: 'POST', body: form }).catch(() => {});
  }
}
export function createStorePosHandler() {
  return async function handleStorePos(req, res) {
    const url = new URL(req.url || '/', 'http://localhost');
    const p = url.pathname;
    if (!p.startsWith('/api/pos/')) return false;
    try {
      const all = readAll();
      const qStore = url.searchParams.get('storeId') || 'tienda-ferre';
      if (req.method === 'GET' && p === '/api/pos/state') {
        const bucket = getBucket(all, qStore);
        sendJson(res, 200, { ok: true, bucket, summary: computeSummary(bucket) });
        return true;
      }
      if (req.method === 'POST' && p === '/api/pos/config') {
        const b = await readJson(req);
        const bucket = getBucket(all, b.storeId || qStore);
        bucket.approvalChatId = String(b.approvalChatId || '').trim();
        writeAll(all);
        sendJson(res, 200, { ok: true, approvalChatId: bucket.approvalChatId });
        return true;
      }
      if (req.method === 'POST' && p === '/api/pos/base') {
        const b = await readJson(req);
        const bucket = getBucket(all, b.storeId || qStore);
        bucket.baseCents = Math.max(0, toCents(b.base));
        writeAll(all);
        sendJson(res, 200, { ok: true, summary: computeSummary(bucket) });
        return true;
      }
      if (req.method === 'POST' && p === '/api/pos/product') {
        const b = await readJson(req);
        const bucket = getBucket(all, b.storeId || qStore);
        const name = String(b.name || '').trim();
        if (!name) throw new Error('Nombre requerido');
        const id = String(b.id || ('PRD-' + crypto.randomBytes(3).toString('hex').toUpperCase()));
        const item = { id, name, priceCents: Math.max(0, toCents(b.price)), costCents: Math.max(0, toCents(b.cost)), stock: Math.max(0, Number(b.stock ?? 0)), availableOnline: b.availableOnline !== false };
        const idx = bucket.products.findIndex((x) => x.id === id);
        if (idx >= 0) bucket.products[idx] = item; else bucket.products.unshift(item);
        writeAll(all);
        sendJson(res, 200, { ok: true, product: item });
        return true;
      }
      if (req.method === 'POST' && p === '/api/pos/sale') {
        const b = await readJson(req);
        const bucket = getBucket(all, b.storeId || qStore);
        const items = Array.isArray(b.items) ? b.items : [];
        if (!items.length) throw new Error('Agrega productos a la comanda');
        let totalCents = 0;
        const normalized = items.map((it) => {
          const qty = Math.max(1, Number(it.qty || 1));
          const prod = bucket.products.find((x) => x.id === it.id);
          const unitCents = prod ? prod.priceCents : Math.max(0, toCents(it.price));
          const lineCents = Math.round(unitCents * qty);
          totalCents += lineCents;
          if (prod) prod.stock = Math.max(0, Math.round((prod.stock - qty) * 100) / 100);
          return { id: it.id || '', name: prod ? prod.name : String(it.name || 'Item'), qty, unitCents, lineCents };
        });
        const method = String(b.method || 'efectivo').toLowerCase();
        const receivedCents = method === 'efectivo' ? Math.max(totalCents, toCents(b.received ?? totalCents / 100)) : totalCents;
        const sale = { id: 'VTA-' + crypto.randomBytes(3).toString('hex').toUpperCase(), at: new Date().toISOString(), table: String(b.table || 'Mostrador').trim(), method, items: normalized, totalCents, receivedCents, changeCents: receivedCents - totalCents };
        if (['nequi', 'daviplata', 'bancolombia'].includes(method)) {
          const proofImage = String(b.proofImage || '').trim();
          if (!/^data:image\/(png|jpeg|jpg|webp);base64,/i.test(proofImage)) throw new Error('Adjunta foto del comprobante');
          sale.status = 'awaiting_transfer';
          sale.proofImage = proofImage;
          bucket.pendingTransfers.unshift(sale);
          writeAll(all);
          await notifyTransfer(sale, bucket, String(req.headers['x-forwarded-proto'] || 'https') + '://' + String(req.headers['host'] || 'localhost'));
          sendJson(res, 202, { ok: true, pending: true, sale, patientMessage: 'Gracias por tu paciencia. Estamos verificando tu transferencia; en menos de lo esperado te confirmamos el pedido.' });
          return true;
        }
        sale.status = 'confirmed';
        bucket.sales.unshift(sale);
        writeAll(all);
        sendJson(res, 201, { ok: true, sale, summary: computeSummary(bucket) });
        return true;
      }
      if ((req.method === 'POST' || req.method === 'GET') && p === '/api/pos/sale/confirm') {
        const b = req.method === 'POST' ? await readJson(req) : {};
        const bucket = getBucket(all, b.storeId || qStore);
        const saleId = String(b.saleId || url.searchParams.get('saleId') || '').trim();
        const idx = bucket.pendingTransfers.findIndex((x) => x.id === saleId);
        if (idx < 0) throw new Error('Transferencia no encontrada');
        const [sale] = bucket.pendingTransfers.splice(idx, 1);
        sale.status = 'confirmed';
        bucket.sales.unshift(sale);
        writeAll(all);
        if (req.method === 'GET') {
          res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
          res.end('<!doctype html><meta charset="utf-8"><h2>Transferencia confirmada: ' + sale.id + '</h2>');
          return true;
        }
        sendJson(res, 200, { ok: true, sale, summary: computeSummary(bucket) });
        return true;
      }
      if (req.method === 'POST' && p === '/api/pos/purchase') {
        const b = await readJson(req);
        const bucket = getBucket(all, b.storeId || qStore);
        const desc = String(b.description || '').trim();
        if (!desc) throw new Error('Describe la compra');
        const qty = Math.max(0, Number(b.qty || 0));
        if (b.productId && qty > 0) {
          const prod = bucket.products.find((x) => x.id === b.productId);
          if (prod) prod.stock = Math.round((prod.stock + qty) * 100) / 100;
        }
        const purchase = { id: 'CMP-' + crypto.randomBytes(3).toString('hex').toUpperCase(), at: new Date().toISOString(), description: desc, qty, totalCents: Math.max(0, toCents(b.total)), fromDrawer: b.fromDrawer === true };
        bucket.purchases.unshift(purchase);
        writeAll(all);
        sendJson(res, 201, { ok: true, purchase, summary: computeSummary(bucket) });
        return true;
      }
      if (req.method === 'POST' && p === '/api/pos/close') {
        const b = await readJson(req);
        const bucket = getBucket(all, b.storeId || qStore);
        const summary = computeSummary(bucket);
        const countedCents = Math.max(0, toCents(b.countedCash));
        const closure = { id: 'CIE-' + crypto.randomBytes(3).toString('hex').toUpperCase(), closedAt: new Date().toISOString(), ...summary, countedCents, diffCents: countedCents - summary.expectedDrawerCents };
        bucket.closures.unshift(closure);
        bucket.sales = [];
        bucket.purchases = [];
        bucket.baseCents = Math.max(0, toCents(b.nextBase ?? 0));
        writeAll(all);
        sendJson(res, 200, { ok: true, closure, summary: computeSummary(bucket) });
        return true;
      }
      sendJson(res, 404, { ok: false, error: 'Ruta POS no encontrada' });
      return true;
    } catch (err) { sendJson(res, 400, { ok: false, error: err.message }); return true; }
  };
}
