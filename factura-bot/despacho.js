export function esPropietarioAutorizado(senderId, idsPropietarios = []) {
  if (!senderId) return false;
  return idsPropietarios.map(String).includes(String(senderId));
}

export function formatearPedidoParaNube(orden, origen = "bot") {
  const ahora = new Date().toISOString();
  return {
    id: orden.id || `YV-${Date.now().toString().slice(-4)}`,
    creadoEn: orden.creadoEn || ahora,
    actualizadoEn: ahora,
    ciudad: "Pereira",
    departamento: "Risaralda",
    origen,
    estado: orden.estado || "confirmado",
    cliente: {
      nombre: orden.cliente || "Cliente sin nombre",
      telefono: orden.telefono || "",
      direccion: orden.direccion || "Dirección por confirmar"
    },
    items: Array.isArray(orden.items) ? orden.items : [],
    total: Number(orden.total) || 0,
    repartidor: orden.repartidor || null
  };
}

export async function sincronizarPedidoNube(orden, { endpointUrl = null, onGuardar = null } = {}) {
  const payload = formatearPedidoParaNube(orden, "bot");

  if (typeof onGuardar === "function") {
    await onGuardar(payload);
  }

  if (endpointUrl) {
    const res = await fetch(endpointUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload)
    });

    if (!res.ok) {
      throw new Error(`Error al sincronizar pedido (${res.status})`);
    }
  }

  return payload;
}
