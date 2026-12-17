import { mountBillingPanel } from './billing-panel.js';
import { startClientUpdatesSlider } from './updates-slider.js';

const isAdmin = location.pathname.includes('administrador');

function readStoreId() {
  const raw = String(localStorage.getItem('yavoy_store') || 'tienda-ferre').trim();
  if (raw.startsWith('{')) {
    try {
      const o = JSON.parse(raw);
      return String(o.storeId || o.id || o.slug || o.name || 'tienda-ferre').trim();
    } catch {}
  }
  return raw.replace(/^"+|"+$/g, '') || 'tienda-ferre';
}

function readRole() {
  if (isAdmin) return 'admin';
  const r = String(localStorage.getItem('yv_locked_role') || '').replace(/^"+|"+$/g, '').trim().toLowerCase();
  if (/admin|gerenc/.test(r)) return 'admin';
  if (/nomin|tesorer|dinero|caja|contab|pagos/.test(r)) return 'nomina';
  if (/tienda|store|owner|propiet|comerc|local/.test(r)) return 'tienda';
  return '';
}

function openBilling(role) {
  const tok = String(localStorage.getItem('yv_role_token') || '').replace(/^"+|"+$/g, '').trim();
  const headers = tok ? { 'x-yavoy-role-token': tok } : {};
  if (isAdmin) headers['x-yavoy-panel'] = 'admin';
  const modal = document.createElement('div');
  modal.style.cssText = 'position:fixed;inset:0;z-index:100000;background:rgba(15,23,42,.6);display:flex;align-items:center;justify-content:center;padding:16px;';
  const wrap = document.createElement('div');
  wrap.style.cssText = 'width:100%;max-width:700px;max-height:90vh;overflow:auto;';
  const close = document.createElement('button');
  close.type = 'button';
  close.textContent = 'Cerrar';
  close.style.cssText = 'margin-bottom:8px;padding:6px 12px;border:0;border-radius:8px;background:#0f172a;color:#fff;cursor:pointer;';
  const host = document.createElement('div');
  const unmount = mountBillingPanel(host, { role, storeId: readStoreId(), headers });
  close.onclick = () => { if (unmount) unmount(); modal.remove(); };
  wrap.append(close, host);
  modal.appendChild(wrap);
  document.body.appendChild(modal);
}
function addFab(id, label, bottom, bg, onClick) {
  if (document.getElementById(id)) return;
  const b = document.createElement('button');
  b.id = id;
  b.type = 'button';
  b.textContent = label;
  b.style.cssText = `position:fixed;right:16px;bottom:${bottom}px;z-index:99999;padding:10px 14px;border:0;border-radius:999px;background:${bg};color:#fff;font-weight:700;cursor:pointer;box-shadow:0 6px 18px rgba(0,0,0,.32);`;
  b.onclick = onClick;
  document.body.appendChild(b);
}

async function openSliderModal() {
  const modal = document.createElement('div');
  modal.style.cssText = 'position:fixed;inset:0;z-index:100001;background:rgba(15,23,42,.68);display:flex;align-items:center;justify-content:center;padding:16px;';
  const box = document.createElement('div');
  box.style.cssText = 'width:100%;max-width:620px;max-height:90vh;overflow:auto;background:#fff;color:#0f172a;border-radius:14px;padding:18px;font-family:system-ui,sans-serif;display:grid;gap:8px;';
  box.innerHTML = '<strong>Slider y estaciones (1280 x 380 px)</strong>' +
    '<select id="yvSldSea"><option value="auto">Automatica</option><option value="invierno">Invierno</option><option value="primavera">Primavera</option><option value="verano">Verano</option><option value="otono">Otono</option></select>' +
    '<input id="yvSldT" placeholder="Titulo (opcional)" /><input id="yvSldS" placeholder="Subtitulo (opcional)" /><input id="yvSldF" type="file" accept="image/*" />' +
    '<div style="display:flex;gap:8px;"><button id="yvSldUp" type="button">Subir slide</button><button id="yvSldCl" type="button">Cerrar</button></div>' +
    '<div id="yvSldMsg"></div><div id="yvSldList" style="display:grid;gap:6px;"></div>';
  modal.appendChild(box);
  document.body.appendChild(modal);
  box.querySelector('#yvSldCl').onclick = () => modal.remove();
  const refresh = async () => {
    const d = await (await fetch('/api/updates/slides', { cache: 'no-store' })).json();
    box.querySelector('#yvSldSea').value = d.season || 'auto';
    box.querySelector('#yvSldList').innerHTML = (d.slides || []).map((s) =>
      '<div style="display:flex;justify-content:space-between;align-items:center;border:1px solid #e2e8f0;padding:6px 8px;border-radius:8px;"><span>' + (s.title || s.id) + '</span><button type="button" data-del="' + s.id + '">Eliminar</button></div>'
    ).join('');
    box.querySelectorAll('[data-del]').forEach((b) => {
      b.onclick = async () => { await fetch('/api/updates/slides/' + encodeURIComponent(b.dataset.del), { method: 'DELETE' }); refresh(); };
    });
  };
  box.querySelector('#yvSldSea').onchange = (e) => fetch('/api/updates/season', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ season: e.target.value }) });
  box.querySelector('#yvSldUp').onclick = () => {
    const f = box.querySelector('#yvSldF').files?.[0];
    if (!f) return;
    const r = new FileReader();
    r.onload = async () => {
      await fetch('/api/updates/slides', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ title: box.querySelector('#yvSldT').value, subtitle: box.querySelector('#yvSldS').value, image: r.result }) });
      refresh();
    };
    r.readAsDataURL(f);
  };
  refresh();
}

if (!isAdmin) startClientUpdatesSlider();
setInterval(() => {
  const role = readRole();
  if (isAdmin) {
    addFab('yv-billing-fab', 'Desembolso / Horario', 16, '#116149', () => openBilling('admin'));
    addFab('yv-payroll-fab', 'Nomina / Bancos', 64, '#1d4ed8', () => openBilling('nomina'));
    addFab('yv-slider-fab', 'Slider / Novedades', 112, '#7c3aed', openSliderModal);
  } else if (role) {
    addFab('yv-billing-fab', 'Desembolso / Horario', 64, '#116149', () => openBilling(role));
  }
  const bar = document.querySelector('#homeWrap .dash-toolbar');
  if (bar && !document.getElementById('yvOpenStorePosBtn')) {
    const pos = document.createElement('button');
    pos.id = 'yvOpenStorePosBtn'; pos.type = 'button'; pos.className = 'chip-btn'; pos.textContent = 'Despacho POS';
    pos.onclick = () => window.open('/pos-tienda.html?storeId=' + encodeURIComponent(readStoreId()), '_blank', 'noopener');
    const bot = document.createElement('button');
    bot.id = 'yvCopyMyBotLink'; bot.type = 'button'; bot.className = 'chip-btn'; bot.textContent = 'Link Bot Tienda';
    bot.onclick = async () => {
      const d = await (await fetch('/api/store/bot-link?storeId=' + encodeURIComponent(readStoreId()))).json();
      if (d?.link) { try { await navigator.clipboard.writeText(d.link); } catch { prompt('Link del bot:', d.link); } }
    };
    bar.append(pos, bot);
  }
}, 1000);
