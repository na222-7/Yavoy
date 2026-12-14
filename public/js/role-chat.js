(function () {
  const btnRef = document.createElement('button');
  btnRef.type = 'button';
  btnRef.textContent = '🔄 Actualizar';
  btnRef.style.cssText = 'position:fixed;bottom:18px;right:18px;z-index:9999;background:#76c800;color:#fff;border:none;border-radius:999px;padding:10px 18px;font-weight:700;font-size:13px;box-shadow:0 4px 14px rgba(0,0,0,0.22);cursor:pointer;';
  btnRef.onclick = async () => {
    btnRef.textContent = '⏳...';
    if (typeof loadStoreDeliveries === 'function') await loadStoreDeliveries();
    if (typeof renderDomi === 'function') await renderDomi();
    await refreshRoleChat();
    setTimeout(() => { btnRef.textContent = '🔄 Actualizar'; }, 400);
  };
  document.body.appendChild(btnRef);

  function getCh() {
    try {
      const st = JSON.parse(localStorage.getItem('yavoy_store') || 'null');
      if (st && (st.id || st.name)) return { id: String(st.id || st.name), name: st.name || 'Tienda', role: 'store' };
    } catch (_) {}
    const cc = localStorage.getItem('yavoy_domi_cc');
    if (cc) return { id: 'domi-' + cc, name: 'Domi (' + cc + ')', role: 'domi' };
    return null;
  }

  const wrap = document.createElement('div');
  wrap.style.cssText = 'position:fixed;bottom:66px;right:18px;z-index:9999;display:none;font-family:inherit;';
  wrap.innerHTML = `
    <div id="yvChatBox" style="display:none;width:300px;background:#fff;color:#111827;border:1px solid #e5e7eb;border-radius:16px;box-shadow:0 12px 30px rgba(0,0,0,0.22);overflow:hidden;margin-bottom:10px;">
      <div style="background:#111827;color:#fff;padding:10px 14px;display:flex;justify-content:space-between;align-items:center;">
        <strong style="font-size:13px;">Chat Gerencia ¡Ya voy!</strong>
        <button id="yvChatClose" type="button" style="background:none;border:none;color:#fff;font-size:18px;cursor:pointer;">×</button>
      </div>
      <div id="yvChatMsgs" style="height:220px;overflow-y:auto;padding:10px;background:#f8fafc;display:flex;flex-direction:column;gap:6px;font-size:12.5px;"></div>
      <form id="yvChatForm" style="display:flex;border-top:1px solid #e5e7eb;padding:8px;gap:6px;background:#fff;">
        <input id="yvChatIn" type="text" placeholder="Escribe a Gerencia..." style="flex:1;border:1px solid #d1d5db;border-radius:8px;padding:7px 10px;font-size:12.5px;" required />
        <button type="submit" style="background:#76c800;color:#fff;border:none;border-radius:8px;padding:0 12px;font-weight:700;cursor:pointer;">Enviar</button>
      </form>
    </div>
    <button id="yvChatBtn" type="button" style="background:#111827;color:#fff;border:2px solid #76c800;border-radius:999px;padding:10px 16px;font-weight:700;font-size:13px;box-shadow:0 4px 14px rgba(0,0,0,0.25);cursor:pointer;margin-left:auto;display:block;">💬 Chat Gerencia</button>
  `;
  document.body.appendChild(wrap);

  const box = document.getElementById('yvChatBox');
  const msgsEl = document.getElementById('yvChatMsgs');
  document.getElementById('yvChatBtn').onclick = () => { box.style.display = box.style.display === 'block' ? 'none' : 'block'; };
  document.getElementById('yvChatClose').onclick = () => { box.style.display = 'none'; };

  async function refreshRoleChat() {
    const ch = getCh();
    wrap.style.display = ch ? 'block' : 'none';
    if (!ch) return;
    const res = await fetch('/api/chat/' + encodeURIComponent(ch.id)).catch(() => null);
    if (!res || !res.ok) return;
    const list = await res.json();
    msgsEl.innerHTML = !list.length ? '<p style="color:#6b7280;text-align:center;margin-top:50px;">Escribe aquí a Gerencia.</p>' : list.map(m => {
      const s = String(m.sender || m.senderName || '').toLowerCase();
      const isGer = s === 'owner' || s.includes('gerencia') || s.includes('admin');
      const me = !isGer;
      const roleIcon = ch.role === 'domi' ? '🛵' : '🏪';
      const av = isGer
        ? '<div style="width:24px;height:24px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-size:13px;background:#16a34a;color:#fff;border:1.5px solid #86efac;flex-shrink:0;">🐰</div>'
        : '<div style="width:24px;height:24px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-size:12px;background:#1e293b;color:#38bdf8;border:1.5px solid rgba(56,189,248,0.5);flex-shrink:0;">' + roleIcon + '</div>';
      return `<div style="display:flex;align-items:flex-end;gap:6px;align-self:${me ? 'flex-end' : 'flex-start'};flex-direction:${me ? 'row-reverse' : 'row'};max-width:90%;">${av}<div style="background:${me ? '#76c800' : '#fff'};color:${me ? '#fff' : '#111827'};border:${me ? 'none' : '1px solid #e5e7eb'};padding:6px 10px;border-radius:10px;">${m.text}</div></div>`;
    }).join('');
    msgsEl.scrollTop = msgsEl.scrollHeight;
  }

  document.getElementById('yvChatForm').onsubmit = async (e) => {
    e.preventDefault();
    const ch = getCh();
    const inp = document.getElementById('yvChatIn');
    if (!ch || !inp.value.trim()) return;
    const text = inp.value.trim();
    inp.value = '';
    await fetch('/api/chat/' + encodeURIComponent(ch.id), {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sender: ch.role, senderName: ch.name, text })
    });
    await refreshRoleChat();
  };

  setInterval(refreshRoleChat, 3000);
  refreshRoleChat();
})();