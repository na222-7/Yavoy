import fs from "node:fs";

const ruta = "index.js";
let codigo = fs.readFileSync(ruta, "utf8");

const helperDebug = String.raw`function inspeccionarEstadoPedido(s) {
  try {
    if (!s || typeof s !== "object") return;
    console.log("=== PEDIDO ACTUAL ===", JSON.stringify(s.pedidoActual, null, 2));
    const posiblesListas = ["mensajes", "historial", "conversacion", "chat", "log", "turnos", "ultimaRespuesta"];
    for (const k of posiblesListas) {
      if (s[k] !== undefined) {
        const val = Array.isArray(s[k]) ? s[k].slice(-5) : s[k];
        console.log("=== CAMPO " + k + " ===", JSON.stringify(val, null, 2));
      }
    }
  } catch (e) {
    console.log("=== ERROR INSPECCION s ===", e.message);
  }
}

`;

if (!codigo.includes("function inspeccionarEstadoPedido(")) {
  const ancla = "sincronizarPedidoNube(";
  const idx = codigo.indexOf(ancla);
  if (idx === -1) throw new Error("No se encontro sincronizarPedidoNube(");
  const fnIdx = codigo.lastIndexOf("function ", idx);
  const asyncFnIdx = codigo.lastIndexOf("async function ", idx);
  const posInsercion = Math.max(fnIdx, asyncFnIdx);
  if (posInsercion === -1) throw new Error("No se pudo ubicar la funcion contenedora");
  codigo = codigo.slice(0, posInsercion) + helperDebug + codigo.slice(posInsercion);
}

const idxSync = codigo.indexOf("sincronizarPedidoNube(");
if (idxSync === -1) throw new Error("No se encontro sincronizarPedidoNube(");

const lineStart = codigo.lastIndexOf("\n", idxSync) + 1;
codigo = codigo.slice(0, lineStart) + "  inspeccionarEstadoPedido(s);\n" + codigo.slice(lineStart);

fs.writeFileSync(ruta, codigo, "utf8");
console.log("OK: debug focalizado listo");
