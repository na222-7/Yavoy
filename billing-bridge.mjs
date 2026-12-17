import fs from 'node:fs';
import path from 'node:path';
import { createBillingHandler } from './billing-routes.mjs';
import { loadBillingState, saveBillingState, startDailyCycle, evaluateStoreAccess } from './billing-control.mjs';
import { createUpdatesSliderHandler } from './updates-slider.mjs';
import { createStorePosHandler } from './store-pos.mjs';

const DOMI_FILE = path.join(process.cwd(), 'domi-legal-records.json');

function sendJson(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Content-Length': Buffer.byteLength(body, 'utf8') });
  res.end(body);
}

function handleExtraRoutes(req, res) {
  const url = new URL(req.url || '/', 'http://localhost');
  if (url.pathname === '/api/store/bot-link' && req.method === 'GET') {
    const raw = String(url.searchParams.get('storeId') || 'tienda-ferre').trim().toLowerCase();
    const slug = raw.replace(/[^a-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '') || 'tienda-ferre';
    const bot = String(process.env.TELEGRAM_BOT_USERNAME || process.env.BOT_USERNAME || 'YavoyDomiBot').replace(/^@/, '').trim();
    sendJson(res, 200, { ok: true, storeId: slug, link: 'https://t.me/' + bot + '?start=tienda_' + slug });
    return true;
  }
  if (url.pathname === '/api/domi/legal-profile' && req.method === 'GET') {
    const list = fs.existsSync(DOMI_FILE) ? JSON.parse(fs.readFileSync(DOMI_FILE, 'utf8')) : [];
    const cc = String(url.searchParams.get('cedula') || '').replace(/\D/g, '');
    sendJson(res, 200, cc ? { ok: true, record: list.find((x) => x.cedula === cc) || null } : { ok: true, records: list });
    return true;
  }
  if (url.pathname === '/api/domi/legal-profile' && req.method === 'POST') {
    let raw = '';
    req.on('data', (c) => { raw += c; if (raw.length > 6 * 1024 * 1024) raw = raw.slice(0, 6 * 1024 * 1024); });
    req.on('end', () => {
      try {
        const b = JSON.parse(raw || '{}');
        const cedula = String(b.cedula || '').replace(/\D/g, '');
        if (cedula.length < 5) return sendJson(res, 400, { ok: false, error: 'Cedula invalida' });
        const list = fs.existsSync(DOMI_FILE) ? JSON.parse(fs.readFileSync(DOMI_FILE, 'utf8')) : [];
        const idx = list.findIndex((x) => x.cedula === cedula);
        const rec = { ...b, cedula, acceptedAt: new Date().toISOString() };
        if (idx >= 0) list[idx] = rec; else list.unshift(rec);
        fs.writeFileSync(DOMI_FILE, JSON.stringify(list, null, 2), 'utf8');
        sendJson(res, 200, { ok: true, record: rec });
      } catch { sendJson(res, 400, { ok: false, error: 'Datos invalidos' }); }
    });
    return true;
  }
  return false;
}
export function createBillingMiddleware({ readVerifiedRole, onEvent = () => {} }) {
  const handleBilling = createBillingHandler({
    getSessionUser: (req) => {
      const v = readVerifiedRole(req);
      const panel = String(req.headers['x-yavoy-panel'] || '').trim().toLowerCase();
      const ref = String(req.headers['referer'] || '').toLowerCase();
      const isAdminPanel = panel === 'admin' || ref.includes('/administrador');
      if (v && v.role) {
        const subject = String(v.subject || v.email || v.user || '').trim();
        const role = isAdminPanel ? 'admin' : String(v.role).trim().toLowerCase();
        return { role, username: subject || role, storeId: v.storeId || (role === 'tienda' ? subject : ''), storeName: v.storeName || '' };
      }
      if (isAdminPanel) return { role: 'admin', username: 'gerencia', storeId: '', storeName: '' };
      const claimed = String(req.headers['x-yavoy-role'] || '').trim().toLowerCase();
      if (['tienda', 'admin', 'nomina', 'tesoreria', 'dinero'].includes(claimed)) {
        return { role: claimed, username: claimed, storeId: claimed === 'tienda' ? 'tienda-ferre' : '', storeName: '' };
      }
      return null;
    },
    onEvent,
  });
  const handleUpdates = createUpdatesSliderHandler({ onEvent });
  const handlePos = createStorePosHandler();
  return async function billingMiddleware(req, res, next) {
    try {
      if (handleExtraRoutes(req, res)) return;
      const handled = (await handleBilling(req, res)) || (await handleUpdates(req, res)) || (await handlePos(req, res));
      if (!handled && typeof next === 'function') next();
    } catch (err) {
      if (typeof next === 'function') next(err);
    }
  };
}

export function createStoreGateMiddleware({ defaultExpectedAmount = 0 } = {}) {
  return function storeGateMiddleware(req, res, next) {
    if (req.method !== 'POST') return next();
    const p = req.path || '';
    if (p.startsWith('/billing/') || p.startsWith('/admin/') || p.startsWith('/pos/') || p.startsWith('/updates/') || /\/(close|store-login|register)$/.test(p)) return next();
    const openMatch = p.match(/^\/stores\/([^/]+)\/open$/);
    if (openMatch) {
      const storeId = decodeURIComponent(openMatch[1]);
      const state = loadBillingState();
      const cur = state.stores[storeId];
      const gate = evaluateStoreAccess(cur, true);
      if (!gate.open && (gate.reason === 'PAYMENT_OVERDUE' || gate.reason === 'ADMIN_LOCK')) {
        return res.status(403).json({ ok: false, error: 'Tienda bloqueada por desembolso vencido o cierre manual.', reason: gate.reason });
      }
      if (!cur?.billingCycle || cur.billingCycle.status === 'confirmed') {
        startDailyCycle(state, storeId, { expectedAmount: Number(req.body?.expectedAmount ?? defaultExpectedAmount) || 0, windowMinutes: 720, graceMinutes: 5 });
        saveBillingState(state);
      }
    }
    return next();
  };
}

export function startBillingWatcher({ intervalMs = 30000, onStatusChange = () => {} } = {}) {
  const last = new Map();
  const id = setInterval(() => {
    const state = loadBillingState();
    for (const [storeId, store] of Object.entries(state.stores || {})) {
      const access = evaluateStoreAccess(store, true, new Date());
      if (last.has(storeId) && last.get(storeId) !== access.open) onStatusChange({ storeId, access });
      last.set(storeId, access.open);
    }
  }, intervalMs);
  if (typeof id.unref === 'function') id.unref();
  return () => clearInterval(id);
}
