(function(){
  const isAdm = false; if (location.pathname.includes('administrador')) return;
  let chs = [], actId = '';

  async function run(){
    if(isAdm){
      const r = await fetch('/api/chat/channels').catch(()=>null);
      if(r && r.ok) chs = await r.json();
      if(!actId && chs.length) actId = chs[0].id;
      if(typeof tiendasSoporte!=='undefined'){ tiendasSoporte.length=0; chs.forEach(c=>tiendasSoporte.push(c)); }
      const cur = chs.find(c=>c.id===actId);
      if(cur){
        tiendaChatActiva = cur.nombre;
        const m = await fetch('/api/chat/'+encodeURIComponent(cur.id)).then(x=>x.json()).catch(()=>[]);
        if(typeof historialSoporte!=='undefined') historialSoporte[cur.nombre] = m;
        if(typeof renderSupportChat==='function') renderSupportChat();
      }
    } else {
      let id = '', name = '';
      try { const s = JSON.parse(localStorage.getItem('yavoy_store')||'null'); if(s){ id=String(s.id||s.name); name=s.name; } } catch(_){}
      const cc = localStorage.getItem('yavoy_domi_cc');
      if(!id && cc){ id='domi-'+cc; name='Domi '+cc; }
      let box = document.getElementById('yvMiniChat');
      if(!id){ if(box) box.style.display='none'; return; }
      if(!box){
        box = document.createElement('div'); box.id='yvMiniChat';
        box.style.cssText='position:fixed;bottom:16px;right:16px;z-index:9999;background:#111827;color:#fff;border:2px solid #76c800;border-radius:14px;width:280px;padding:10px;font-family:sans-serif;font-size:12px;';
        box.innerHTML='<div style="font-weight:700;margin-bottom:6px;color:#76c800;">Soporte</div><div id="yvMList" style="height:140px;overflow-y:auto;background:#0f172a;padding:6px;border-radius:8px;margin-bottom:6px;"></div><form id="yvMFrm" style="display:flex;gap:4px;"><input id="yvMIn" placeholder="Escribe..." style="flex:1;padding:6px;border-radius:6px;border:none;color:#000;"><button style="background:#76c800;color:#fff;border:none;border-radius:6px;padding:0 10px;font-weight:700;">></button></form>';
        document.body.appendChild(box);
        document.getElementById('yvMFrm').onsubmit = async(e)=>{
          e.preventDefault(); const inp=document.getElementById('yvMIn'); if(!inp.value.trim())return;
          await fetch('/api/chat/'+encodeURIComponent(id),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({sender:'aliado',senderName:name,text:inp.value.trim()})});
          inp.value=''; run();
        };
      }
      box.style.display='block';
      const msgs = await fetch('/api/chat/'+encodeURIComponent(id)).then(x=>x.json()).catch(()=>[]);
      const listEl = document.getElementById('yvMList');
      if (listEl && Array.isArray(msgs)) {
        const sig = JSON.stringify(msgs);
        if (listEl.dataset.sig !== sig) {
          listEl.dataset.sig = sig;
          if (!msgs.length) {
            listEl.innerHTML = '<div style="color:#64748b;text-align:center;margin-top:48px;font-size:11.5px;">Sin mensajes activos. Escribe para iniciar soporte.</div>';
            return;
          }
          listEl.innerHTML = msgs.map(m => {
            const txt = String(m.text || '');
            if (txt.includes('Chat finalizado')) {
              return '<div style="text-align:center;margin:8px auto;padding:4px 12px;border-radius:999px;background:rgba(239,68,68,0.2);border:1px solid rgba(248,113,113,0.45);color:#fca5a5;font-weight:700;font-size:11px;width:fit-content;">' + txt + '</div>';
            }
            const s = String(m.sender || m.senderName || '').toLowerCase();
            const isGer = s.includes('gerencia') || s.includes('admin') || s === 'owner' || m.role === 'gerencia';
            const roleIcon = id.startsWith('domi-') ? '🛵' : '🏪';
            const av = isGer
              ? '<div style="width:24px;height:24px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-size:13px;background:#16a34a;color:#fff;border:1.5px solid #86efac;flex-shrink:0;">🐰</div>'
              : '<div style="width:24px;height:24px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-size:12px;background:#1e293b;color:#38bdf8;border:1.5px solid rgba(56,189,248,0.5);flex-shrink:0;">' + roleIcon + '</div>';
            return '<div style="display:flex;align-items:flex-end;gap:6px;margin-bottom:6px;flex-direction:' + (isGer ? 'row' : 'row-reverse') + ';">' +
              av +
              '<div style="padding:5px 8px;border-radius:8px;max-width:78%;background:' + (isGer ? '#1e293b' : '#14532d') + ';color:#fff;line-height:1.3;">' +
                '<b style="font-size:10px;opacity:0.85;">' + (m.senderName || (isGer ? 'Gerencia' : name)) + ':</b> ' + txt +
              '</div>' +
            '</div>';
          }).join('');
          listEl.scrollTop = listEl.scrollHeight;
        }
      }
    }
  }

  if(isAdm){
    window.seleccionarTiendaChat = (nom) => { const f=chs.find(c=>c.nombre===nom); if(f){ actId=f.id; run(); } };
    window.enviarMensajeSoporte = async(e) => {
      if(e) e.preventDefault();
      const inp = document.querySelector('.chat-compose input');
      if(!inp || !inp.value.trim() || !actId) return;
      const t = inp.value.trim(); inp.value='';
      await fetch('/api/chat/'+encodeURIComponent(actId),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({sender:'owner',senderName:'Gerencia',text:t})});
      run();
    };
  }
  setInterval(run, 2500); run();
})();
