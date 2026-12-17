import {
  loadBillingState,
  saveBillingState,
  setAdminOverride,
  startDailyCycle,
  submitPaymentReport,
  confirmPaymentReport,
  evaluateStoreAccess,
  getPaymentAccounts,
  setPaymentAccounts,
} from './billing-control.mjs';
import { generatePaymentReportPdf } from './billing-pdf.mjs';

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
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > 256 * 1024) {
        reject(new Error('Cuerpo demasiado grande'));
      }
    });
    req.on('end', () => {
      if (!raw.trim()) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(new Error('JSON inválido'));
      }
    });
    req.on('error', reject);
  });
}

function normalizeRole(role) {
  const r = String(role || '').trim().toLowerCase();
  if (/nomin|tesorer|dinero|caja|contab|pagos/.test(r)) return 'nomina';
  if (/admin|gerenc/.test(r)) return 'admin';
  if (/tienda|store|owner|propiet|comerc|local/.test(r)) return 'tienda';
  return r;
}

export function createBillingHandler({ getSessionUser, onEvent = () => {} }) {
  return async function handleBillingRequest(req, res) {
    const url = new URL(req.url || '/', 'http://localhost');
    const pathname = url.pathname;
    if (!pathname.startsWith('/api/billing/')) return false;

    const user = await getSessionUser(req);
    if (!user) {
      sendJson(res, 401, { error: 'No autenticado' });
      return true;
    }

    const role = normalizeRole(user.role);
    const state = loadBillingState();

    try {
      if (req.method === 'POST' && pathname === '/api/billing/admin/override') {
        if (role !== 'admin') {
          sendJson(res, 403, { error: 'Solo admin puede cambiar apertura o cierre programado' });
          return true;
        }
        const body = await readJsonBody(req);
        const storeId = String(body.storeId || '').trim();
        if (!storeId) {
          sendJson(res, 400, { error: 'Falta storeId' });
          return true;
        }
        const store = setAdminOverride(state, storeId, {
          mode: body.mode || 'none',
          amount: body.amount ?? 0,
          unit: body.unit || 'permanente',
        });
        saveBillingState(state);
        onEvent('billing:store-updated', { storeId, access: evaluateStoreAccess(store, true) });
        sendJson(res, 200, { ok: true, storeId, adminOverride: store.adminOverride });
        return true;
      }

      if (req.method === 'POST' && pathname === '/api/billing/admin/cycle') {
        if (role !== 'admin') {
          sendJson(res, 403, { error: 'Solo admin puede iniciar el ciclo diario' });
          return true;
        }
        const body = await readJsonBody(req);
        const storeId = String(body.storeId || '').trim();
        if (!storeId) {
          sendJson(res, 400, { error: 'Falta storeId' });
          return true;
        }
        const cycle = startDailyCycle(state, storeId, {
          expectedAmount: body.expectedAmount ?? 0,
          windowMinutes: body.windowMinutes ?? 720,
          graceMinutes: body.graceMinutes ?? 5,
        });
        saveBillingState(state);
        onEvent('billing:cycle-started', { storeId, cycle });
        sendJson(res, 200, { ok: true, storeId, cycle });
        return true;
      }

      if (req.method === 'GET' && pathname === '/api/billing/accounts') {
        sendJson(res, 200, { ok: true, accounts: getPaymentAccounts(state) });
        return true;
      }

      if (req.method === 'POST' && pathname === '/api/billing/admin/accounts') {
        if (role !== 'admin' && role !== 'nomina') {
          sendJson(res, 403, { error: 'Solo admin puede editar las cuentas receptoras' });
          return true;
        }
        const body = await readJsonBody(req);
        const accounts = setPaymentAccounts(state, body.accounts);
        saveBillingState(state);
        onEvent('billing:accounts-updated', { count: accounts.length });
        sendJson(res, 200, { ok: true, accounts });
        return true;
      }

      if (req.method === 'GET' && pathname === '/api/billing/store/status') {
        const storeId = String(url.searchParams.get('storeId') || user.storeId || 'tienda-ferre').trim();
        const store = state.stores[storeId] || {};
        sendJson(res, 200, {
          ok: true,
          storeId,
          access: evaluateStoreAccess(store, true),
          billingCycle: store.billingCycle || null,
          adminOverride: store.adminOverride || null,
          paymentAccounts: getPaymentAccounts(state),
        });
        return true;
      }

      if (req.method === 'POST' && pathname === '/api/billing/store/report') {
        if (!role) {
          sendJson(res, 403, { error: 'Solo la tienda puede enviar el reporte de transferencia' });
          return true;
        }
        const body = await readJsonBody(req);
        const storeId = String(body.storeId || user.storeId || 'tienda-ferre').trim();
        const report = submitPaymentReport(state, {
          storeId,
          storeName: body.storeName || user.storeName || storeId,
          bank: body.bank,
          last4: body.last4,
        });
        saveBillingState(state);
        onEvent('billing:report-submitted', {
          reportId: report.id,
          storeId: report.storeId,
          storeName: report.storeName,
          bank: report.bank,
          last4: report.last4,
          pdfUrl: `/api/billing/reports/${report.id}/pdf`,
        });
        sendJson(res, 201, { ok: true, report });
        return true;
      }

      if (req.method === 'GET' && pathname === '/api/billing/reports') {
        if (role !== 'nomina' && role !== 'admin') {
          sendJson(res, 403, { error: 'Solo nómina o admin puede ver los reportes' });
          return true;
        }
        const filterStatus = url.searchParams.get('status');
        const list = filterStatus
          ? state.reports.filter((r) => r.status === filterStatus)
          : state.reports;
        sendJson(res, 200, { ok: true, reports: list });
        return true;
      }

      const pdfMatch = pathname.match(/^\/api\/billing\/reports\/(REP-[A-F0-9]+)\/pdf$/);
      if (req.method === 'GET' && pdfMatch) {
        if (role !== 'nomina' && role !== 'admin') {
          sendJson(res, 403, { error: 'Solo nómina o admin puede descargar el PDF' });
          return true;
        }
        const report = state.reports.find((r) => r.id === pdfMatch[1]);
        if (!report) {
          sendJson(res, 404, { error: 'Reporte no encontrado' });
          return true;
        }
        const cycle = state.stores[report.storeId]?.billingCycle || null;
        const pdf = generatePaymentReportPdf(report, cycle);
        res.writeHead(200, {
          'Content-Type': 'application/pdf',
          'Content-Disposition': `inline; filename="${report.id}.pdf"`,
          'Content-Length': pdf.length,
        });
        res.end(pdf);
        return true;
      }

      const confirmMatch = pathname.match(/^\/api\/billing\/reports\/(REP-[A-F0-9]+)\/confirm$/);
      if (req.method === 'POST' && confirmMatch) {
        if (role !== 'nomina' && role !== 'admin') {
          sendJson(res, 403, { error: 'Solo nómina o admin puede confirmar el depósito' });
          return true;
        }
        const report = confirmPaymentReport(state, confirmMatch[1], user.username || user.name || role);
        saveBillingState(state);
        const store = state.stores[report.storeId] || {};
        onEvent('billing:report-confirmed', {
          reportId: report.id,
          storeId: report.storeId,
          confirmedBy: report.confirmedBy,
          access: evaluateStoreAccess(store, true),
        });
        sendJson(res, 200, { ok: true, report, access: evaluateStoreAccess(store, true) });
        return true;
      }

      sendJson(res, 404, { error: 'Ruta de facturación no encontrada' });
      return true;
    } catch (err) {
      sendJson(res, 400, { error: err.message || 'Error en solicitud' });
      return true;
    }
  };
}
