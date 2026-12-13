import fs from "node:fs";

const ruta = "server-despacho.mjs";
let codigo = fs.readFileSync(ruta, "utf8");

const marcador = 'if (req.method === "POST" && req.url === "/api/validar-llave")';
const primerIdx = codigo.indexOf(marcador);
const segundoIdx = primerIdx !== -1 ? codigo.indexOf(marcador, primerIdx + marcador.length) : -1;

if (primerIdx !== -1) {
  let inicioCorte = codigo.lastIndexOf("\n", primerIdx);
  if (inicioCorte === -1) inicioCorte = primerIdx;

  // Buscar el final del bloque (o del segundo bloque si existe)
  let puntoBusqueda = segundoIdx !== -1 ? segundoIdx : primerIdx;
  let finBloque = codigo.indexOf("\n    }\n", puntoBusqueda);
  if (finBloque !== -1) {
    finBloque = finBloque + "\n    }\n".length;
  } else {
    finBloque = codigo.length;
  }

  const bloqueLimpio = [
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
    '    }',
    ''
  ].join("\n");

  codigo = codigo.slice(0, inicioCorte + 1) + bloqueLimpio + codigo.slice(finBloque);
  fs.writeFileSync(ruta, codigo, "utf8");
  console.log("OK: bloque /api/validar-llave unificado y limpio");
} else {
  console.log("No se encontro el bloque /api/validar-llave");
}
