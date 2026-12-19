const BANKS = [
  'Bancolombia',
  'Nequi',
  'Daviplata',
  'Banco de Bogotá',
  'Davivienda',
  'BBVA',
  'Otro',
];

function esc(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function labelStatus(status) {
  if (status === 'confirmed') return 'Confirmado';
  if (status === 'submitted' || status === 'pending') return 'Por confirmar';
  return status || 'Por confirmar';
}

function fmtCop(value) {
  return '$' + (Number(value) || 0).toLocaleString('es-CO') + ' COP';
}

function fmtCountdown(graceUntilIso) {
  if (!graceUntilIso) return 'Sin ciclo activo';
  const diff = new Date(graceUntilIso).getTime() - Date.now();
  if (diff <= 0) return 'Plazo vencido (tienda cerrada)';
  const totalSec = Math.floor(diff / 1000);
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  return h + 'h ' + String(m).padStart(2, '0') + 'm ' + String(s).padStart(2, '0') + 's';
}

function injectStyles() {
  if (document.getElementById('yv-billing-styles')) return;
  const style = document.createElement('style');
  style.id = 'yv-billing-styles';
  style.textContent = [
    '.yv-bill-box { font-family: system-ui, sans-serif; border: 1px solid #d7dce3; border-radius: 12px; padding: 16px; background: #fff; color: #18202c; max-width: 680px; }',
    '.yv-bill-box h3 { margin: 0; font-size: 16px; }',
    '.yv-bill-head { display: flex; align-items: center; gap: 12px; margin-bottom: 12px; }',
    '.yv-bill-mascot { width: 68px; height: 68px; object-fit: contain; background: transparent; border: 0; border-radius: 0; filter: drop-shadow(0 10px 10px rgba(15,23,42,.34)); animation: yvMascotFloat 2.6s ease-in-out infinite; flex-shrink: 0; }',
    '@keyframes yvMascotFloat { 0%, 100% { transform: translateY(0px) rotate(-1.5deg); } 50% { transform: translateY(-6px) rotate(1.5deg); } }',
    '.yv-bill-row { display: flex; gap: 8px; flex-wrap: wrap; margin-bottom: 10px; align-items: center; }',
    '.yv-bill-box input, .yv-bill-box select { padding: 8px 10px; border: 1px solid #b8c2cf; border-radius: 8px; font-size: 14px; }',
    '.yv-bill-box button { padding: 8px 14px; border: 0; border-radius: 8px; background: #116149; color: #fff; font-weight: 600; cursor: pointer; }',
    '.yv-bill-box button.sec { background: #334155; }',
    '.yv-bill-alert { padding: 10px 12px; border-radius: 8px; background: #fff4e5; border: 1px solid #f5c26b; margin-bottom: 12px; font-size: 14px; }',
    '.yv-bill-ok { background: #e8f7f0; border-color: #7cc9a6; }',
    '.yv-bill-card { border: 1px solid #e2e8f0; border-radius: 10px; padding: 12px; margin-bottom: 10px; }',
    '.yv-bill-pin { font-size: 20px; font-weight: 800; letter-spacing: 3px; color: #0f172a; }',
    '.yv-bill-msg { font-size: 13px; margin-top: 8px; color: #0f5132; min-height: 18px; }',
  ].join('\n');
  document.head.appendChild(style);
}
export function mountBillingPanel(container, { role, storeId = '', headers = {} }) {
  injectStyles();
  const rawRole = String(role || '').toLowerCase();
  const normalizedRole = ['tesoreria', 'dinero'].includes(rawRole) ? 'nomina' : rawRole;
  const reqHeaders = {
    'Content-Type': 'application/json',
    'x-yavoy-role': normalizedRole,
    ...headers,
  };

  const api = async (path, options = {}) => {
    const res = await fetch(path, {
      ...options,
      headers: { ...reqHeaders, ...(options.headers || {}) },
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || ('Error ' + res.status));
    return data;
  };

  let timer = null;
  let noticeTimer = null;
  let lastNotice = '';
  const stopTimer = () => {
    if (timer) { clearInterval(timer); timer = null; }
    if (noticeTimer) { clearTimeout(noticeTimer); noticeTimer = null; }
  };

  if (normalizedRole === 'admin') {
    container.innerHTML = [
      '<div class="yv-bill-box">',
      '<div class="yv-bill-head"><img class="yv-bill-mascot" src="/soporte.png" alt="Soporte Yavoy" /><h3>Control administrativo de apertura, cierre y ciclo diario</h3></div>',
      '<div class="yv-bill-row">',
      '<input id="yv-adm-store" placeholder="ID tienda (ej. tienda-ferre)" value="' + esc(storeId) + '" />',
      '<select id="yv-adm-mode">',
      '<option value="none">Normal (segun horario)</option>',
      '<option value="force_open">Abrir manualmente</option>',
      '<option value="force_closed">Cerrar manualmente</option>',
      '</select>',
      '</div>',
      '<div class="yv-bill-row">',
      '<input id="yv-adm-amount" type="number" min="1" value="1" placeholder="Cantidad" />',
      '<select id="yv-adm-unit">',
      '<option value="minutos">Minutos</option>',
      '<option value="horas">Horas</option>',
      '<option value="dias">Dias</option>',
      '<option value="semanas">Semanas</option>',
      '<option value="meses">Meses</option>',
      '<option value="permanente">Permanente</option>',
      '</select>',
      '<button id="yv-adm-save" type="button">Guardar regla</button>',
      '</div>',
      '<hr />',
      '<div class="yv-bill-row">',
      '<input id="yv-adm-expected" type="number" min="0" value="85000" placeholder="Desembolso dia anterior (COP)" />',
      '<button id="yv-adm-cycle" class="sec" type="button">Iniciar ciclo 12h + 5min</button>',
      '</div>',
      '<div id="yv-adm-msg" class="yv-bill-msg"></div>',
      '</div>',
    ].join('\n');

    const msg = container.querySelector('#yv-adm-msg');
    container.querySelector('#yv-adm-save').onclick = async () => {
      try {
        const res = await api('/api/billing/admin/override', {
          method: 'POST',
          body: JSON.stringify({
            storeId: container.querySelector('#yv-adm-store').value.trim(),
            mode: container.querySelector('#yv-adm-mode').value,
            amount: Number(container.querySelector('#yv-adm-amount').value || 0),
            unit: container.querySelector('#yv-adm-unit').value,
          }),
        });
        msg.textContent = res.adminOverride.until
          ? 'Regla aplicada hasta ' + new Date(res.adminOverride.until).toLocaleString('es-CO')
          : 'Regla aplicada (' + res.adminOverride.mode + ', permanente)';
      } catch (e) {
        msg.textContent = e.message;
      }
    };

    container.querySelector('#yv-adm-cycle').onclick = async () => {
      try {
        const res = await api('/api/billing/admin/cycle', {
          method: 'POST',
          body: JSON.stringify({
            storeId: container.querySelector('#yv-adm-store').value.trim(),
            expectedAmount: Number(container.querySelector('#yv-adm-expected').value || 0),
            windowMinutes: 720,
            graceMinutes: 5,
          }),
        });
        msg.textContent = 'Ciclo iniciado. Cierre automatico: ' + new Date(res.cycle.graceUntil).toLocaleString('es-CO');
      } catch (e) {
        msg.textContent = e.message;
      }
    };

    const accWrap = document.createElement('div');
    accWrap.style.marginTop = '12px';
    accWrap.innerHTML = [
      '<hr />',
      '<div style="font-size:13px;font-weight:700;margin-bottom:6px;">Cuentas para recibir transferencias (una por linea: Banco | Numero | Llave | Titular)</div>',
      '<textarea id="yv-adm-accounts" rows="4" style="width:100%;box-sizing:border-box;padding:8px;border:1px solid #b8c2cf;border-radius:8px;font-size:13px;"></textarea>',
      '<div class="yv-bill-row" style="margin-top:6px;"><button id="yv-adm-save-acc" class="sec" type="button">Guardar cuentas bancarias</button></div>',
    ].join('\n');
    container.querySelector('.yv-bill-box').appendChild(accWrap);

    const accArea = accWrap.querySelector('#yv-adm-accounts');
    api('/api/billing/accounts').then((d) => {
      const list = Array.isArray(d.accounts) ? d.accounts : [];
      accArea.value = list.map((a) => [a.bank, a.account, a.key, a.holder].join(' | ')).join('\n');
    }).catch(() => {});

    accWrap.querySelector('#yv-adm-save-acc').onclick = async () => {
      try {
        const parsed = accArea.value.split(/\r?\n/).map((line) => line.trim()).filter(Boolean).map((line) => {
          const parts = line.split('|').map((p) => p.trim());
          return { bank: parts[0] || '', account: parts[1] || '', key: parts[2] || '', holder: parts[3] || '' };
        });
        await api('/api/billing/admin/accounts', { method: 'POST', body: JSON.stringify({ accounts: parsed }) });
        msg.textContent = 'Cuentas bancarias actualizadas.';
      } catch (e) {
        msg.textContent = e.message;
      }
    };
    return stopTimer;
  }

  if (normalizedRole === 'tienda') {
    const renderStoreForm = (cycle, accounts = [], errText = '') => {
      if (timer) { clearInterval(timer); timer = null; }
      const confirmed = cycle && cycle.status === 'confirmed';
      const cycleLocked = Boolean(confirmed && Date.now() < new Date(cycle.graceUntil).getTime());
      const activeAccounts = (Array.isArray(accounts) ? accounts : []).filter((a) => a.account || a.key);
      const accountsHtml = activeAccounts.length
        ? '<div class="yv-bill-card" style="background:#f8fafc;font-size:13px;"><strong>Cuentas habilitadas para transferir:</strong><br/>' +
          activeAccounts.map((a) =>
            '<strong>' + esc(a.bank) + ':</strong> ' + esc(a.account || '-') +
            (a.key ? ' · Llave: <strong>' + esc(a.key) + '</strong>' : '') +
            (a.holder ? ' (' + esc(a.holder) + ')' : '')
          ).join('<br/>') + '</div>'
        : '';
      const alertHtml = cycle
        ? 'Monto dia anterior: <strong>' + fmtCop(cycle.expectedAmount) + '</strong> · Estado: <strong>' + esc(labelStatus(cycle.status)) + '</strong><br/>Tiempo restante (12h + 5m gracia): <strong id="yv-tnd-timer">' + fmtCountdown(cycle.graceUntil) + '</strong>'
        : 'Sin ciclo diario pendiente en este momento.';
      const bankOptions = BANKS.map((b) => '<option value="' + esc(b) + '">' + esc(b) + '</option>').join('');

      container.innerHTML = [
        '<div class="yv-bill-box">',
        '<div class="yv-bill-head"><img class="yv-bill-mascot" src="/soporte.png" alt="Soporte Yavoy" /><div><h3>Desembolso diario de la tienda</h3><div style="font-size:12px;color:#475569;">Soporte Yavoy · Verifica tu banco y envia las ultimas 4 cifras</div></div></div>',
        '<div class="yv-bill-alert ' + (confirmed ? 'yv-bill-ok' : '') + '">' + alertHtml + '</div>',
        accountsHtml,
        cycleLocked ? '<div class="yv-bill-alert yv-bill-ok">Este ciclo ya fue aprobado por administracion. No necesitas volver a girar hasta que se cumpla el ciclo.</div>' : '',
        '<div class="yv-bill-row">',
        '<input id="yv-tnd-name" placeholder="Escribe el nombre de tu tienda (ej: Tienda Ferre)" value="" />',
        '<select id="yv-tnd-bank">' + bankOptions + '</select>',
        '<input id="yv-tnd-last4" maxlength="4" inputmode="numeric" placeholder="Ultimas 4 cifras" />',
        '<button id="yv-tnd-send" type="button"' + (cycleLocked ? ' disabled style="opacity:.55;cursor:not-allowed;"' : '') + '>' + (cycleLocked ? 'Ciclo ya aprobado' : 'Enviar a nomina') + '</button>',
        '</div>',
        '<div id="yv-tnd-msg" class="yv-bill-msg">' + esc(errText || lastNotice) + '</div>',
        '</div>',
      ].join('\n');

      if (cycle) {
        timer = setInterval(() => {
          const el = container.querySelector('#yv-tnd-timer');
          if (el) el.textContent = fmtCountdown(cycle.graceUntil);
        }, 1000);
      }

      container.querySelector('#yv-tnd-send').onclick = async () => {
        const msg = container.querySelector('#yv-tnd-msg');
        try {
          const res = await api('/api/billing/store/report', {
            method: 'POST',
            body: JSON.stringify({
              storeId,
              storeName: container.querySelector('#yv-tnd-name').value.trim(),
              bank: container.querySelector('#yv-tnd-bank').value,
              last4: container.querySelector('#yv-tnd-last4').value.trim(),
            }),
          });
          lastNotice = 'Enviado (' + res.report.id + '). Sigue por confirmar hasta que nomina apruebe en banco.';
          if (noticeTimer) clearTimeout(noticeTimer);
          noticeTimer = setTimeout(() => {
            lastNotice = '';
            const el = container.querySelector('#yv-tnd-msg');
            if (el) el.textContent = '';
          }, 10000);
          loadStoreView();
        } catch (e) {
          msg.textContent = e.message;
        }
      };
    };

    const loadStoreView = () => {
      api('/api/billing/store/status?storeId=' + encodeURIComponent(storeId))
        .then((data) => renderStoreForm(data.billingCycle, data.paymentAccounts || []))
        .catch((e) => renderStoreForm(null, [], e.message));
    };

    loadStoreView();
    return stopTimer;
  }
  if (normalizedRole === 'nomina') {
    const loadPayrollView = async () => {
      const data = await api('/api/billing/reports');
      const cards = data.reports.length
        ? data.reports.map((r) => {
            const actionHtml = r.status !== 'confirmed'
              ? '<button type="button" data-confirm="' + esc(r.id) + '">Confirmar recibido (OK)</button>'
              : '<span>Confirmado por ' + esc(r.confirmedBy || 'nomina') + '</span>';
            return [
              '<div class="yv-bill-card">',
              '<div><strong>' + esc(r.storeName) + '</strong> (' + esc(r.id) + ') · Banco: <strong>' + esc(r.bank) + '</strong></div>',
              '<div>Monto: <strong>' + fmtCop(r.expectedAmount) + '</strong> · Ultimas 4 cifras: <span class="yv-bill-pin">' + esc(r.last4) + '</span></div>',
              '<div>Estado: <strong>' + esc(labelStatus(r.status)) + '</strong></div>',
              '<div class="yv-bill-row" style="margin-top:8px;">',
              '<button type="button" class="sec" data-pdf="' + esc(r.id) + '">Ver formulario PDF</button>',
              actionHtml,
              '</div>',
              '</div>',
            ].join('\n');
          }).join('\n')
        : '<p>No hay reportes de desembolso todavia.</p>';

      container.innerHTML = [
        '<div class="yv-bill-box">',
        '<div class="yv-bill-head"><img class="yv-bill-mascot" src="/soporte.png" alt="Soporte Yavoy" /><h3>Verificacion bancaria - Nomina y dinero</h3></div>',
        '<div class="yv-bill-row">',
        '<button id="yv-nom-refresh" class="sec" type="button">Actualizar lista</button>',
        '</div>',
        cards,
        '</div>',
      ].join('\n');

      container.querySelector('#yv-nom-refresh').onclick = () => loadPayrollView();
      container.querySelectorAll('[data-pdf]').forEach((btn) => {
        btn.onclick = async () => {
          const res = await fetch('/api/billing/reports/' + encodeURIComponent(btn.dataset.pdf) + '/pdf', { headers: reqHeaders });
          if (!res.ok) return alert('No se pudo abrir el PDF (' + res.status + ')');
          const blobUrl = URL.createObjectURL(await res.blob());
          window.open(blobUrl, '_blank', 'noopener');
          setTimeout(() => URL.revokeObjectURL(blobUrl), 60000);
        };
      });
      container.querySelectorAll('[data-confirm]').forEach((btn) => {
        btn.onclick = async () => {
          await api('/api/billing/reports/' + encodeURIComponent(btn.dataset.confirm) + '/confirm', {
            method: 'POST',
          });
          loadPayrollView();
        };
      });
    };

    loadPayrollView().catch((e) => {
      container.innerHTML = '<div class="yv-bill-box">' + esc(e.message) + '</div>';
    });
    return stopTimer;
  }

  container.innerHTML = '';
  return stopTimer;
}
