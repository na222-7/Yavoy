(function () {
  let historialCompleto = [];

  async function syncDomiciliariosYPedidos() {
    try {
      const resDomis = await fetch('/api/domis');
      if (resDomis.ok) {
        const realDomis = await resDomis.json();
        if (Array.isArray(realDomis) && typeof domiciliarios !== 'undefined') {
          domiciliarios.length = 0;
          realDomis.forEach(d => domiciliarios.push(d));
          if (typeof renderFleet === 'function') renderFleet();
          renderFlotaConAcciones();
        }
      }

      const resHist = await fetch('/api/orders?history=1');
      if (resHist.ok) {
        historialCompleto = await resHist.json();
      }
    } catch (e) {
      console.warn('Error sincronizando:', e);
    }

    if (typeof cargarPedidos === 'function') {
      await cargarPedidos();
    }
    renderHistorialAuditoria();
  }

  window.avanzarPedido = async function (id) {
    const p = (typeof pedidos !== 'undefined') ? pedidos.find(x => String(x.id) === String(id)) : null;
    if (!p) return;

    if (p.estado === 'pending') {
      const enLinea = (typeof domiciliarios !== 'undefined')
        ? domiciliarios.filter(d => d.online !== false && d.estado !== 'Ocupado')
Usa el código con precaución.
: [];
if (enLinea.length === 0) {
alert('No hay domiciliarios en línea disponibles en este momento. Crea uno o activa su estado en la tabla de Flota.');
return;
}
const listaTexto = enLinea.map((d, i) => ${i + 1}. ${d.nombre} (CC: ${d.cedula || 'N/A'} · ${d.vehiculo || 'Moto'})).join('\n');
const seleccion = prompt(Selecciona el número del domiciliario en línea para #${p.id}:\n\n${listaTexto}, '1');
if (!seleccion) return;
const elegido = enLinea[parseInt(seleccion, 10) - 1];
if (!elegido) {
alert('Selección no válida.');
return;
}
const nota = prompt(Reseña de auditoría (opcional) para asignación de #${p.id} a ${elegido.nombre}:, 'Asignación directa desde Gerencia') || '';
await fetch('/api/orders/assign', {
method: 'POST',
headers: { 'Content-Type': 'application/json' },
body: JSON.stringify({
orderId: p.id,
courierName: elegido.nombre,
courierId: elegido.id,
status: 'pickup',
actorRole: 'Administrador / Gerencia',
note: nota
})
});
} else if (p.estado === 'pickup') {
const nota = prompt(Reseña de cambio a EN RUTA para #${p.id} (opcional):, 'Pedido recogido y despachado por control gerencial') || '';
await fetch('/api/orders/assign', {
method: 'POST',
headers: { 'Content-Type': 'application/json' },
body: JSON.stringify({ orderId: p.id, status: 'route', actorRole: 'Administrador / Gerencia', note: nota })
});
} else if (p.estado === 'route') {
const nota = prompt(Reseña de cierre EXITOSO para #${p.id} (opcional):, 'Entrega confirmada y cerrada por Gerencia') || '';
await fetch('/api/orders/assign', {
method: 'POST',
headers: { 'Content-Type': 'application/json' },
body: JSON.stringify({ orderId: p.id, status: 'done', actorRole: 'Administrador / Gerencia', note: nota })
});
}
await syncDomiciliariosYPedidos();
};
window.eliminarPedido = async function (id) {
const motivo = prompt(Escribe la reseña/motivo obligatorio para CANCELAR el pedido #${id} (se retirará de todos los paneles activos y quedará en el historial):);
if (motivo === null) return;
if (!motivo.trim()) {
alert('Debes escribir una reseña o motivo para dejar registro en el historial de auditoría.');
return;
}
await fetch(/api/orders/${encodeURIComponent(id)}, {
method: 'DELETE',
headers: { 'Content-Type': 'application/json' },
body: JSON.stringify({ reason: motivo.trim(), actorRole: 'Administrador / Gerencia' })
});
await syncDomiciliariosYPedidos();
};
function renderHistorialAuditoria() {
const liqBody = document.getElementById('liquidacionTableBody');
if (!liqBody || !Array.isArray(historialCompleto)) return;
liqBody.innerHTML = historialCompleto.map(p => {
let badgeHtml = 'En curso';
if (p.cancelled || p.outcome === 'Cancelado') {
badgeHtml = 'Cancelado';
} else if (p.outcome === 'Exitoso') {
badgeHtml = 'Exitoso';
}
const resenaHtml = p.auditNote
? <div style="margin-top:4px; font-size:0.78rem; color:#fcd34d;">📝 ${p.auditNote}</div>
: 'Sin intervención manual';
const montoMostrar = p.cancelled ? '$0 COP (Anulado)' : $${Number(p.tarifaOriginal || p.tarifa || 0).toLocaleString('es-CO')} COP;
return `
#${p.id}
${p.tienda}\(p.barrio\){resenaHtml}${p.repartidor || p.courierName || 'Sin asignar'}${p.pago}${badgeHtml}${montoMostrar}`;
}).join('');
}
function renderFlotaConAcciones() {
const tbody = document.getElementById('flotaTableBody');
if (!tbody || typeof domiciliarios === 'undefined') return;
const table = tbody.closest('table');
if (table && !document.getElementById('btnNuevoDomiAdmin')) {
const bar = document.createElement('div');
bar.style.cssText = 'display:flex; justify-content:flex-end; margin-bottom:10px;';
bar.innerHTML = '+ Crear Domiciliario';
table.parentNode.insertBefore(bar, table);
}
tbody.innerHTML = domiciliarios.map((d) => `
\({d.nombre}</strong><br><small style="color:var(--text-muted);">CC: \){d.cedula || '---'}
${d.zona}${d.entregas}$${Number(d.efectivo || 0).toLocaleString('es-CO')} COP`).join('');
}
window.crearDomiciliarioAdmin = async function () {
const name = prompt('Nombre completo del domiciliario:');
if (!name) return;
const cedula = prompt('Número de cédula (con este ingresará en el panel Domiciliario):');
if (!cedula) return;
const phone = prompt('Teléfono / WhatsApp (opcional):') || '';
const plate = prompt('Placa del vehículo (opcional):') || '';
const res = await fetch('/api/admin/domis', {
method: 'POST',
headers: { 'Content-Type': 'application/json' },
body: JSON.stringify({ name, cedula, phone, vehicle: 'Moto', plate })
});
const data = await res.json();
if (!res.ok) {
alert(data.error || 'No se pudo crear el domiciliario');
return;
}
await syncDomiciliariosYPedidos();
};
window.toggleDomiAdmin = async function (id) {
await fetch(/api/admin/domis/${encodeURIComponent(id)}/toggle, { method: 'PATCH' });
await syncDomiciliariosYPedidos();
};
window.eliminarDomiAdmin = async function (id, nombre) {
if (!confirm(¿Eliminar permanentemente al domiciliario ${nombre}?)) return;
await fetch(/api/admin/domis/${encodeURIComponent(id)}, { method: 'DELETE' });
await syncDomiciliariosYPedidos();
};
syncDomiciliariosYPedidos();
setInterval(syncDomiciliariosYPedidos, 3000);
  window.limpiarPedidosViejos = async function () {
    if (!confirm('¿Vaciar todos los pedidos viejos de prueba y dejar los contadores en })(); COP?')) return;
    await fetch('/api/admin/reset-orders', { method: 'POST' });
    if (typeof pedidos !== 'undefined') pedidos.length = 0;
    await syncDomiciliariosYPedidos();
  };

  setTimeout(() => {
    const syncBtn = Array.from(document.querySelectorAll('button')).find(b => b.textContent.includes('Sincronizar'));
    if (syncBtn && !document.getElementById('btnLimpiarTodo')) {
      const btnClean = document.createElement('button');
      btnClean.id = 'btnLimpiarTodo';
      btnClean.type = 'button';
      btnClean.className = 'btn';
      btnClean.style.cssText = 'color:#fca5a5; border-color:rgba(252,165,165,0.4); margin-left:6px;';
      btnClean.textContent = 'Limpiar Prueba';
      btnClean.onclick = window.limpiarPedidosViejos;
      syncBtn.parentNode.insertBefore(btnClean, syncBtn.nextSibling);
    }
  }, 800);
  let canalesChatReales = [];

  async function syncChatAdmin() {
    try {
      const resCh = await fetch('/api/chat/channels');
      if (resCh.ok) {
        canalesChatReales = await resCh.json();
        if (typeof tiendasSoporte !== 'undefined') {
          tiendasSoporte.length = 0;
          canalesChatReales.forEach(c => tiendasSoporte.push(c));
        }
        if ((!tiendaChatActiva || !canalesChatReales.some(c => c.nombre === tiendaChatActiva)) && canalesChatReales.length > 0) {
          tiendaChatActiva = canalesChatReales[0].nombre;
        }
      }

      const canalObj = canalesChatReales.find(c => c.nombre === tiendaChatActiva);
      if (canalObj && typeof historialSoporte !== 'undefined') {
        const resMsgs = await fetch('/api/chat/' + encodeURIComponent(canalObj.id));
        if (resMsgs.ok) {
          historialSoporte[tiendaChatActiva] = await resMsgs.json();
        }
      }

      if (typeof renderSupportChat === 'function') {
        renderSupportChat();
      }
    } catch (e) {
      console.warn('Error sincronizando chat:', e);
    }
  }

  window.enviarMensajeSoporte = async function (e) {
    if (e && e.preventDefault) e.preventDefault();
    const input = document.getElementById('supportMessageInput') || document.querySelector('.chat-compose input');
    if (!input) return;
    const text = input.value.trim();
    if (!text) return;

    const canalObj = canalesChatReales.find(c => c.nombre === tiendaChatActiva);
    if (!canalObj) {
      alert('Selecciona primero una tienda o domiciliario real en la lista izquierda.');
      return;
    }

    input.value = '';
    await fetch('/api/chat/' + encodeURIComponent(canalObj.id), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sender: 'owner',
        senderName: 'Gerencia ¡Ya voy!',
        text: text
      })
    });

    await syncChatAdmin();
  };

  setInterval(syncChatAdmin, 3000);
  syncChatAdmin();
})();