return `<div class="card ${cls}">
  <div style="display:flex;justify-content:space-between;align-items:center;">
    <strong>${p.id} · ${p.cliente || "Cliente"}</strong>
    <span class="tag">${(p.estado || "confirmado").toUpperCase()}</span>
  </div>
  <div style="font-size:13px;margin:6px 0;color:#cbd5e1;">📍 ${p.direccion || "Sin dirección"}</div>
  <div style="font-size:12px;color:#94a3b8;">🛍️ ${itemsTxt} · <b>$${Number(p.total || 0).toLocaleString("es-CO")}</b></div>
  <div class="row" style="margin-top:8px;">
    ${typeof lat === "number" ? `<button class="sec" onclick="map.setView([${lat},${lng}],16)">Ver mapa</button>` : ""}
    ${p.estado !== "en_ruta" && p.estado !== "entregado" ? `<button data-id="${p.id}" onclick="cambiarEstado(this.dataset.id,'en_ruta')">Despachar</button>` : ""}
    ${p.estado === "en_ruta" ? `<button class="ok" data-id="${p.id}" onclick="cambiarEstado(this.dataset.id,'entregado')">Marcar entregado</button>` : ""}
  </div>
</div>`;
