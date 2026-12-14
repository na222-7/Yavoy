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
        box.innerHTML='<div style="font-weight:700;margin-bottom:6px;color:#76c800;">ðŸ’¬ Chat Gerencia</div><div id="yvMList" style="height:140px;overflow-y:auto;background:#0f172a;padding:6px;border-radius:8px;margin-bottom:6px;"></div><form id="yvMFrm" style="display:flex;gap:4px;"><input id="yvMIn" placeholder="Escribe..." style="flex:1;padding:6px;border-radius:6px;border:none;color:#000;"><button style="background:#76c800;color:#fff;border:none;border-radius:6px;padding:0 10px;font-weight:700;">></button></form>';
        document.body.appendChild(box);
        document.getElementById('yvMFrm').onsubmit = async(e)=>{
          e.preventDefault(); const inp=document.getElementById('yvMIn'); if(!inp.value.trim())return;
          await fetch('/api/chat/'+encodeURIComponent(id),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({sender:'aliado',senderName:name,text:inp.value.trim()})});
          inp.value=''; run();
        };
      }
      box.style.display='block';
      const msgs = await fetch('/api/chat/'+encodeURIComponent(id)).then(x=>x.json()).catch(()=>[]);
      document.getElementById('yvMList').innerHTML = msgs.map(m=>`<div style="margin-bottom:4px;"><b>${m.senderName}:</b> ${m.text}</div>`).join('');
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
