import fs from "node:fs";

const ruta = "server-despacho.mjs";
let codigo = fs.readFileSync(ruta, "utf8");

codigo = codigo.replace(
  /if \(req\.method === "POST" && req\.url === "\/api\/validar-llave"\) \{[\s\S]*?return;\s*\n\s*\}/,
  [
    'if (req.method === "POST" && req.url === "/api/validar-llave") {',
    '      let bodyRaw = "";',
    '      req.on("data", chunk => { bodyRaw += chunk; });',
    '      req.on("end", () => {',
    '        if (res.headersSent || res.writableEnded) return;',
    '        try {',
    '          const parsed = JSON.parse(bodyRaw || "{}");',
    '          const codIngresado = parsed.codigo || "";',
    '          const confirmarRuta = !!parsed.confirmarRuta;',
    '          const encontrada = buscarPedidoPorCodigoYVY(pedidos || [], codIngresado);',
    '          if (!encontrada) {',
    '            res.writeHead(404, { "Content-Type": "application/json; charset=utf-8" });',
    '            res.end(JSON.stringify({ ok: false, error: "Código no encontrado" }));',
    '            return;',
    '          }',
    '          const idx = pedidos.findIndex(p => p.id === encontrada.id);',
    '          let actualizado = adjuntarDatosLlaveYVY(encontrada);',
    '          if (confirmarRuta) {',
    '            const repNombre = (actualizado.repartidor && actualizado.repartidor.nombre) || "Mateo (Domiciliario)";',
    '            actualizado = adjuntarDatosLlaveYVY({',
    '              ...actualizado,',
    '              estado: "en_ruta",',
    '              salioARutaEn: new Date().toISOString(),',
    '              repartidor: { ...(actualizado.repartidor || {}), nombre: repNombre, estado: "ocupado" }',
    '            });',
    '            if (idx !== -1) pedidos[idx] = actualizado;',
    '          }',
    '          res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });',
    '          res.end(JSON.stringify({ ok: true, pedido: actualizado }));',
    '        } catch (err) {',
    '          if (!res.headersSent && !res.writableEnded) {',
    '            res.writeHead(400, { "Content-Type": "application/json; charset=utf-8" });',
    '            res.end(JSON.stringify({ ok: false, error: "Solicitud inválida" }));',
    '          }',
    '        }',
    '      });',
    '      return;',
    '    }'
  ].join("\n")
);

fs.writeFileSync(ruta, codigo, "utf8");
console.log("OK: blindaje de headers aplicado");
