window.tiendaChatActiva = window.tiendaChatActiva || "";
﻿(function () {
  if (window.__yavoyLiveRunning) return;
  window.__yavoyLiveRunning = true;

  let canalesChatReales = [];
  let ultimoHashChat = '';
  let ultimoHashDomis = '';

  async function syncTodoAdmin() {
    try {
      // 1. Sincronizar domiciliarios reales solo si cambiaron
      const resDomis = await fetch('/api/domis');
      if (resDomis.ok && typeof domiciliarios !== 'undefined') {
        const realDomis = await resDomis.json();
        const hashDomis = JSON.stringify(realDomis);
        if (hashDomis !== ultimoHashDomis) {
          ultimoHashDomis = hashDomis;
          domiciliarios.length = 0;
          realDomis.forEach(d => domiciliarios.push(d));
          if (typeof renderFleet === 'function') renderFleet();
        }
      }

      
      // 2. Sincronizar canales reales del chat
      const resCh = await fetch('/api/chat/channels');
      let chChanged = false;
      if (resCh.ok) {
        const dataCh = await resCh.json();
        canalesChatReales = Array.isArray(dataCh) ? dataCh : (dataCh.channels || []);
        if (typeof window.tiendasSoporte !== 'undefined' && canalesChatReales.length > 0) {
          window.tiendasSoporte.length = 0;
          canalesChatReales.forEach(c => window.tiendasSoporte.push(c));
        }
        const activoActual = (window.tiendaChatActiva || '').trim().toLowerCase();
        const existeActivo = canalesChatReales.some(c => ((c.nombre || c.name) || '').trim().toLowerCase() === activoActual);
        if ((!activoActual || !existeActivo) && canalesChatReales.length > 0) {
          window.tiendaChatActiva = canalesChatReales[0].nombre;
          if (typeof tiendaChatActiva !== 'undefined') tiendaChatActiva = window.tiendaChatActiva;
          chChanged = true;
        }
      }

      // 3. Cargar mensajes del canal activo y redibujar SOLO si cambiaron
      const activoNombre = (window.tiendaChatActiva || '').trim().toLowerCase();
      const canalObj = canalesChatReales.find(c => ((c.nombre || c.name) || '').trim().toLowerCase() === activoNombre);
      if (canalObj) {
        const resMsgs = await fetch('/api/chat/' + encodeURIComponent(canalObj.id));
        if (resMsgs.ok) {
          const rawMsgs = await resMsgs.json();
          const listaMsgs = Array.isArray(rawMsgs) ? rawMsgs : (rawMsgs.messages || rawMsgs.historial || []);
          const hashChat = canalObj.nombre + '|' + JSON.stringify(listaMsgs) + '|' + JSON.stringify(canalesChatReales);
          if (hashChat !== ultimoHashChat || chChanged) {
            ultimoHashChat = hashChat;
            window.historialSoporte = window.historialSoporte || {};
            if (listaMsgs.length > 0) {
              window.historialSoporte[canalObj.nombre] = listaMsgs.map(m => ({
                sender: (m.sender === 'owner' || (m.senderName && m.senderName.toLowerCase().includes('gerencia'))) ? 'owner' : 'store',
                text: m.text || m.mensaje || m.texto || '',
                time: m.time || m.hora || new Date(m.timestamp || Date.now()).toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit' })
              }));
            }
            if (typeof renderSupportChat === 'function') renderSupportChat();
          }
        }
      }

      if (typeof cargarPedidos === 'function') await cargarPedidos();
    } catch (e) {
      console.warn('Sync admin:', e);
    }
  }

  let enviando = false;
  window.enviarMensajeSoporte = async function (e) {
    if (e && e.preventDefault) e.preventDefault();
    if (enviando) return;

    const input = document.getElementById('supportMessageInput') || document.querySelector('.chat-compose input');
    if (!input || !input.value.trim()) return;

    const nombreActivo = (typeof tiendaChatActiva !== 'undefined' && tiendaChatActiva ? tiendaChatActiva : (document.querySelector('.chat-item.active, .store-item.active, [data-chat].active')?.textContent || '')).trim().toLowerCase();
    let canalObj = (canalesChatReales || []).find(c => ((c.nombre || c.name) || '').trim().toLowerCase() === nombreActivo || nombreActivo.includes(((c.nombre || c.name) || '').trim().toLowerCase()));
    if (!canalObj && nombreActivo) {
      canalObj = { id: nombreActivo.replace(/\s+/g, '-'), nombre: tiendaChatActiva || nombreActivo };
    }
    if (!canalObj) return alert('Selecciona una tienda o domiciliario en la lista izquierda.');

    const text = input.value.trim();
    input.value = '';
    enviando = true;

    try {
      await fetch('/api/chat/' + encodeURIComponent(canalObj.id), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sender: 'owner', senderName: 'Gerencia ¡Ya voy!', text })
      });
      ultimoHashChat = '';
      await syncTodoAdmin();
    } finally {
      enviando = false;
    }
  };

  window.forzarSyncChat = function() { ultimoHashChat = ''; syncTodoAdmin(); };
  syncTodoAdmin();
  setInterval(syncTodoAdmin, 2000);
  syncTodoAdmin();
})();
