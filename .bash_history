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

EOF

cat << 'EOF' >> server-despacho.mjs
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
    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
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
            ? p.items.map(i => (i.cantidad || 1) + "x " + (i.nombre || i.producto || "Item")).join(", ")
            : "Pedido confirmado";
          return \`
            <div class="card \${cls}">
              <div style="display:flex;justify-content:space-between;align-items:center;">
                <strong>\${p.id} · \${p.cliente || "Cliente"}</strong>
                <span class="tag">\${(p.estado || "confirmado").toUpperCase()}</span>
              </div>
              <div style="font-size:13px;margin:6px 0;color:#cbd5e1;">📍 \${p.direccion || "Sin dirección"}</div>
              <div style="font-size:12px;color:#94a3b8;">🛍️ \${itemsTxt} · <b>$\${Number(p.total || 0).toLocaleString("es-CO")}</b></div>
              <div class="row" style="margin-top:8px;">
                \${typeof lat === "number" ? \`<button class="sec" onclick="map.setView([\${lat},\${lng}],16)">Ver mapa</button>\` : ""}
                \${p.estado !== "en_ruta" && p.estado !== "entregado" ? \`<button onclick="cambiarEstado('\${p.id}','en_ruta')">Despachar</button>\` : ""}
                \${p.estado === "en_ruta" ? \`<button class="ok" onclick="cambiarEstado('\${p.id}','entregado')">Marcar entregado</button>\` : ""}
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
</html>\`;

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
EOF

node --check server-despacho.mjs && pkill -9 -f "node "; sleep 1; nohup node server-despacho.mjs > despacho.log 2>&1 & nohup node index.js > bot.log 2>&1 &
sed -i 's|</html>\\`;|</html>`;|' server-despacho.mjs && node --check server-despacho.mjs && pkill -9 -f "server-despacho.mjs"; nohup node server-despacho.mjs > despacho.log 2>&1 &
sed -i 's|\\\${|${|g' server-despacho.mjs && pkill -9 -f "server-despacho.mjs"; nohup node server-despacho.mjs > despacho.log 2>&1 &
cd ~/factura-bot && pkill -9 -f "node "; sleep 1; nohup node server-despacho.mjs > despacho.log 2>&1 & nohup node index.js > bot.log 2>&1 &
cat despacho.log && nohup node server-despacho.mjs > despacho.log 2>&1 &
node -e 'const fs=require("fs"),l=fs.readFileSync("server-despacho.mjs","utf8").split("\n");l.splice(117,17,"return '\''<div class=\"card \"+cls+\"\"><div style=\"display:flex;justify-content:space-between;align-items:center;\"><strong>'\''+p.id+'\'' · '\''+(p.cliente||\"Cliente\")+'\''</strong><span class=\"tag\">'\''+(p.estado||\"confirmado\").toUpperCase()+'\''</span></div><div style=\"font-size:13px;margin:6px 0;color:#cbd5e1;\">📍 '\''+(p.direccion||\"Sin dirección\")+'\''</div><div style=\"font-size:12px;color:#94a3b8;\">🛍️ '\''+itemsTxt+'\'' · <b>$'\''+Number(p.total||0).toLocaleString(\"es-CO\")+'\''</b></div><div class=\"row\" style=\"margin-top:8px;\">'\''+(typeof lat===\"number\"?'\''<button class=\"sec\" onclick=\"map.setView(['\''+lat+'\','\''+lng+'\'],16)\">Ver mapa</button>'\'':\"\" )+(p.estado!==\"en_ruta\"&&p.estado!==\"entregado\"?'\''<button onclick=\"cambiarEstado(\\'\'''\''+p.id+'\''\\'\'',\\'\''en_ruta\\'\'')\">Despachar</button>'\'':\"\")+(p.estado===\"en_ruta\"?'\''<button class=\"ok\" onclick=\"cambiarEstado(\\'\'''\''+p.id+'\''\\'\'',\\'\''entregado\\'\'')\">Marcar entregado</button>'\'':\"\")+'\''</div></div>'\'';");fs.writeFileSync("server-despacho.mjs",l.join("\n"));' && node --check server-despacho.mjs && nohup node server-despacho.mjs > despacho.log 2>&1 &
cat << 'EOF' > tarjeta.js
return '<div class="card ' + cls + '">' +
  '<div style="display:flex;justify-content:space-between;align-items:center;">' +
    '<strong>' + p.id + ' · ' + (p.cliente || 'Cliente') + '</strong>' +
    '<span class="tag">' + (p.estado || 'confirmado').toUpperCase() + '</span>' +
  '</div>' +
  '<div style="font-size:13px;margin:6px 0;color:#cbd5e1;">📍 ' + (p.direccion || 'Sin dirección') + '</div>' +
  '<div style="font-size:12px;color:#94a3b8;">🛍️ ' + itemsTxt + ' · <b>$' + Number(p.total || 0).toLocaleString('es-CO') + '</b></div>' +
  '<div class="row" style="margin-top:8px;">' +
    (typeof lat === 'number' ? '<button class="sec" onclick="map.setView([' + lat + ',' + lng + '],16)">Ver mapa</button>' : '') +
    (p.estado !== 'en_ruta' && p.estado !== 'entregado' ? '<button onclick="cambiarEstado(\'' + p.id + '\',\'en_ruta\')">Despachar</button>' : '') +
    (p.estado === 'en_ruta' ? '<button class="ok" onclick="cambiarEstado(\'' + p.id + '\',\'entregado\')">Marcar entregado</button>' : '') +
  '</div>' +
'</div>';
EOF

node -e 'const fs=require("fs"),l=fs.readFileSync("server-despacho.mjs","utf8").split("\n"),t=fs.readFileSync("tarjeta.js","utf8");l.splice(117,17,t);fs.writeFileSync("server-despacho.mjs",l.join("\n"));' && node --check server-despacho.mjs && nohup node server-despacho.mjs > despacho.log 2>&1 &
nl -ba server-despacho.mjs | sed -n '115,140p'
node -e 'const fs=require("fs"),l=fs.readFileSync("server-despacho.mjs","utf8").split("\n");l.splice(130,1,"        }).join(\"\");","      } catch (e) {");fs.writeFileSync("server-despacho.mjs",l.join("\n"));' && node --check server-despacho.mjs && pkill -9 -f "server-despacho.mjs"; nohup node server-despacho.mjs > despacho.log 2>&1 &
node -e 'const fs=require("fs"),h=fs.readFileSync("server-despacho.mjs","utf8"),s=h.split("<script>")[1].split("</script>")[0];new Function(s);console.log("JS NAVEGADOR 100% OK");'
nl -ba server-despacho.mjs | sed -n '100,120p'
sed -i '117s|$| : "Pedido confirmado";|' server-despacho.mjs && node -e 'const fs=require("fs"),h=fs.readFileSync("server-despacho.mjs","utf8"),s=h.split("<script>")[1].split("</script>")[0];new Function(s);console.log("JS NAVEGADOR 100% OK");' && pkill -9 -f "server-despacho.mjs"; nohup node server-despacho.mjs > despacho.log 2>&1 &
sed -i "s|\\\\'|'|g" server-despacho.mjs && node -e 'const fs=require("fs"),h=fs.readFileSync("server-despacho.mjs","utf8"),s=h.split("<script>")[2].split("</script>")[0];new Function(s);console.log("SCRIPT 2 OK");' && pkill -9 -f "server-despacho.mjs"; nohup node server-despacho.mjs > despacho.log 2>&1 &
cat << 'EOF' > tarjeta.js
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
EOF

node -e 'const fs=require("fs"),l=fs.readFileSync("server-despacho.mjs","utf8").split("\n"),t=fs.readFileSync("tarjeta.js","utf8").replace(/`/g,"\\`").replace(/\$\{/g,"\\${");l.splice(117,14,t);fs.writeFileSync("server-despacho.mjs",l.join("\n"));' && node --check server-despacho.mjs && pkill -9 -f "server-despacho.mjs"; nohup node server-despacho.mjs > despacho.log 2>&1 &
sed -i 's|https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png|https://{s}about:sanitized{z}/{x}/{y}{r}.png|' server-despacho.mjs && pkill -9 -f "server-despacho.mjs"; nohup node server-despacho.mjs > despacho.log 2>&1 &
nl -ba server-despacho.mjs | sed -n '85,145p'
sed -i '131s|^|    }).join("");|' server-despacho.mjs && pkill -9 -f "server-despacho.mjs"; nohup node server-despacho.mjs > despacho.log 2>&1 &
ps aux | grep server.mjs
kill 15356
TELEGRAM_BOT_TOKEN="9102586676:AAEbtykVOWa6MDGWCzg2KS68CJfTOLanoCo" TELEGRAM_CHAT_ID="9269949108" node server.mjs &
orejasj2k
orejas
grep -n -i -E "telegram|sendmessage|chat_id|shiftid" server.mjs
curl -s -X POST "https://api.telegram.org/bot9102586676:AAEbtykVOWa6MDGWCzg2KS68CJfTOLanoCo/sendMessage" -d "chat_id=9269949108" -d "text=Prueba desde server ¡Ya voy!"
cat << 'EOF' > patch_server.mjs
import fs from 'fs';

let code = fs.readFileSync('server.mjs', 'utf8');

code = code.replace(
  /shiftId:\s*shift\.shiftId/g,
  'shiftId: shift ? shift.shiftId : null'
);

if (!code.includes('enviarTelegram(')) {
  const helper = `
async function enviarTelegram(texto) {
  const token = process.env.TELEGRAM_BOT_TOKEN || "9102586676:AAEbtykVOWa6MDGWCzg2KS68CJfTOLanoCo";
  const chatId = process.env.TELEGRAM_CHAT_ID || "9269949108";
  if (!token || !chatId || !texto) return;
  try {
    await fetch(\`https://api.telegram.org/bot\${token}/sendMessage\`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chat_id: chatId, text: texto })
    });
  } catch (err) {
    console.error("Error enviando a Telegram:", err.message);
  }
}
`;
  code = code.replace(/(import[^\n]+\n)+/, (match) => match + helper);
}

fs.writeFileSync('server.mjs', code, 'utf8');
console.log("Listo: server.mjs actualizado.");
EOF

node patch_server.mjs && rm patch_server.mjs
pkill -f "node server.mjs"
TELEGRAM_BOT_TOKEN="9102586676:AAEbtykVOWa6MDGWCzg2KS68CJfTOLanoCo" TELEGRAM_CHAT_ID="9269949108" node server.mjs &
pkill -f "node" ; sleep 1 ; BOT_FILE=$(ls *.mjs *.js 2>/dev/null | grep -v -E "^server\.mjs$|^patch_server\.mjs$|^fix\.mjs$" | head -n 1) ; TELEGRAM_BOT_TOKEN="9102586676:AAEbtykVOWa6MDGWCzg2KS68CJfTOLanoCo" TELEGRAM_CHAT_ID="9269949108" node server.mjs > server.log 2>&1 & [ -n "$BOT_FILE" ] && TELEGRAM_BOT_TOKEN="9102586676:AAEbtykVOWa6MDGWCzg2KS68CJfTOLanoCo" TELEGRAM_CHAT_ID="9269949108" node "$BOT_FILE" > bot.log 2>&1 & echo "Server y bot ($BOT_FILE) iniciados" ; ps aux | grep node
cat << 'EOF' > set_orejas.mjs
import fs from 'fs';

const files = fs.readdirSync('.').filter(f =>
  (f.endsWith('.mjs') || f.endsWith('.js')) &&
  !['server.mjs', 'patch_server.mjs', 'fix.mjs', 'set_orejas.mjs'].includes(f)
);

for (const file of files) {
  let code = fs.readFileSync(file, 'utf8');
  if (!code.includes('BOT_TRIGGER_WORD')) {
    const header = `const BOT_TRIGGER_WORD = (process.env.BOT_TRIGGER_WORD || "orejas").toLowerCase();\n`;
    code = header + code;
    fs.writeFileSync(file, code, 'utf8');
    console.log("Agregado BOT_TRIGGER_WORD a:", file);
  }
}
EOF

node set_orejas.mjs && rm set_orejas.mjs
pkill -f "node" ; sleep 1 ; BOT_FILE=$(ls *.mjs *.js 2>/dev/null | grep -v -E "^server\.mjs$|^patch_server\.mjs$|^fix\.mjs$|^set_orejas\.mjs$" | head -n 1) ; TELEGRAM_BOT_TOKEN="9102586676:AAEbtykVOWa6MDGWCzg2KS68CJfTOLanoCo" TELEGRAM_CHAT_ID="9269949108" BOT_TRIGGER_WORD="orejas" node server.mjs > server.log 2>&1 & [ -n "$BOT_FILE" ] && TELEGRAM_BOT_TOKEN="9102586676:AAEbtykVOWa6MDGWCzg2KS68CJfTOLanoCo" TELEGRAM_CHAT_ID="9269949108" BOT_TRIGGER_WORD="orejas" node "$BOT_FILE" > bot.log 2>&1 & echo "Iniciados server.mjs y $BOT_FILE con palabra clave: orejas" ; ps aux | grep node
ps aux | grep node ; cat server.log ; echo "--- BOT LOG ---" ; cat bot.log
cat << 'EOF' > fix_dotenv.mjs
import fs from 'fs';

let code = fs.readFileSync('index.js', 'utf8');
code = code.replace(/^\s*import\s+['"]dotenv\/config['"];?\s*$/gm, '');
code = code.replace(/^\s*import\s+dotenv\s+from\s+['"]dotenv['"];?\s*$/gm, '');
code = code.replace(/^\s*dotenv\.config\(\);?\s*$/gm, '');
fs.writeFileSync('index.js', code, 'utf8');
console.log("Listo: eliminado import de dotenv en index.js");
EOF

node fix_dotenv.mjs && rm fix_dotenv.mjs
pkill -f "node" ; sleep 1 ; TELEGRAM_BOT_TOKEN="9102586676:AAEbtykVOWa6MDGWCzg2KS68CJfTOLanoCo" TELEGRAM_CHAT_ID="9269949108" BOT_TRIGGER_WORD="orejas" node server.mjs > server.log 2>&1 & TELEGRAM_BOT_TOKEN="9102586676:AAEbtykVOWa6MDGWCzg2KS68CJfTOLanoCo" TELEGRAM_CHAT_ID="9269949108" BOT_TRIGGER_WORD="orejas" node index.js > bot.log 2>&1 & sleep 1 ; ps aux | grep node ; echo "--- BOT LOG ---" ; cat bot.log
find ~ -maxdepth 3 -name "*bot*" -o -name "*oreja*" -o -name "*facturacion*" 2>/dev/null
ls -la ~ ; cat ~/package.json 2>/dev/null || echo "No hay package.json en ~"
npm install telegraf ; pkill -f "node" ; sleep 1 ; TELEGRAM_BOT_TOKEN="9102586676:AAEbtykVOWa6MDGWCzg2KS68CJfTOLanoCo" TELEGRAM_CHAT_ID="9269949108" BOT_TRIGGER_WORD="orejas" node server.mjs > server.log 2>&1 & TELEGRAM_BOT_TOKEN="9102586676:AAEbtykVOWa6MDGWCzg2KS68CJfTOLanoCo" TELEGRAM_CHAT_ID="9269949108" BOT_TRIGGER_WORD="orejas" node index.js > bot.log 2>&1 & sleep 1 ; ps aux | grep node ; echo "--- BOT LOG ---" ; cat bot.log
npm install @google/genai ; pkill -f "node" ; sleep 1 ; TELEGRAM_BOT_TOKEN="9102586676:AAEbtykVOWa6MDGWCzg2KS68CJfTOLanoCo" TELEGRAM_CHAT_ID="9269949108" BOT_TRIGGER_WORD="orejas" node server.mjs > server.log 2>&1 & TELEGRAM_BOT_TOKEN="9102586676:AAEbtykVOWa6MDGWCzg2KS68CJfTOLanoCo" TELEGRAM_CHAT_ID="9269949108" BOT_TRIGGER_WORD="orejas" node index.js > bot.log 2>&1 & sleep 2 ; ps aux | grep node ; echo "--- BOT LOG ---" ; cat bot.log
tail -n 30 bot.log
cat << 'EOF' > .env
TELEGRAM_TOKEN=9102586676:AAEbtykVOWa6MDGWCzg2KS68CJfTOLanoCo
TELEGRAM_BOT_TOKEN=9102586676:AAEbtykVOWa6MDGWCzg2KS68CJfTOLanoCo
TELEGRAM_CHAT_ID=9269949108
BOT_TRIGGER_WORD=orejas
EOF

pkill -f "node" ; sleep 1 ; TELEGRAM_TOKEN="9102586676:AAEbtykVOWa6MDGWCzg2KS68CJfTOLanoCo" TELEGRAM_BOT_TOKEN="9102586676:AAEbtykVOWa6MDGWCzg2KS68CJfTOLanoCo" TELEGRAM_CHAT_ID="9269949108" BOT_TRIGGER_WORD="orejas" node server.mjs > server.log 2>&1 & TELEGRAM_TOKEN="9102586676:AAEbtykVOWa6MDGWCzg2KS68CJfTOLanoCo" TELEGRAM_BOT_TOKEN="9102586676:AAEbtykVOWa6MDGWCzg2KS68CJfTOLanoCo" TELEGRAM_CHAT_ID="9269949108" BOT_TRIGGER_WORD="orejas" node index.js > bot.log 2>&1 & sleep 2 ; ps aux | grep node ; echo "--- BOT LOG ---" ; cat bot.log
cat << 'EOF' > .env
TELEGRAM_TOKEN=9102586676:AAEbtykVOWa6MDGWCzg2KS68CJfTOLanoCo
TELEGRAM_BOT_TOKEN=9102586676:AAEbtykVOWa6MDGWCzg2KS68CJfTOLanoCo
TELEGRAM_CHAT_ID=9269949108
BOT_TRIGGER_WORD=orejas
GEMINI_API_KEY=TU_GEMINI_API_KEY
EOF

pkill -f "node" ; sleep 1 ; TELEGRAM_TOKEN="9102586676:AAEbtykVOWa6MDGWCzg2KS68CJfTOLanoCo" TELEGRAM_BOT_TOKEN="9102586676:AAEbtykVOWa6MDGWCzg2KS68CJfTOLanoCo" TELEGRAM_CHAT_ID="9269949108" BOT_TRIGGER_WORD="orejas" GEMINI_API_KEY="TU_GEMINI_API_KEY" node server.mjs > server.log 2>&1 & TELEGRAM_TOKEN="9102586676:AAEbtykVOWa6MDGWCzg2KS68CJfTOLanoCo" TELEGRAM_BOT_TOKEN="9102586676:AAEbtykVOWa6MDGWCzg2KS68CJfTOLanoCo" TELEGRAM_CHAT_ID="9269949108" BOT_TRIGGER_WORD="orejas" GEMINI_API_KEY="TU_GEMINI_API_KEY" node index.js > bot.log 2>&1 & sleep 2 ; ps aux | grep node ; echo "--- BOT LOG ---" ; cat bot.log
cat << 'EOF' > .env
TELEGRAM_TOKEN=9102586676:AAEbtykVOWa6MDGWCzg2KS68CJfTOLanoCo
TELEGRAM_BOT_TOKEN=9102586676:AAEbtykVOWa6MDGWCzg2KS68CJfTOLanoCo
TELEGRAM_CHAT_ID=9269949108
BOT_TRIGGER_WORD=orejas
GEMINI_API_KEY=AIza...tu_clave_real
EOF

pkill -f "node" ; sleep 1 ; TELEGRAM_TOKEN="9102586676:AAEbtykVOWa6MDGWCzg2KS68CJfTOLanoCo" TELEGRAM_BOT_TOKEN="9102586676:AAEbtykVOWa6MDGWCzg2KS68CJfTOLanoCo" TELEGRAM_CHAT_ID="9269949108" BOT_TRIGGER_WORD="orejas" GEMINI_API_KEY="AIza...tu_clave_real" node server.mjs > server.log 2>&1 & TELEGRAM_TOKEN="9102586676:AAEbtykVOWa6MDGWCzg2KS68CJfTOLanoCo" TELEGRAM_BOT_TOKEN="9102586676:AAEbtykVOWa6MDGWCzg2KS68CJfTOLanoCo" TELEGRAM_CHAT_ID="9269949108" BOT_TRIGGER_WORD="orejas" GEMINI_API_KEY="AIza...tu_clave_real" node index.js > bot.log 2>&1 & sleep 2 ; ps aux | grep node ; echo "--- BOT LOG ---" ; cat bot.log
ps aux | grep node ; cat bot.log
head -n 60 index.js ; echo "--- .ENV ---" ; cat .env
head -n 35 server.mjs
tail -n 65 index.js
tail -n 45 index.js
grep -n -E "launch|Telegraf|exit|listen" index.js ; echo "--- ULTIMAS 25 DE INDEX.JS ---" ; tail -n 25 index.js
sed -n '1,25p' index.js ; echo "--- FINAL INDEX.JS ---" ; tail -n 20 index.js
read -s -p "Pega tu GEMINI_API_KEY completa y presiona Enter: " KEY_VAL ; echo "" ; cat << EOF > .env
TELEGRAM_TOKEN=9102586676:AAEbtykVOWa6MDGWCzg2KS68CJfTOLanoCo
TELEGRAM_BOT_TOKEN=9102586676:AAEbtykVOWa6MDGWCzg2KS68CJfTOLanoCo
TELEGRAM_CHAT_ID=9269949108
BOT_TRIGGER_WORD=orejas
GEMINI_API_KEY=${KEY_VAL}
EOF

cat << 'EOF' > .env
TELEGRAM_TOKEN=9102586676:AAEbtykVOWa6MDGWCzg2KS68CJfTOLanoCo
TELEGRAM_BOT_TOKEN=9102586676:AAEbtykVOWa6MDGWCzg2KS68CJfTOLanoCo
TELEGRAM_CHAT_ID=9269949108
BOT_TRIGGER_WORD=orejas
GEMINI_API_KEY=TU_CLAVE_AQUI
EOF

pkill -f "node" ; sleep 1 ; set -a ; [ -f .env ] && . ./.env ; set +a ; BOT_TRIGGER_WORD="orejas" node server.mjs > server.log 2>&1 & BOT_TRIGGER_WORD="orejas" node index.js > bot.log 2>&1 & sleep 2 ; ps aux | grep node ; echo "--- BOT LOG ---" ; cat bot.log
grep -n "const ai =" index.js | cut -d: -f1 | xargs -I{} sed -n '{},$p' index.js
cat << 'EOF' > .env
TELEGRAM_TOKEN=9102586676:AAEbtykVOWa6MDGWCzg2KS68CJfTOLanoCo
TELEGRAM_BOT_TOKEN=9102586676:AAEbtykVOWa6MDGWCzg2KS68CJfTOLanoCo
TELEGRAM_CHAT_ID=9269949108
BOT_TRIGGER_WORD=orejas
GEMINI_API_KEY=AQUI_VA_TU_CLAVE_REAL
EOF

grep -n -E "bot\.launch|bot\.stop|process\.on|process\.exit" index.js || true
tail -n 20 index.js
tail -n 30 index.js
grep -q "bot.launch" index.js || cat << 'EOF' >> index.js

bot.launch({ dropPendingUpdates: true }).then(() => {
  console.log("Bot facturacionYAVOY activo con trigger:", BOT_TRIGGER_WORD);
});

process.once("SIGINT", () => bot.stop("SIGINT"));
process.once("SIGTERM", () => bot.stop("SIGTERM"));
EOF

grep -q "bot.launch" index.js || cat << 'EOF' >> index.js

bot.launch({ dropPendingUpdates: true }).then(() => {
  console.log("Bot facturacionYAVOY activo con trigger:", BOT_TRIGGER_WORD);
});

process.once("SIGINT", () => bot.stop("SIGINT"));
process.once("SIGTERM", () => bot.stop("SIGTERM"));
EOF

grep -q "bot.launch" index.js || cat << 'EOF' >> index.js

bot.launch({ dropPendingUpdates: true }).then(() => {
  console.log("Bot facturacionYAVOY activo con trigger:", BOT_TRIGGER_WORD);
});

process.once("SIGINT", () => bot.stop("SIGINT"));
process.once("SIGTERM", () => bot.stop("SIGTERM"));
EOF

grep -q "bot.launch" index.js || cat << 'EOF' >> index.js

bot.launch({ dropPendingUpdates: true }).then(() => {
  console.log("Bot facturacionYAVOY activo con trigger:", BOT_TRIGGER_WORD);
});

process.once("SIGINT", () => bot.stop("SIGINT"));
process.once("SIGTERM", () => bot.stop("SIGTERM"));
EOF

cat << 'EOF' > .env
TELEGRAM_TOKEN=9102586676:AAEbtykVOWa6MDGWCzg2KS68CJfTOLanoCo
TELEGRAM_BOT_TOKEN=9102586676:AAEbtykVOWa6MDGWCzg2KS68CJfTOLanoCo
TELEGRAM_CHAT_ID=9269949108
BOT_TRIGGER_WORD=orejas
GEMINI_API_KEY=AQUI_VA_TU_CLAVE_REAL
EOF

pkill -f "node" ; sleep 1 ; set -a ; [ -f .env ] && . ./.env ; set +a ; BOT_TRIGGER_WORD="orejas" node server.mjs > server.log 2>&1 & BOT_TRIGGER_WORD="orejas" node index.js > bot.log 2>&1 & sleep 2 ; ps aux | grep node ; echo "--- BOT LOG ---" ; cat bot.log
sleep 2 ; ps aux | grep node ; echo "--- BOT LOG ---" ; tail -n 20 bot.log ; echo "--- SERVER LOG ---" ; tail -n 20 server.log
pkill -f "node" ; sleep 1 ; set -a ; [ -f .env ] && . ./.env ; set +a ; BOT_TRIGGER_WORD="orejas" node server.mjs > server.log 2>&1 & BOT_TRIGGER_WORD="orejas" node index.js > bot.log 2>&1 & sleep 2 ; ps aux | grep node
orejasbaw
orejas
ps aux | grep node ; echo "--- BOT LOG ---" ; tail -n 30 bot.log ; echo "--- SERVER LOG ---" ; tail -n 20 server.log
tail -n 25 bot.log
pkill -9 -f "node" ; sleep 3 ; pgrep -af node || echo "Ningún proceso node corriendo aquí"
curl -s "https://api.telegram.org/bot9102586676:AAEbtykVOWa6MDGWCzg2KS68CJfTOLanoCo/deleteWebhook?drop_pending_updates=true" ; echo "" ; sleep 10
set -a ; [ -f .env ] && . ./.env ; set +a ; BOT_TRIGGER_WORD="orejas" node server.mjs > server.log 2>&1 & BOT_TRIGGER_WORD="orejas" node index.js > bot.log 2>&1 & sleep 4 ; pgrep -af node ; echo "--- BOT LOG ---" ; tail -n 20 bot.log
orejas
pgrep -af node ; tail -n 25 server.log
orejas
grep -n -E "app\.(get|post|put|patch|delete)|domicil|pedido|asignar|resumen" server.mjs | head -n 50
grep -n -E "app\.(get|post|put|patch|delete)|express\.json|domicil|pedido|asignar|tienda|resumen" server.mjs | head -n 60
nl -ba server.mjs | sed -n '1,80p'
nl -ba server.mjs | sed -n '165,205p'
async function asignarDomicilioEnServer(datos, storeId = "tienda-ferre") {
}
grep -n -E "orejas|BOT_TRIGGER_WORD|assign-delivery|3000|127\.0\.0\.1" index.js | head -n 40
nl -ba index.js | sed -n '1,45p' ; echo "---" ; nl -ba index.js | sed -n '115,175p'
grep -n -E "bot\.on|BOT_TRIGGER_WORD|trigger|assign-delivery|fetch|axios" index.js ; nl -ba index.js | sed -n '75,116p'
