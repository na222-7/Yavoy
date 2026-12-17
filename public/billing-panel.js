const BANKS = ['Bancolombia', 'Nequi', 'Daviplata', 'Banco de Bogotá', 'Davivienda', 'BBVA', 'Otro'];

function esc(v) {
  return String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function labelStatus(s) {
  if (s === 'confirmed') return 'Confirmado';
  if (s === 'submitted' || s === 'pending') return 'Por confirmar';
  return s || 'Por confirmar';
}

function fmtCop(v) {
  return '$' + (Number(v) || 0).toLocaleString('es-CO') + ' COP';
}

function fmtCountdown(iso) {
  if (!iso) return 'Sin ciclo activo';
  const diff = new Date(iso).getTime() - Date.now();
  if (diff <= 0) return 'Plazo vencido (tienda cerrada)';
  const sec = Math.floor(diff / 1000);
  return Math.floor(sec / 3600) + 'h ' + String(Math.floor((sec % 3600) / 60)).padStart(2, '0') + 'm ' + String(sec % 60).padStart(2, '0') + 's';
}

function injectStyles() {
  if (document.getElementById('yv-billing-styles')) return;
  const st = document.createElement('style');
  st.id = 'yv-billing-styles';
  st.textContent = [
    '.yv-bill-box { font-family: system-ui, sans-serif; border: 1px solid #d7dce3; border-radius: 12px; padding: 16px; background: #fff; color: #18202c; max-width: 680px; }',
    '.yv-bill-box h3 { margin: 0; font-size: 16px; }',
    '.yv-bill-head { display: flex; align-items: center; gap: 12px; margin-bottom: 12px; }',
    '.yv-bill-mascot { width: 68px; height: 68px; object-fit: contain; background: transparent; border: 0; filter: drop-shadow(0 10px 10px rgba(15,23,42,.34)); animation: yvMascotFloat 2.6s ease-in-out infinite; flex-shrink: 0; }',
    '@keyframes yvMascotFloat { 0%, 100% { transform: translateY(0px) rotate(-1.5deg); } 50% { transform: translateY(-6px) rotate(1.5deg); } }',
    '.yv-bill-row { display: flex; gap: 8px; flex-wrap: wrap; margin-bottom: 10px; align-items: center; }',
    '.yv-bill-box input, .yv-bill-box select, .yv-bill-box textarea { padding: 8px 10px; border: 1px solid #b8c2cf; border-radius: 8px; font-size: 14px; }',
    '.yv-bill-box button { padding: 8px 14px; border: 0; border-radius: 8px; background: #116149; color: #fff; font-weight: 600; cursor: pointer; }',
    '.yv-bill-box button.sec { background: #334155; }',
    '.yv-bill-alert { padding: 10px 12px; border-radius: 8px; background: #fff4e5; border: 1px solid #f5c26b; margin-bottom: 12px; font-size: 14px; }',
    '.yv-bill-ok { background: #e8f7f0; border-color: #7cc9a6; }',
    '.yv-bill-card { border: 1px solid #e2e8f0; border-radius: 10px; padding: 12px; margin-bottom: 10px; }',
    '.yv-bill-pin { font-size: 20px; font-weight: 800; letter-spacing: 3px; color: #0f172a; }',
    '.yv-bill-msg { font-size: 13px; margin-top: 8px; color: #0f5132; min-height: 18px; }',
  ].join('\n');
  document.head.appendChild(st);
}
export function mountBillingPanel(container, { role, storeId = '', headers = {} }) {
  injectStyles();
  const raw = String(role || '').toLowerCase();
  const norm = ['tesoreria', 'dinero'].includes(raw) ? 'nomina' : raw;
  const reqHeaders = { 'Content-Type': 'application/json', 'x-yavoy-role': norm, ...headers };
  const api = async (p, opt = {}) => {
    const r = await fetch(p, { ...opt, headers: { ...reqHeaders, ...(opt.headers || {}) } });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.error || ('Error ' + r.status));
    return d;
  };
  let timer = null, noticeTimer = null, lastNotice = '';
  const stop = () => { if (timer) clearInterval(timer); if (noticeTimer) clearTimeout(noticeTimer); };

  if (norm === 'admin') {
    container.innerHTML = [
      '<div class="yv-bill-box">',
      '<div class="yv-bill-head"><img class="yv-bill-mascot" src="/soporte.png" alt="Soporte Yavoy" /><h3>Control administrativo, ciclo y cuentas</h3></div>',
      '<div class="yv-bill-row"><input id="yv-adm-store" placeholder="ID tienda" value="' + esc(storeId) + '" /><select id="yv-adm-mode"><option value="none">Normal</option><option value="force_open">Abrir manualmente</option><option value="force_closed">Cerrar manualmente</option></select></div>',
      '<div class="yv-bill-row"><input id="yv-adm-amount" type="number" min="1" value="1" /><select id="yv-adm-unit"><option value="minutos">Minutos</option><option value="horas">Horas</option><option value="dias">Dias</option><option value="semanas">Semanas</option><option value="meses">Meses</option><option value="permanente">Permanente</option></select><button id="yv-adm-save" type="button">Guardar regla</button></div>',
      '<div class="yv-bill-row"><input id="yv-adm-expected" type="number" min="0" value="85000" /><button id="yv-adm-cycle" class="sec" type="button">Iniciar ciclo 12h + 5min</button></div>',
      '<textarea id="yv-adm-accounts" rows="3" style="width:100%;box-sizing:border-box;" placeholder="Banco | Numero | Llave | Titular"></textarea>',
      '<div class="yv-bill-row" style="margin-top:6px;"><button id="yv-adm-save-acc" class="sec" type="button">Guardar cuentas bancarias</button></div>',
      '<div id="yv-adm-msg" class="yv-bill-msg"></div></div>',
    ].join('\n');
    const msg = container.querySelector('#yv-adm-msg');
    const area = container.querySelector('#yv-adm-accounts');
    api('/api/billing/accounts').then((d) => {
      area.value = (d.accounts || []).map((a) => [a.bank, a.account, a.key, a.holder].join(' | ')).join('\n');
    }).catch(() => {});
    container.querySelector('#yv-adm-save').onclick = async () => {
      try {
        const res = await api('/api/billing/admin/override', { method: 'POST', body: JSON.stringify({ storeId: container.querySelector('#yv-adm-store').value.trim(), mode: container.querySelector('#yv-adm-mode').value, amount: Number(container.querySelector('#yv-adm-amount').value || 0), unit: container.querySelector('#yv-adm-unit').value }) });
        msg.textContent = res.adminOverride.until ? 'Regla hasta ' + new Date(res.adminOverride.until).toLocaleString('es-CO') : 'Regla permanente aplicada';
      } catch (e) { msg.textContent = e.message; }
    };
    container.querySelector('#yv-adm-cycle').onclick = async () => {
      try {
        const res = await api('/api/billing/admin/cycle', { method: 'POST', body: JSON.stringify({ storeId: container.querySelector('#yv-adm-store').value.trim(), expectedAmount: Number(container.querySelector('#yv-adm-expected').value || 0), windowMinutes: 720, graceMinutes: 5 }) });
        msg.textContent = 'Ciclo iniciado hasta ' + new Date(res.cycle.graceUntil).toLocaleString('es-CO');
      } catch (e) { msg.textContent = e.message; }
    };
    container.querySelector('#yv-adm-save-acc').onclick = async () => {
      try {
        const accounts = area.value.split(/\r?\n/).map((l) => l.trim()).filter(Boolean).map((l) => { const p = l.split('|').map((x) => x.trim()); return { bank: p[0] || '', account: p[1] || '', key: p[2] || '', holder: p[3] || '' }; });
        await api('/api/billing/admin/accounts', { method: 'POST', body: JSON.stringify({ accounts }) });
        msg.textContent = 'Cuentas bancarias actualizadas.';
      } catch (e) { msg.textContent = e.message; }
    };
    return stop;
  }
  if (norm === 'tienda') {
    const draw = (cycle, accounts = [], err = '') => {
      if (timer) clearInterval(timer);
      const ok = cycle && cycle.status === 'confirmed';
      const locked = Boolean(ok && Date.now() < new Date(cycle.graceUntil).getTime());
      const accs = (accounts || []).filter((a) => a.account || a.key);
      const accHtml = accs.length ? '<div class="yv-bill-card" style="background:#f8fafc;font-size:13px;"><strong>Cuentas para transferir:</strong><br/>' + accs.map((a) => '<strong>' + esc(a.bank) + ':</strong> ' + esc(a.account || '-') + (a.key ? ' · Llave: <strong>' + esc(a.key) + '</strong>' : '')).join('<br/>') + '</div>' : '';
      const alert = cycle ? 'Monto: <strong>' + fmtCop(cycle.expectedAmount) + '</strong> · Estado: <strong>' + esc(labelStatus(cycle.status)) + '</strong><br/>Restante: <strong id="yv-tnd-timer">' + fmtCountdown(cycle.graceUntil) + '</strong>' : 'Sin ciclo pendiente.';
      container.innerHTML = [
        '<div class="yv-bill-box"><div class="yv-bill-head"><img class="yv-bill-mascot" src="/soporte.png" alt="Soporte Yavoy" /><h3>Desembolso diario de la tienda</h3></div>',
        '<div class="yv-bill-alert ' + (ok ? 'yv-bill-ok' : '') + '">' + alert + '</div>', accHtml,
        locked ? '<div class="yv-bill-alert yv-bill-ok">Este ciclo ya fue aprobado por administracion.</div>' : '',
        '<div class="yv-bill-row"><input id="yv-tnd-name" placeholder="Escribe el nombre de tu tienda (ej: Tienda Ferre)" value="" /><select id="yv-tnd-bank">' + BANKS.map((b) => '<option value="' + esc(b) + '">' + esc(b) + '</option>').join('') + '</select><input id="yv-tnd-last4" maxlength="4" inputmode="numeric" placeholder="Ultimas 4 cifras" /><button id="yv-tnd-send" type="button"' + (locked ? ' disabled style="opacity:.55;"' : '') + '>' + (locked ? 'Ciclo ya aprobado' : 'Enviar a nomina') + '</button></div>',
        '<div id="yv-tnd-msg" class="yv-bill-msg">' + esc(err || lastNotice) + '</div></div>',
      ].join('\n');
      if (cycle) timer = setInterval(() => { const el = container.querySelector('#yv-tnd-timer'); if (el) el.textContent = fmtCountdown(cycle.graceUntil); }, 1000);
      container.querySelector('#yv-tnd-send').onclick = async () => {
        try {
          const res = await api('/api/billing/store/report', { method: 'POST', body: JSON.stringify({ storeId, storeName: container.querySelector('#yv-tnd-name').value.trim(), bank: container.querySelector('#yv-tnd-bank').value, last4: container.querySelector('#yv-tnd-last4').value.trim() }) });
          lastNotice = 'Enviado (' + res.report.id + '). Por confirmar por nomina.';
          if (noticeTimer) clearTimeout(noticeTimer);
          noticeTimer = setTimeout(() => { lastNotice = ''; const el = container.querySelector('#yv-tnd-msg'); if (el) el.textContent = ''; }, 10000);
          load();
        } catch (e) { container.querySelector('#yv-tnd-msg').textContent = e.message; }
      };
    };
    const load = () => api('/api/billing/store/status?storeId=' + encodeURIComponent(storeId)).then((d) => draw(d.billingCycle, d.paymentAccounts)).catch((e) => draw(null, [], e.message));
    load();
    return stop;
  }
  if (norm === 'nomina') {
    const load = async () => {
      const d = await api('/api/billing/reports');
      const cards = d.reports.length ? d.reports.map((r) => '<div class="yv-bill-card"><strong>' + esc(r.storeName) + '</strong> (' + esc(r.id) + ') · ' + esc(r.bank) + '<br/>Monto: ' + fmtCop(r.expectedAmount) + ' · 4 cifras: <span class="yv-bill-pin">' + esc(r.last4) + '</span> · Estado: <strong>' + esc(labelStatus(r.status)) + '</strong><div class="yv-bill-row" style="margin-top:8px;"><button type="button" class="sec" data-pdf="' + esc(r.id) + '">Ver comprobante</button>' + (r.status !== 'confirmed' ? '<button type="button" data-ok="' + esc(r.id) + '">Confirmar recibido (OK)</button>' : '<span>Confirmado</span>') + '</div></div>').join('') : '<p>Sin reportes todavia.</p>';
      container.innerHTML = '<div class="yv-bill-box"><div class="yv-bill-head"><img class="yv-bill-mascot" src="/soporte.png" alt="Soporte Yavoy" /><h3>Verificacion bancaria - Nomina</h3></div><button id="yv-nom-ref" class="sec" type="button" style="margin-bottom:10px;">Actualizar</button>' + cards + '</div>';
      container.querySelector('#yv-nom-ref').onclick = load;
      container.querySelectorAll('[data-pdf]').forEach((b) => { b.onclick = async () => { const r = await fetch('/api/billing/reports/' + encodeURIComponent(b.dataset.pdf) + '/pdf', { headers: reqHeaders }); if (r.ok) window.open(URL.createObjectURL(await r.blob()), '_blank', 'noopener'); }; });
      container.querySelectorAll('[data-ok]').forEach((b) => { b.onclick = async () => { await api('/api/billing/reports/' + encodeURIComponent(b.dataset.ok) + '/confirm', { method: 'POST' }); load(); }; });
    };
    load().catch((e) => { container.innerHTML = '<div class="yv-bill-box">' + esc(e.message) + '</div>'; });
    return stop;
  }
  container.innerHTML = '';
  return stop;
}
