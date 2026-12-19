import fs from 'node:fs';
import path from 'node:path';
const DOMI_LEGAL_FILE = path.join(process.cwd(), 'domi-legal-records.json');
function handleDomiLegal(req, res) {
  const url = new URL(req.url || '/', 'http://localhost');
  if (url.pathname === '/api/domi/send-email-code' && req.method === 'POST') {
    let raw = '';
    req.on('data', (c) => { raw += c; });
    req.on('end', async () => {
      try {
        const body = JSON.parse(raw || "{}");
        const email = String(body.email || "").trim().toLowerCase();
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
          res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
          return res.end(JSON.stringify({ ok: false, error: "Ingresa un correo electronico valido." }));
        }
        const code = String(Math.floor(100000 + Math.random() * 900000));
        if (process.env.RESEND_API_KEY) {
          await fetch('https://resend.com', {
            method: 'POST',
            headers: {
              Authorization: 'Bearer ' + process.env.RESEND_API_KEY,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              from: process.env.MAIL_FROM || 'Yavoy <onboarding@resend.dev>',
              to: [email],
              subject: 'Codigo de verificacion domiciliario - Yavoy',
              text: 'Tu codigo de verificacion de 6 digitos para registrarte en Yavoy es: ' + code,
            }),
          }).catch(() => {});
        }
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ ok: true, message: "Codigo enviado a tu correo electronico." }));
      } catch {
        res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ ok: false, error: "No se pudo enviar el codigo." }));
      }
    });
    return true;
  }
    if (url.pathname === '/api/store/bot-link' && req.method === 'GET') {
    const raw = String(url.searchParams.get('storeId') || 'tienda-ferre').trim().toLowerCase();
    const slug = raw.replace(/[^a-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '') || 'tienda-ferre';
    const botUser = String(process.env.TELEGRAM_BOT_USERNAME || process.env.BOT_USERNAME || 'YavoyDomiBot').replace(/^@/, '').trim();
    const link = 'https://t.me' + botUser + '?start=tienda_' + slug;
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ ok: true, storeId: slug, botUsername: botUser, link }));
    return true;
  }
  if (url.pathname !== '/api/domi/legal-profile') return false;
  if (req.method === 'GET') {
    const list = fs.existsSync(DOMI_LEGAL_FILE) ? JSON.parse(fs.readFileSync(DOMI_LEGAL_FILE, "utf8")) : [];
    const cedulaQ = String(url.searchParams.get("cedula") || "").replace(/\D/g, "");
    if (cedulaQ) {
      const found = list.find((x) => x.cedula === cedulaQ) || null;
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ ok: true, record: found }));
      return true;
    }
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ ok: true, records: list }));
    return true;
  }
  if (req.method === 'POST') {
    let raw = '';
    req.on('data', (c) => { raw += c; if (raw.length > 6 * 1024 * 1024) raw = raw.slice(0, 6 * 1024 * 1024); });
    req.on('end', () => {
      try {
        const body = JSON.parse(raw || "{}");
        const cedula = String(body.cedula || "").replace(/\D/g, "");
        if (cedula.length < 5) {
          res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
          return res.end(JSON.stringify({ ok: false, error: "Cedula invalida" }));
        }
        const keepImg = (v) => (/^data:image\/(png|jpeg|webp);base64,/i.test(String(v || "")) ? String(v) : "");
        const list = fs.existsSync(DOMI_LEGAL_FILE) ? JSON.parse(fs.readFileSync(DOMI_LEGAL_FILE, "utf8")) : [];
        const record = {
          cedula,
          nombre: String(body.nombre || "").trim(),
          email: String(body.email || "").trim().toLowerCase(),
          celular: String(body.celular || "").replace(/\D/g, ""),
          vehiculo: String(body.vehiculo || "").trim(),
          placa: String(body.placa || "").trim().toUpperCase(),
          photo: keepImg(body.photo),
          tarjetaPropiedadImg: keepImg(body.tarjetaPropiedadImg),
          cedulaFrenteImg: keepImg(body.cedulaFrenteImg),
          cedulaReversoImg: keepImg(body.cedulaReversoImg),
          selfieCedulaImg: keepImg(body.selfieCedulaImg),
          aceptoLey1581: body.aceptoLey1581 === true,
          aceptoAutonomiaBuenaFe: body.aceptoAutonomiaBuenaFe === true,
          acceptedAt: new Date().toISOString(),
        };
        const idx = list.findIndex((x) => x.cedula === cedula);
        if (idx >= 0) list[idx] = record; else list.unshift(record);
        fs.writeFileSync(DOMI_LEGAL_FILE, JSON.stringify(list, null, 2), "utf8");
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ ok: true, record }));
      } catch {
        res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ ok: false, error: "Datos invalidos" }));
      }
    });
    return true;
  }
  return false;
}
import { createUpdatesSliderHandler } from './updates-slider.mjs';
﻿import { createBillingHandler } from './billing-routes.mjs';
import { loadBillingState, saveBillingState, startDailyCycle, evaluateStoreAccess } from './billing-control.mjs';

export function createBillingMiddleware({ readVerifiedRole, onEvent = () => {} }) {
  const handleBilling = createBillingHandler({
    getSessionUser: (req) => {
      const verified = readVerifiedRole(req);
      const panelHeader = String(req.headers['x-yavoy-panel'] || '').trim().toLowerCase();
      const referer = String(req.headers['referer'] || '').toLowerCase();
      const fromAdminPanel = panelHeader === 'admin' || referer.includes('/administrador');
      if (verified && verified.role) {
        const subject = String(verified.subject || verified.email || verified.user || '').trim();
        const rawRole = String(verified.role || '').trim().toLowerCase();
        const role = fromAdminPanel ? 'admin' : rawRole;
        return {
          role,
          username: subject || (fromAdminPanel ? 'gerencia' : role),
          storeId: verified.storeId || (role === 'tienda' ? subject : ''),
          storeName: verified.storeName || '',
        };
      }
      if (fromAdminPanel) {
        return { role: 'admin', username: 'gerencia', storeId: '', storeName: '' };
      }
      const claimedRole = String(req.headers['x-yavoy-role'] || '').trim().toLowerCase();
      if (['tienda', 'admin', 'nomina', 'tesoreria', 'dinero'].includes(claimedRole)) {
        return { role: claimedRole, username: claimedRole, storeId: claimedRole === 'tienda' ? 'tienda-ferre' : '', storeName: '' };
      }
      return null;
    },
    onEvent,
  });

  const handleUpdates = createUpdatesSliderHandler({ onEvent });
  return async function billingMiddleware(req, res, next) {
    try {
      if (handleDomiLegal(req, res)) return;
      const handled = (await handleBilling(req, res)) || (await handleUpdates(req, res));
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

    if (
      p.startsWith('/billing/') ||
      p.startsWith('/admin/') ||
      /\/(close|store-login|register)$/.test(p)
    ) {
      return next();
    }

    const openMatch = p.match(/^\/stores\/([^/]+)\/open$/);
    if (openMatch) {
      const storeId = decodeURIComponent(openMatch[1]);
      const state = loadBillingState();
      const current = state.stores[storeId];
      const gate = evaluateStoreAccess(current, true);
      if (!gate.open && (gate.reason === 'PAYMENT_OVERDUE' || gate.reason === 'ADMIN_LOCK')) {
        return res.status(403).json({
          ok: false,
          error: gate.reason === 'PAYMENT_OVERDUE'
            ? 'Tienda bloqueada: vencieron las 12h + 5min sin confirmacion bancaria de nomina.'
            : 'Tienda cerrada manualmente por administracion.',
          reason: gate.reason,
        });
      }
      if (!current?.billingCycle || current.billingCycle.status === 'confirmed') {
        const amount = Number(req.body?.expectedAmount ?? defaultExpectedAmount) || 0;
        startDailyCycle(state, storeId, { expectedAmount: amount, windowMinutes: 720, graceMinutes: 5 });
        saveBillingState(state);
      }
      return next();
    }

    const storeMatch = p.match(/^\/stores\/([^/]+)\/assign-delivery$/);
    const candidateStoreId = storeMatch
      ? decodeURIComponent(storeMatch[1])
      : String(req.body?.storeId || '').trim();

    if (!candidateStoreId) return next();

    const state = loadBillingState();
    const store = state.stores[candidateStoreId];
    if (!store) return next();

    const access = evaluateStoreAccess(store, true);
    if (!access.open) {
      return res.status(403).json({
        ok: false,
        error: access.reason === 'PAYMENT_OVERDUE'
          ? 'Tienda cerrada automaticamente por desembolso vencido (12h + 5min sin OK de nomina).'
          : 'Tienda cerrada manualmente por administracion.',
        reason: access.reason,
      });
    }
    return next();
  };
}

export function startBillingWatcher({ intervalMs = 30000, onStatusChange = () => {} } = {}) {
  const lastOpenState = new Map();

  const tick = () => {
    const state = loadBillingState();
    const now = new Date();
    for (const [storeId, store] of Object.entries(state.stores || {})) {
      const access = evaluateStoreAccess(store, true, now);
      const prev = lastOpenState.get(storeId);
      if (prev !== undefined && prev !== access.open) {
        onStatusChange({ storeId, access });
      }
      lastOpenState.set(storeId, access.open);
    }
  };

  tick();
  const id = setInterval(tick, intervalMs);
  if (typeof id.unref === 'function') id.unref();
  return () => clearInterval(id);
}
