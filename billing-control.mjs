import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const STATE_FILE = path.join(process.cwd(), 'billing-state.json');

export const DEFAULT_PAYMENT_ACCOUNTS = [
  { bank: 'Nequi', account: '3113346384', key: '@3113346384', holder: 'Yavoy' },
  { bank: 'Bancolombia', account: '', key: '', holder: 'Yavoy' },
  { bank: 'Daviplata', account: '', key: '', holder: 'Yavoy' },
];

const UNIT_MS = {
  minutos: 60 * 1000,
  horas: 60 * 60 * 1000,
  dias: 24 * 60 * 60 * 1000,
  semanas: 7 * 24 * 60 * 60 * 1000,
  meses: 30 * 24 * 60 * 60 * 1000,
};

export function loadBillingState() {
  if (!fs.existsSync(STATE_FILE)) {
    return { stores: {}, reports: [], paymentAccounts: DEFAULT_PAYMENT_ACCOUNTS };
  }
  try {
    const p = JSON.parse(fs.readFileSync(STATE_FILE, 'utf8'));
    return {
      stores: p?.stores && typeof p.stores === 'object' ? p.stores : {},
      reports: Array.isArray(p?.reports) ? p.reports : [],
      paymentAccounts:
        Array.isArray(p?.paymentAccounts) && p.paymentAccounts.length
          ? p.paymentAccounts
          : DEFAULT_PAYMENT_ACCOUNTS,
    };
  } catch {
    return { stores: {}, reports: [], paymentAccounts: DEFAULT_PAYMENT_ACCOUNTS };
  }
}

export function saveBillingState(state) {
  fs.writeFileSync(STATE_FILE, JSON.stringify(state, null, 2), 'utf8');
}
export function getPaymentAccounts(state) {
  return Array.isArray(state?.paymentAccounts) && state.paymentAccounts.length
    ? state.paymentAccounts
    : DEFAULT_PAYMENT_ACCOUNTS;
}

export function setPaymentAccounts(state, accounts) {
  if (!Array.isArray(accounts)) throw new Error('Lista de cuentas invalida');
  state.paymentAccounts = accounts
    .map((a) => ({
      bank: String(a?.bank || '').trim(),
      account: String(a?.account || '').trim(),
      key: String(a?.key || '').trim(),
      holder: String(a?.holder || '').trim(),
    }))
    .filter((a) => a.bank && (a.account || a.key));
  return state.paymentAccounts;
}

export function setAdminOverride(state, storeId, { mode = 'none', amount = 1, unit = 'horas' }, now = new Date()) {
  const id = String(storeId || '').trim();
  if (!id) throw new Error('storeId requerido');
  const store = (state.stores[id] ||= {});
  if (mode === 'none') {
    store.adminOverride = { mode: 'none', until: null, updatedAt: now.toISOString() };
    return store.adminOverride;
  }
  const ms = unit === 'permanente' ? null : Math.max(1, Number(amount) || 1) * (UNIT_MS[unit] || UNIT_MS.horas);
  store.adminOverride = {
    mode: mode === 'force_open' ? 'force_open' : 'force_closed',
    until: ms === null ? null : new Date(now.getTime() + ms).toISOString(),
    updatedAt: now.toISOString(),
  };
  return store.adminOverride;
}

export function startDailyCycle(state, storeId, { expectedAmount = 0, windowMinutes = 720, graceMinutes = 5 } = {}, now = new Date()) {
  const id = String(storeId || '').trim();
  if (!id) throw new Error('storeId requerido');
  const store = (state.stores[id] ||= {});
  const dueAt = new Date(now.getTime() + windowMinutes * 60 * 1000);
  const graceUntil = new Date(dueAt.getTime() + graceMinutes * 60 * 1000);
  store.billingCycle = {
    required: true,
    expectedAmount: Math.max(0, Number(expectedAmount) || 0),
    openedAt: now.toISOString(),
    dueAt: dueAt.toISOString(),
    graceUntil: graceUntil.toISOString(),
    status: 'pending',
  };
  return store.billingCycle;
}
export function evaluateStoreAccess(store, scheduleOpen = true, now = new Date()) {
  const ov = store?.adminOverride;
  if (ov && (ov.mode === 'force_open' || ov.mode === 'force_closed')) {
    const active = ov.until === null || now.getTime() < new Date(ov.until).getTime();
    if (active) {
      return ov.mode === 'force_open'
        ? { open: true, reason: 'ADMIN_OPEN' }
        : { open: false, reason: 'ADMIN_LOCK' };
    }
  }
  const cycle = store?.billingCycle;
  if (cycle && cycle.required && cycle.status !== 'confirmed') {
    if (now.getTime() >= new Date(cycle.graceUntil).getTime()) {
      return { open: false, reason: 'PAYMENT_OVERDUE' };
    }
  }
  return { open: Boolean(scheduleOpen), reason: scheduleOpen ? 'SCHEDULE_OPEN' : 'SCHEDULE_CLOSED' };
}

export function submitPaymentReport(state, { storeId, storeName = '', bank, last4 }, now = new Date()) {
  const id = String(storeId || '').trim();
  if (!id) throw new Error('storeId requerido');
  const cleanLast4 = String(last4 || '').replace(/\D/g, '');
  if (cleanLast4.length !== 4) throw new Error('Ingresa exactamente las ultimas 4 cifras');
  const store = (state.stores[id] ||= {});
  if (!store.billingCycle) {
    startDailyCycle(state, id, { expectedAmount: 0, windowMinutes: 720, graceMinutes: 5 }, now);
  }
  if (store.billingCycle.status === 'confirmed' && now.getTime() < new Date(store.billingCycle.graceUntil).getTime()) {
    throw new Error('Este ciclo ya fue aprobado por administracion.');
  }
  const report = {
    id: 'REP-' + crypto.randomBytes(4).toString('hex').toUpperCase(),
    storeId: id,
    storeName: String(storeName || id).trim(),
    bank: String(bank || 'Nequi').trim(),
    last4: cleanLast4,
    expectedAmount: Number(store.billingCycle.expectedAmount) || 0,
    status: 'submitted',
    submittedAt: now.toISOString(),
  };
  store.billingCycle.status = 'submitted';
  store.billingCycle.lastReportId = report.id;
  state.reports.unshift(report);
  return report;
}

export function confirmPaymentReport(state, reportId, confirmedBy = 'nomina', now = new Date()) {
  const report = state.reports.find((r) => r.id === reportId);
  if (!report) throw new Error('Reporte no encontrado');
  report.status = 'confirmed';
  report.confirmedBy = String(confirmedBy || 'nomina');
  report.confirmedAt = now.toISOString();
  const store = (state.stores[report.storeId] ||= {});
  const prevAmount = store.billingCycle?.expectedAmount ?? report.expectedAmount ?? 0;
  const nextDue = new Date(now.getTime() + 720 * 60 * 1000);
  const nextGrace = new Date(nextDue.getTime() + 5 * 60 * 1000);
  store.billingCycle = {
    required: true,
    expectedAmount: Number(prevAmount) || 0,
    openedAt: now.toISOString(),
    dueAt: nextDue.toISOString(),
    graceUntil: nextGrace.toISOString(),
    status: 'confirmed',
    lastReportId: report.id,
  };
  return report;
}
