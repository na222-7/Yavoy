export const DEFAULT_PAYMENT_ACCOUNTS = [
  { bank: 'Nequi', account: '3113346384', key: '@3113346384', holder: 'Yavoy' },
  { bank: 'Bancolombia', account: '', key: '', holder: 'Yavoy' },
  { bank: 'Daviplata', account: '', key: '', holder: 'Yavoy' },
];

export function getPaymentAccounts(state) {
  if (Array.isArray(state?.paymentAccounts) && state.paymentAccounts.length) {
    return state.paymentAccounts;
  }
  return DEFAULT_PAYMENT_ACCOUNTS;
}

export function setPaymentAccounts(state, accounts) {
  if (!Array.isArray(accounts)) throw new Error("Lista de cuentas invalida");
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
﻿import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const STATE_FILE = path.join(process.cwd(), 'billing-state.json');

const UNIT_MS = {
  minutos: 60 * 1000,
  horas: 60 * 60 * 1000,
  dias: 24 * 60 * 60 * 1000,
  semanas: 7 * 24 * 60 * 60 * 1000,
  meses: 30 * 24 * 60 * 60 * 1000,
};

export function loadBillingState() {
  if (!fs.existsSync(STATE_FILE)) {
    return { stores: {}, reports: [] };
  }
  return JSON.parse(fs.readFileSync(STATE_FILE, 'utf8'));
}

export function saveBillingState(state) {
  fs.writeFileSync(STATE_FILE, JSON.stringify(state, null, 2), 'utf8');
}

export function setAdminOverride(state, storeId, { mode, amount = 0, unit = 'permanente' }, now = new Date()) {
  const store = (state.stores[storeId] ||= {});
  let until = null;

  if (mode !== 'none' && unit !== 'permanente') {
    const factor = UNIT_MS[unit];
    if (!factor || Number(amount) <= 0) {
      throw new Error('Duración o unidad inválida');
    }
    until = new Date(now.getTime() + Number(amount) * factor).toISOString();
  }

  store.adminOverride = { mode, until, updatedAt: now.toISOString() };
  return store;
}

export function startDailyCycle(state, storeId, { expectedAmount, windowMinutes = 720, graceMinutes = 5 }, now = new Date()) {
  const store = (state.stores[storeId] ||= {});
  const dueAt = new Date(now.getTime() + windowMinutes * 60 * 1000);
  const graceUntil = new Date(dueAt.getTime() + graceMinutes * 60 * 1000);

  store.billingCycle = {
    required: true,
    expectedAmount: Number(expectedAmount) || 0,
    openedAt: now.toISOString(),
    dueAt: dueAt.toISOString(),
    graceUntil: graceUntil.toISOString(),
    status: 'pending',
    lastReportId: null,
  };
  return store.billingCycle;
}

export function submitPaymentReport(state, { storeId, storeName, bank, last4 }, now = new Date()) {
  if (!/^\d{4}$/.test(String(last4 || '').trim())) {
    throw new Error('Debes enviar exactamente las últimas 4 cifras numéricas');
  }
  const store = (state.stores[storeId] ||= {});
  if (!store.billingCycle) {
    startDailyCycle(state, storeId, { expectedAmount: 0, windowMinutes: 720, graceMinutes: 5 }, now);
  }

  if (store.billingCycle.status === 'confirmed' && now.getTime() < new Date(store.billingCycle.graceUntil).getTime()) {
    throw new Error('Este ciclo ya fue aprobado por administracion. Podras enviar el siguiente giro cuando se cumpla el ciclo.');
  }

  const report = {
    id: 'REP-' + crypto.randomBytes(4).toString('hex').toUpperCase(),
    storeId,
    storeName: String(storeName || '').trim(),
    bank: String(bank || '').trim(),
    last4: String(last4).trim(),
    expectedAmount: store.billingCycle.expectedAmount,
    status: 'submitted',
    submittedAt: now.toISOString(),
    confirmedBy: null,
    confirmedAt: null,
  };

  state.reports.unshift(report);
  store.billingCycle.status = 'submitted';
  store.billingCycle.lastReportId = report.id;
  return report;
}

export function confirmPaymentReport(state, reportId, payrollUser, now = new Date()) {
  const report = state.reports.find((r) => r.id === reportId);
  if (!report) throw new Error('Reporte no encontrado');

  report.status = 'confirmed';
  report.confirmedBy = payrollUser;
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

export function evaluateStoreAccess(store, scheduleOpen = true, now = new Date()) {
  const ov = store?.adminOverride || { mode: 'none', until: null };
  const overrideActive = ov.mode !== 'none' && (!ov.until || now < new Date(ov.until));

  if (overrideActive && ov.mode === 'force_closed') {
    return { open: false, reason: 'ADMIN_LOCK', until: ov.until };
  }

  const bill = store?.billingCycle;
  if (bill && bill.required && bill.status !== 'confirmed') {
    if (now.getTime() > new Date(bill.graceUntil).getTime()) {
      return { open: false, reason: 'PAYMENT_OVERDUE', dueAt: bill.dueAt, graceUntil: bill.graceUntil };
    }
  }

  if (overrideActive && ov.mode === 'force_open') {
    return { open: true, reason: 'ADMIN_OPEN', until: ov.until };
  }

  return { open: Boolean(scheduleOpen), reason: 'SCHEDULE' };
}
