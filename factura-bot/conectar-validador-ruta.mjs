import fs from "node:fs";

const ruta = "server-despacho.mjs";
let codigo = fs.readFileSync(ruta, "utf8");

if (!codigo.includes("MOD_CONECTAR_VALIDADOR_RUTA_YVY")) {
  // 1. Inyectar htmlValidadorLlaveYVY en GET /
  codigo = codigo.replace(
    'res.end(HTML_PAGE);',
    'const htmlConLlave = String(HTML_PAGE || "").includes("</body>") ? String(HTML_PAGE).replace("</body>", htmlValidadorLlaveYVY + "</body>") : String(HTML_PAGE || "") + htmlValidadorLlaveYVY; res.end(htmlConLlave);'
  );

  // 2. Adjuntar llave a pedidos en GET /api/pedidos
  codigo = codigo.replace(
    'res.end(JSON.stringify(pedidos));',
    'const pedidosConLlave = Array.isArray(pedidos) ? pedidos.map(p => adjuntarDatosLlaveYVY(p)) : pedidos; res.end(JSON.stringify(pedidosConLlave));'
  );

  // 3. Agregar ruta POST /api/validar-llave antes del 404 final
  const handlerValidar = [
    '    if (req.method === "POST" && req.url === "/api/validar-llave") {',
    '      let bodyRaw = "";',
    '      req.on("data", chunk => { bodyRaw += chunk; });',
    '      req.on("end", () => {',
    '        try {',
    '          const parsed = JSON.parse(bodyRaw || "{}");',
    '          const codIngresado = parsed.codigo || "";',
    '          const confirmarRuta = !!parsed.confirmarRuta;',
    '          const encontrada = buscarPedidoPorCodigoYVY(pedidos || [], codIngresado);',
    '          if (!encontrada) {',
    '            res.writeHead(404, { "Content-Type": "application/json" });',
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
    '          res.writeHead(200, { "Content-Type": "application/json" });',
    '          res.end(JSON.stringify({ ok: true, pedido: actualizado }));',
    '        } catch (err) {',
    '          res.writeHead(400, { "Content-Type": "application/json" });',
    '          res.end(JSON.stringify({ ok: false, error: "Solicitud inválida" }));',
    '        }',
    '      });',
    '      return;',
    '    }',
    '    // MOD_CONECTAR_VALIDADOR_RUTA_YVY'
  ].join("\n");

  codigo = codigo.replace(
    'res.end(JSON.stringify({ ok: false, error: "Ruta no encontrada" }));',
    handlerValidar + '\n    res.end(JSON.stringify({ ok: false, error: "Ruta no encontrada" }));'
  );
}

fs.writeFileSync(ruta, codigo, "utf8");
console.log("OK: validador conectado a GET /, GET /api/pedidos y POST /api/validar-llave");
