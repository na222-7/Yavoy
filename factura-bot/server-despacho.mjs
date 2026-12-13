import http from "node:http";
import fs from "node:fs";
import path from "node:path";

const PORT = Number(process.env.PORT) || 3000;
const HOST = "127.0.0.1";
const DB_FILE = path.join(process.cwd(), "pedidos_despacho.json");

function leerPedidos() {
  try {
    if (!fs.existsSync(DB_FILE)) return [];
    const data = JSON.parse(fs.readFileSync(DB_FILE, "utf8"));
    return Array.isArray(data) ? data : [];
  } catch {
    return [];
  }
}

function guardarPedidos(lista) {
  fs.writeFileSync(DB_FILE, JSON.stringify(lista, null, 2), "utf8");
}

function estimarCoordenadas(texto = "") {
  const t = String(texto).toLowerCase();
  if (t.includes("dosquebradas") || t.includes("lagos") || t.includes("pradera") || t.includes("frailes")) {
    return { lat: 4.8365 + (Math.random() - 0.5) * 0.01, lng: -75.6725 + (Math.random() - 0.5) * 0.01 };
  }
  if (t.includes("cuba") || t.includes("san joaquin") || t.includes("perla")) {
    return { lat: 4.8015 + (Math.random() - 0.5) * 0.01, lng: -75.7365 + (Math.random() - 0.5) * 0.01 };
  }
  if (t.includes("alvares") || t.includes("alamos") || t.includes("pinares") || t.includes("circunvalar")) {
    return { lat: 4.8065 + (Math.random() - 0.5) * 0.008, lng: -75.6855 + (Math.random() - 0.5) * 0.008 };
  }
  return { lat: 4.8143 + (Math.random() - 0.5) * 0.012, lng: -75.6946 + (Math.random() - 0.5) * 0.012 };
}

const HTML_PAGE = `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>¡Ya voy! · Despacho en vivo</title>
  <link rel="stylesheet" href="https://unpkg.com" />
  <style>
    * { box-sizing: border-box; font-family: system-ui, -apple-system, sans-serif; }
    body { margin: 0; background: #0f172a; color: #f8fafc; }
    header { padding: 14px 16px; background: #1e293b; display: flex; justify-content: space-between; align-items: center; border-bottom: 1px solid #334155; }
    .brand { font-weight: 800; font-size: 18px; color: #38bdf8; }
    .sub { font-size: 12px; color: #94a3b8; }
    button { background: #0284c7; color: #fff; border: 0; padding: 8px 12px; border-radius: 8px; font-weight: 600; cursor: pointer; }
    button.sec { background: #334155; }
    button.ok { background: #16a34a; }
    .box { padding: 12px 16px; background: #1e293b; margin: 12px; border-radius: 12px; border: 1px solid #334155; }
    .row { display: flex; gap: 8px; margin-top: 8px; }
    input { flex: 1; padding: 9px 12px; border-radius: 8px; border: 1px solid #475569; background: #0f172a; color: #fff; }
    #map { height: 300px; margin: 12px; border-radius: 12px; border: 1px solid #334155; z-index: 1; }
    .card { background: #1e293b; margin: 10px 12px; padding: 12px; border-radius: 12px; border-left: 4px solid #38bdf8; }
    .card.ruta { border-left-color: #22c55e; }
    .card.entregado { border-left-color: #64748b; opacity: 0.75; }
    .tag { display: inline-block; padding: 2px 8px; border-radius: 99px; font-size: 11px; font-weight: 700; background: #334155; }
    .msg { font-size: 12px; margin-top: 6px; color: #38bdf8; }
  </style>
</head>
<body>
  <header>
    <div>
      <div class="brand">¡Ya voy! · Despacho</div>
      <div class="sub" id="contador">Cargando pedidos...</div>
    </div>
    <button class="sec" onclick="cargarPedidos()">Actualizar</button>
  </header>

  <div class="box">
    <div style="font-size:13px;font-weight:700;">Validar Pedido en Tienda</div>
    <div class="row">
      <input id="codInput" placeholder="Código (ej. YVY-970220)" />
      <button onclick="validarPedido()">Confirmar Ruta</button>
    </div>
    <div class="msg" id="valMsg"></div>
  </div>

  <div id="map"></div>
  <div id="lista"></div>

  <script src="https://unpkg.com"></script>
  <script>
    const map = L.map("map").setView([4.8143, -75.6946], 13);
    L.tileLayer("https://{s}about:sanitized{z}/{x}/{y}{r}.png", {
      maxZoom: 19,
      attribution: "&copy; OpenStreetMap"
    }).addTo(map);
    const capaPines = L.layerGroup().addTo(map);

    async function cargarPedidos() {
      try {
        const res = await fetch("/api/pedidos");
        const pedidos = await res.json();
        document.getElementById("contador").textContent =
          pedidos.length + (pedidos.length === 1 ? " pedido" : " pedidos") + " · Pereira / Dosquebradas";

        capaPines.clearLayers();
        const cont = document.getElementById("lista");
        if (!pedidos.length) {
          cont.innerHTML = '<div class="box" style="text-align:center;color:#94a3b8;">Aún no hay pedidos confirmados.</div>';
          return;
        }

        cont.innerHTML = pedidos.map(p => {
          const lat = p.coords?.lat;
          const lng = p.coords?.lng;
          if (typeof lat === "number" && typeof lng === "number") {
            L.marker([lat, lng]).addTo(capaPines)
              .bindPopup("<b>" + p.id + "</b><br>" + (p.cliente || "Cliente") + "<br>" + (p.direccion || ""));
          }
          const cls = p.estado === "en_ruta" ? "ruta" : (p.estado === "entregado" ? "entregado" : "");
          const itemsTxt = Array.isArray(p.items) && p.items.length
            ? p.items.map(i => (i.cantidad || 1) + "x " + (i.nombre || i.producto || "Item")).join(", ") : "Pedido confirmado";
return \`<div class="card \${cls}">
  <div style="display:flex;justify-content:space-between;align-items:center;">
    <strong>\${p.id} · \${p.cliente || "Cliente"}</strong>
    <span class="tag">\${(p.estado || "confirmado").toUpperCase()}</span>
  </div>
  <div style="font-size:13px;margin:6px 0;color:#cbd5e1;">📍 \${p.direccion || "Sin dirección"}</div>
  <div style="font-size:12px;color:#94a3b8;">🛍️ \${itemsTxt} · <b>$\${Number(p.total || 0).toLocaleString("es-CO")}</b></div>
  <div class="row" style="margin-top:8px;">
    \${typeof lat === "number" ? \`<button class="sec" onclick="map.setView([\${lat},\${lng}],16)">Ver mapa</button>\` : ""}
    \${p.estado !== "en_ruta" && p.estado !== "entregado" ? \`<button data-id="\${p.id}" onclick="cambiarEstado(this.dataset.id,'en_ruta')">Despachar</button>\` : ""}
    \${p.estado === "en_ruta" ? \`<button class="ok" data-id="\${p.id}" onclick="cambiarEstado(this.dataset.id,'entregado')">Marcar entregado</button>\` : ""}
  </div>
</div>\`;
    }).join("");
      } catch (e) {
        document.getElementById("contador").textContent = "Error cargando pedidos";
      }
    }

    async function validarPedido() {
      const inp = document.getElementById("codInput");
      const msg = document.getElementById("valMsg");
      const codigo = inp.value.trim();
      if (!codigo) return;
      const r = await fetch("/api/validar-llave", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ codigo })
      });
      const d = await r.json();
      msg.textContent = d.ok ? "Ruta confirmada para " + codigo : (d.error || "Código no encontrado");
      if (d.ok) { inp.value = ""; cargarPedidos(); }
    }

    async function cambiarEstado(id, estado) {
      await fetch("/api/estado", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, estado })
      });
      cargarPedidos();
    }

    cargarPedidos();
    setInterval(cargarPedidos, 4000);
  </script>
</body>
</html>`;

function json(res, code, obj) {
  res.writeHead(code, {
    "Content-Type": "application/json; charset=utf-8",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type"
  });
  res.end(JSON.stringify(obj));
}

const server = http.createServer(async (req, res) => {
  const url = (req.url || "/").split("?")[0];
  if (req.method === "OPTIONS") return json(res, 200, { ok: true });

  if (req.method === "GET" && url === "/") {
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    return res.end(HTML_PAGE);
  }

  if (req.method === "GET" && url === "/api/pedidos") {
    return json(res, 200, leerPedidos());
  }

  let raw = "";
  for await (const chunk of req) raw += chunk;
  let data = {};
  try { data = raw ? JSON.parse(raw) : {}; } catch {}

  if (req.method === "POST" && url === "/despacho") {
    const pedidos = leerPedidos();
    const dir = data.direccion || data.cliente?.direccion || "Pereira";
    const coords = (data.coords?.lat && data.coords?.lng)
      ? { lat: Number(data.coords.lat), lng: Number(data.coords.lng) }
      : estimarCoordenadas(dir);
    const nuevo = {
      id: data.id || data.codigo || String(Date.now()),
      cliente: typeof data.cliente === "string" ? data.cliente : (data.cliente?.nombre || "Cliente"),
      telefono: data.telefono || data.cliente?.telefono || "",
      direccion: dir,
      items: Array.isArray(data.items) ? data.items : [],
      total: Number(data.total) || 0,
      estado: data.estado || "confirmado",
      coords,
      fecha: data.fecha || new Date().toISOString()
    };
    const idx = pedidos.findIndex(p => String(p.id) === String(nuevo.id));
    if (idx >= 0) pedidos[idx] = { ...pedidos[idx], ...nuevo };
    else pedidos.unshift(nuevo);
    guardarPedidos(pedidos);
    return json(res, 200, { ok: true, pedido: nuevo });
  }

  if (req.method === "POST" && url === "/api/validar-llave") {
    const pedidos = leerPedidos();
    const cod = String(data.codigo || data.id || "").trim().toUpperCase();
    const idx = pedidos.findIndex(p => String(p.id).toUpperCase() === cod);
    if (idx < 0) return json(res, 404, { ok: false, error: "Pedido no encontrado" });
    pedidos[idx].estado = "en_ruta";
    guardarPedidos(pedidos);
    return json(res, 200, { ok: true, pedido: pedidos[idx] });
  }

  if (req.method === "POST" && url === "/api/estado") {
    const pedidos = leerPedidos();
    const idx = pedidos.findIndex(p => String(p.id) === String(data.id));
    if (idx < 0) return json(res, 404, { ok: false, error: "Pedido no encontrado" });
    pedidos[idx].estado = data.estado || "confirmado";
    guardarPedidos(pedidos);
    return json(res, 200, { ok: true, pedido: pedidos[idx] });
  }

  json(res, 404, { ok: false, error: "Ruta no encontrada" });
});

server.listen(PORT, HOST, () => {
  console.log("Servidor limpio listo en puerto " + PORT);
});
