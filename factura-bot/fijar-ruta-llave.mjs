import fs from "node:fs";

const ruta = "server-despacho.mjs";
let codigo = fs.readFileSync(ruta, "utf8");

// Quitar insercion previa si quedo mal ubicada
codigo = codigo.replace(
  /\/\/ === VALIDADOR DE LLAVE \/ CODIGO DE REPARTIDOR EN TIENDA \(YVY\) ===[\s\S]*?console\.log\('MOD_VALIDADOR_LLAVE_YVY_LISTO'\);/,
  ""
);
codigo = codigo.replace(
  /\s*if \(req\.method === "POST" && req\.url === "\/api\/validar-llave"\) \{[\s\S]*?\/\/ MOD_CONECTAR_VALIDADOR_RUTA_YVY/,
  ""
);

const bloqueFunciones = [
  "",
  "// === VALIDADOR DE LLAVE / CODIGO DE REPARTIDOR EN TIENDA (YVY) ===",
  "function generarLlavePedidoYVY(seedStr) {",
  "  const base = String(seedStr || 'YVY-000000');",
  "  let hash = 0;",
  "  for (let i = 0; i < base.length; i++) {",
  "    hash = (hash * 31 + base.charCodeAt(i)) % 9000;",
  "  }",
  "  return String(1000 + hash);",
  "}",
  "function resumirCodigosPedidoYVY(pedido) {",
  "  const id = String((pedido && pedido.id) || 'YVY-000000');",
  "  const llave = String((pedido && pedido.llaveRecogida) || generarLlavePedidoYVY(id));",
  "  const tel = String((pedido && pedido.telefono) || (pedido && pedido.cliente && pedido.cliente.telefono) || '');",
  "  return {",
  "    codigoPedido: id,",
  "    llaveRecogida: llave,",
  "    terminacionPedido: id.slice(-4),",
  "    terminacionLlave: llave.slice(-2),",
  "    terminacionTelefono: tel.replace(/\\D/g, '').slice(-4) || 'N/A'",
  "  };",
  "}",
  "function adjuntarDatosLlaveYVY(pedido) {",
  "  const id = String((pedido && pedido.id) || 'YVY-000000');",
  "  const llaveRecogida = (pedido && pedido.llaveRecogida) || generarLlavePedidoYVY(id);",
  "  return { ...pedido, llaveRecogida, codigosAsociados: resumirCodigosPedidoYVY({ ...pedido, id, llaveRecogida }) };",
  "}",
  "function buscarPedidoPorCodigoYVY(listaPedidos, codigoIngresado) {",
  "  const limpio = String(codigoIngresado || '').trim().toUpperCase();",
  "  if (!limpio || !Array.isArray(listaPedidos)) return null;",
  "  return listaPedidos.find((p) => {",
  "    const enr = adjuntarDatosLlaveYVY(p);",
  "    const id = String(enr.id || '').toUpperCase();",
  "    const llave = String(enr.llaveRecogida || '').toUpperCase();",
  "    const sufPedido = String(enr.codigosAsociados.terminacionPedido || '').toUpperCase();",
  "    return llave === limpio || id === limpio || id.endsWith(limpio) || sufPedido === limpio;",
  "  }) || null;",
  "}",
  "console.log('MOD_VALIDADOR_LLAVE_YVY_LISTO');"
].join("\n");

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
  '          res.writeHead(400, { "Content-Type": "application/json; charset=utf-8" });',
  '          res.end(JSON.stringify({ ok: false, error: "Solicitud inválida" }));',
  '        }',
  '      });',
  '      return;',
  '    }'
].join("\n");

const anclaServer = "const server = http.createServer(";
const idxServer = codigo.indexOf(anclaServer);
if (idxServer === -1) throw new Error("No se encontro http.createServer");

codigo = codigo.slice(0, idxServer) + bloqueFunciones + "\n\n" + codigo.slice(idxServer);

const ancla404 = 'res.end(JSON.stringify({ ok: false, error: "Ruta no encontrada" }));';
const idx404 = codigo.indexOf(ancla404);
if (idx404 === -1) throw new Error("No se encontro Ruta no encontrada");

const inicioLinea404 = codigo.lastIndexOf("\n", idx404);
codigo = codigo.slice(0, inicioLinea404 + 1) + handlerValidar + "\n" + codigo.slice(inicioLinea404 + 1);

fs.writeFileSync(ruta, codigo, "utf8");
console.log("OK: ruta /api/validar-llave corregida");
