import {
  loadBillingState,
  saveBillingState,
  setAdminOverride,
  startDailyCycle,
  evaluateStoreAccess,
  submitPaymentReport,
  confirmPaymentReport,
  getPaymentAccounts,
  setPaymentAccounts,
} from './billing-control.mjs';

function normalizeRole(role) {
  const r = String(role || '').trim().toLowerCase();
  if (/nomin|tesorer|dinero|caja|contab|pagos/.test(r)) return 'nomina';
  if (/admin|gerenc/.test(r)) return 'admin';
  if (/tienda|store|owner|propiet|comerc|local/.test(r)) return 'tienda';
  return r;
}

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body, 'utf8'),
  });
  res.end(body);
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (c) => { raw += c; });
    req.on('end', () => {
      if (!raw.trim()) return resolve({});
      try { resolve(JSON.parse(raw)); } catch { reject(new Error('JSON invalido')); }
    });
    req.on('error', reject);
  });
}
function buildReceiptHtml(report) {
  const esc = (v) => String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const peso = String.fromCharCode(36);
  return [
    '<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Comprobante ' + esc(report.id) + '</title></head>',
    '<body style="font-family:system-ui,sans-serif;max-width:520px;margin:24px auto;padding:20px;border:1px solid #cbd5e1;border-radius:12px;">',
    '<h2>Comprobante de verificacion bancaria</h2>',
    '<p><strong>Codigo:</strong> ' + esc(report.id) + '</p>',
    '<p><strong>Tienda:</strong> ' + esc(report.storeName) + ' (' + esc(report.storeId) + ')</p>',
    '<p><strong>Banco:</strong> ' + esc(report.bank) + '</p>',
    '<p><strong>Ultimas 4 cifras:</strong> ' + esc(report.last4) + '</p>',
    '<p><strong>Monto esperado:</strong> ' + peso + (Number(report.expectedAmount) || 0).toLocaleString('es-CO') + ' COP</p>',
    '<p><strong>Estado:</strong> ' + (report.status === 'confirmed' ? 'Confirmado' : 'Por confirmar') + '</p>',
    '<button onclick="window.print()">Imprimir / Guardar PDF</button>',
    '</body></html>',
  ].join('');
}

export function createBillingHandler({ getSessionUser, onEvent = () => {} }) {
  return async function handleBilling(req, res) {
    const url = new URL(req.url || '/', 'http://localhost');
    const p = url.pathname;
    if (!p.startsWith('/api/billing/')) return false;
    const user = getSessionUser(req);
    const role = normalizeRole(user?.role);
    if (!role) { sendJson(res, 401, { error: 'No autenticado' }); return true; }
    try {
      const state = loadBillingState();
      if (req.method === 'GET' && p === '/api/billing/accounts') {
        sendJson(res, 200, { ok: true, accounts: getPaymentAccounts(state) });
        return true;
      }
      if (req.method === 'POST' && p === '/api/billing/admin/accounts') {
        if (role !== 'admin' && role !== 'nomina') { sendJson(res, 403, { error: 'No autorizado' }); return true; }
        const body = await readJsonBody(req);
        const accounts = setPaymentAccounts(state, body.accounts);
        saveBillingState(state);
        onEvent('billing:accounts-updated', { count: accounts.length });
        sendJson(res, 200, { ok: true, accounts });
        return true;
      }
      if (req.method === 'POST' && p === '/api/billing/admin/override') {
        if (role !== 'admin') { sendJson(res, 403, { error: 'Solo admin' }); return true; }
        const body = await readJsonBody(req);
        const adminOverride = setAdminOverride(state, body.storeId, body);
        saveBillingState(state);
        sendJson(res, 200, { ok: true, adminOverride });
        return true;
      }
      if (req.method === 'POST' && p === '/api/billing/admin/cycle') {
        if (role !== 'admin') { sendJson(res, 403, { error: 'Solo admin' }); return true; }
        const body = await readJsonBody(req);
        const cycle = startDailyCycle(state, body.storeId, body);
        saveBillingState(state);
        sendJson(res, 200, { ok: true, cycle });
        return true;
      }
      if (req.method === 'GET' && p === '/api/billing/store/status') {
        const storeId = String(url.searchParams.get('storeId') || user.storeId || 'tienda-ferre').trim();
        const store = state.stores[storeId] || {};
        sendJson(res, 200, { ok: true, storeId, access: evaluateStoreAccess(store, true), billingCycle: store.billingCycle || null, adminOverride: store.adminOverride || null, paymentAccounts: getPaymentAccounts(state) });
        return true;
      }
      if (req.method === 'POST' && p === '/api/billing/store/report') {
        const body = await readJsonBody(req);
        const storeId = String(body.storeId || user.storeId || 'tienda-ferre').trim();
        const report = submitPaymentReport(state, { storeId, storeName: body.storeName || user.storeName || storeId, bank: body.bank, last4: body.last4 });
        saveBillingState(state);
        onEvent('billing:report-submitted', report);
        sendJson(res, 201, { ok: true, report });
        return true;
      }
      if (req.method === 'GET' && p === '/api/billing/reports') {
        if (role !== 'nomina' && role !== 'admin') { sendJson(res, 403, { error: 'Solo nomina o admin' }); return true; }
        sendJson(res, 200, { ok: true, reports: state.reports });
        return true;
      }
      const pdfMatch = p.match(/^\/api\/billing\/reports\/(REP-[A-F0-9]+)\/pdf$/);
      if (req.method === 'GET' && pdfMatch) {
        if (role !== 'nomina' && role !== 'admin') { sendJson(res, 403, { error: 'No autorizado' }); return true; }
        const report = state.reports.find((r) => r.id === pdfMatch[1]);
        if (!report) { sendJson(res, 404, { error: 'No encontrado' }); return true; }
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(buildReceiptHtml(report));
        return true;
      }
      const okMatch = p.match(/^\/api\/billing\/reports\/(REP-[A-F0-9]+)\/confirm$/);
      if (req.method === 'POST' && okMatch) {
        if (role !== 'nomina' && role !== 'admin') { sendJson(res, 403, { error: 'Solo nomina o admin' }); return true; }
        const report = confirmPaymentReport(state, okMatch[1], user.username || role);
        saveBillingState(state);
        onEvent('billing:report-confirmed', report);
        sendJson(res, 200, { ok: true, report });
        return true;
      }
      sendJson(res, 404, { error: 'Ruta de facturacion no encontrada' });
      return true;
    } catch (err) {
      sendJson(res, 400, { error: err.message || 'Error en facturacion' });
      return true;
    }
  };
}
