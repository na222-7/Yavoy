import fs from "node:fs";

const ruta = "server-despacho.mjs";
let codigo = fs.readFileSync(ruta, "utf8");

codigo = codigo.replace(
  /\s*if \(req\.method === "POST" && req\.url === "\/api\/validar-llave"\) \{[\s\S]*?return;\s*\n\s*\}\n?/g,
  "\n"
);

const handlerValidar = [
  '    if (req.method === "POST" && req.url === "/api/validar-llave") {',
  '      let bodyRaw = "";',
  '      req.on("data", (chunk) => { bodyRaw += chunk; });',
  '      req.on("end", () => {',
  '        if (res.headersSent || res.writableEnded) return;',
  '        try {',
  '          const parsed = JSON.parse(bodyRaw || "{}");',
  '          const codIngresado = parsed.codigo || "";',
  '          const confirmarRuta = !!parsed.confirmarRuta;',
  '          const listaActual = typeof leerPedidos === "function" ? leerPedidos() : (Array.isArray(globalThis.pedidos) ? globalThis.pedidos : []);',
  '          const encontrada = buscarPedidoPorCodigoYVY(listaActual, codIngresado);',
  '          if (!encontrada) {',
  '            res.writeHead(404, { "Content-Type": "application/json; charset=utf-8" });',
  '            res.end(JSON.stringify({ ok: false, error: "Código no encontrado" }));',
  '            return;',
  '          }',
  '          let actualizado = adjuntarDatosLlaveYVY(encontrada);',
  '          if (confirmarRuta) {',
  '            const repNombre = (actualizado.repartidor && actualizado.repartidor.nombre) || "Mateo (Domiciliario)";',
  '            actualizado = adjuntarDatosLlaveYVY({',
  '              ...actualizado,',
  '              estado: "en_ruta",',
  '              salioARutaEn: new Date().toISOString(),',
  '              repartidor: { ...(actualizado.repartidor || {}), nombre: repNombre, estado: "ocupado" }',
  '            });',
  '            const nuevaLista = listaActual.map((p) => (p && p.id === encontrada.id ? actualizado : p));',
  '            if (typeof guardarPedidos === "function") guardarPedidos(nuevaLista);',
  '            else if (typeof escribirPedidos === "function") escribirPedidos(nuevaLista);',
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
].join("\n");

const ancla404 = 'res.end(JSON.stringify({ ok: false, error: "Ruta no encontrada" }));';
const idx404 = codigo.indexOf(ancla404);
if (idx404 === -1) throw new Error("No se encontro Ruta no encontrada");

const inicioLinea404 = codigo.lastIndexOf("\n", idx404);
codigo = codigo.slice(0, inicioLinea404 + 1) + handlerValidar + "\n" + codigo.slice(inicioLinea404 + 1);

fs.writeFileSync(ruta, codigo, "utf8");
console.log("OK: /api/validar-llave instalado limpiamente");
