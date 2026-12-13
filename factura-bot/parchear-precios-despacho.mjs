import fs from "node:fs";

const ruta = "index.js";
let codigo = fs.readFileSync(ruta, "utf8");

const bloquePreciosYExtractor = String.raw`const PRECIOS_BASE_YVY = [
  { patron: /hamburguesa/i, precio: 16000 },
  { patron: /perro|hot\s*dog/i, precio: 12000 },
  { patron: /papas/i, precio: 7000 },
  { patron: /gaseosa|refresco|coca|cola|jugo|bebida/i, precio: 4500 },
  { patron: /pizza/i, precio: 18000 },
  { patron: /arepa/i, precio: 8000 }
];
const PRECIO_DEFAULT_YVY = 8000;

function obtenerPrecioBaseItem(nombreItem) {
  const limpio = String(nombreItem || "").trim();
  for (const entrada of PRECIOS_BASE_YVY) {
    if (entrada.patron.test(limpio)) return entrada.precio;
  }
  return PRECIO_DEFAULT_YVY;
}

function recolectarTextosConversacion(s) {
  const textos = [];
  if (!s || typeof s !== "object") return textos;

  const directo = [
    s.pedidoActual && (s.pedidoActual.resumen || s.pedidoActual.texto || s.pedidoActual.detalle || s.pedidoActual.pedido),
    s.ultimoResumenYVY,
    s.resumenPedido,
    s.resumen,
    s.ultimoTextoPedido
  ];
  for (const t of directo) {
    if (typeof t === "string" && t.trim()) textos.push(t);
  }

  for (const k of Object.keys(s)) {
    const val = s[k];
    if (Array.isArray(val)) {
      const ultimos = val.slice(-15);
      for (const item of ultimos) {
        if (typeof item === "string") {
          if (item.trim()) textos.push(item);
        } else if (item && typeof item === "object") {
          const cand = item.texto || item.text || item.content || item.contenido || item.mensaje || item.message || item.body || (item.parts && Array.isArray(item.parts) ? item.parts.map(p => (typeof p === "string" ? p : (p && p.text) || "")).join("\n") : "");
          if (typeof cand === "string" && cand.trim()) textos.push(cand);
        }
      }
    }
  }
  return textos;
}

function extraerDatosDespacho(s, cod) {
  const candidatosTexto = recolectarTextosConversacion(s);

  const resumenConMarca = [...candidatosTexto].reverse().find((t) =>
    /LISTO_PARA_CONFIRMAR|dir(?:ecci[oó]n)?\s*[:*]|productos?\s*[:*]/i.test(t)
  );

  const texto = resumenConMarca || candidatosTexto[candidatosTexto.length - 1] || "";

  let direccion = (s && (s.direccion || s.direccionEntrega || (s.pedidoActual && (s.pedidoActual.direccion || s.pedidoActual.direccionEntrega)))) || "";
  if (!direccion) {
    const matchDir = texto.match(/dir(?:ecci[oó]n)?(?:\s+de\s+entrega)?\s*[:*]+\s*([^\n]+)/i);
    if (matchDir && matchDir[1]) {
      direccion = matchDir[1]
        .replace(/\*+/g, "")
        .replace(/\[[^\]]+\]/g, "")
        .replace(/\s*(?:¿me confirmas|confirmar|c[oó]digo|total|notas?).*$/i, "")
        .trim();
    }
  }
  if (!direccion) direccion = "Pereira, Risaralda";

  const esRuido = (str) => {
    const t = String(str || "").replace(/\[[^\]]+\]/g, "").trim();
    if (!t) return true;
    if (/^(dir(?:ecci[oó]n)?|los lagos|manzana|casa|barrio|c[oó]digo|total|subtotal|domicilio|env[ií]o|notas?|observaciones?|m[eé]todo|pago|estado)\b/i.test(t)) return true;
    if (/^(¿?me confirmas|todo est[aá] perfecto|solo dime|confirma|si necesitas|me avisas|gracias|hola|pedido confirmado|aqu[ií] estoy|para darle luz)/i.test(t)) return true;
    if (/^\d+$/.test(t)) return true;
    if (t.length > 90) return true;
    return false;
  };

  let items = Array.isArray(s && s.items) && s.items.length
    ? s.items
    : (Array.isArray(s && s.pedidoActual && s.pedidoActual.items) && s.pedidoActual.items.length
        ? s.pedidoActual.items
        : []);

  if (!items.length) {
    const lineas = texto.split(/\r?\n/);
    let recolectando = false;
    const rawFragmentos = [];

    for (const rawLinea of lineas) {
      const limpia = rawLinea.replace(/\[[^\]]+\]/g, "").replace(/\*+/g, "").replace(/^[\s\-•*]+/, "").trim();
      if (!limpia) continue;

      if (/^(productos?|ítems?|items?|pedido)\s*:/i.test(limpia)) {
        const mEnc = limpia.match(/^(?:productos?|ítems?|items?|pedido)\s*:\s*(.*)$/i);
        recolectando = true;
        if (mEnc && mEnc[1] && !/^(n\/a|ninguno|ninguna)$/i.test(mEnc[1].trim())) {
          rawFragmentos.push(mEnc[1]);
        }
        continue;
      }

      if (recolectando) {
        if (/^(dir(?:ecci[oó]n)?|notas?|observaciones?|total|subtotal|domicilio|env[ií]o|c[oó]digo|m[eé]todo|pago|estado|¿?me confirmas)\b/i.test(limpia)) {
          break;
        }
        rawFragmentos.push(limpia);
      }
    }

    if (!rawFragmentos.length) {
      for (const rawLinea of lineas) {
        const tieneVineta = /^\s*[-•*]\s+/.test(rawLinea);
        const limpia = rawLinea.replace(/\[[^\]]+\]/g, "").replace(/\*+/g, "").replace(/^[\s\-•*]+/, "").trim();
        if (!limpia || esRuido(limpia)) continue;
        if (tieneVineta || /^\d+\s*x?\s+[a-záéíóúñ]/i.test(limpia)) {
          rawFragmentos.push(limpia);
        }
      }
    }

    const candidatos = [];
    for (const frag of rawFragmentos) {
      const porComa = frag.split(",");
      for (const p of porComa) {
        const porY = p.split(/\s+\by\b\s+(?=\d+\s*x?\s+|[a-záéíóúñ])/i);
        candidatos.push(...porY);
      }
    }

    items = candidatos
      .map((parte) => parte.replace(/\[[^\]]+\]/g, "").replace(/\*+/g, "").replace(/^[\s\-•*]+/, "").replace(/[.,;]+$/, "").trim())
      .filter((parte) => parte && !/^(n\/a|ninguno|ninguna)$/i.test(parte) && !esRuido(parte))
      .map((parte) => {
        let precioItem = 0;
        const mPrecio = parte.match(/\$\s*([\d.,]+)/);
        if (mPrecio && mPrecio[1]) {
          const val = Number(mPrecio[1].replace(/[^\d]/g, ""));
          if (!Number.isNaN(val)) precioItem = val;
        }
        const sinPrecio = parte.replace(/[-–]?\s*\$?\s*[\d.,]+\s*$/, "").trim();
        const mCant = sinPrecio.match(/^(\d+)\s*x?\s+(.+)$/i);
        const cantidad = mCant ? (Number(mCant[1]) || 1) : 1;
        const nombre = mCant ? mCant[2].trim() : (sinPrecio || parte);
        if (!precioItem) {
          precioItem = obtenerPrecioBaseItem(nombre);
        }
        return {
          cantidad,
          nombre,
          precio: precioItem
        };
      });
  } else {
    items = items.map((it) => {
      const cantidad = Number(it.cantidad) || 1;
      const nombre = String(it.nombre || "").trim();
      const precio = Number(it.precio) > 0 ? Number(it.precio) : obtenerPrecioBaseItem(nombre);
      return { ...it, cantidad, nombre, precio };
    });
  }

  let total = Number((s && s.total) || (s && s.pedidoActual && s.pedidoActual.total) || 0);
  if (!total) {
    const matchTot = texto.match(/total\s*[:*]*\s*\$?\s*([\d.,]+)/i);
    if (matchTot && matchTot[1]) {
      const limpio = Number(matchTot[1].replace(/[^\d]/g, ""));
      if (!Number.isNaN(limpio)) total = limpio;
    }
  }
  if (!total && items.length) {
    total = items.reduce((acc, it) => acc + (Number(it.precio) || 0) * (Number(it.cantidad) || 1), 0);
  }

  return {
    id: cod,
    cliente: (s && (s.nombre || s.cliente)) || "Cliente",
    telefono: (s && s.telefono) || "",
    direccion,
    items,
    total,
    estado: "confirmado"
  };
}

`;

if (!codigo.includes("const PRECIOS_BASE_YVY")) {
  const ancla = "sincronizarPedidoNube(";
  const idx = codigo.indexOf(ancla);
  if (idx === -1) throw new Error("No se encontro sincronizarPedidoNube( en index.js");
  const fnIdx = codigo.lastIndexOf("function ", idx);
  const asyncFnIdx = codigo.lastIndexOf("async function ", idx);
  const posInsercion = Math.max(fnIdx, asyncFnIdx);
  if (posInsercion === -1) throw new Error("No se pudo ubicar la funcion contenedora");
  codigo = codigo.slice(0, posInsercion) + bloquePreciosYExtractor + codigo.slice(posInsercion);
}

const inicioLlamada = codigo.indexOf("sincronizarPedidoNube(");
if (inicioLlamada === -1) throw new Error("No se encontro sincronizarPedidoNube(");

let profundidad = 0;
let enComilla = null;
let escape = false;
let finLlamada = -1;

for (let i = inicioLlamada + "sincronizarPedidoNube".length; i < codigo.length; i++) {
  const ch = codigo[i];
  if (escape) {
    escape = false;
    continue;
  }
  if (ch === "\\") {
    escape = true;
    continue;
  }
  if (enComilla) {
    if (ch === enComilla) enComilla = null;
    continue;
  }
  if (ch === "'" || ch === '"' || ch === "`") {
    enComilla = ch;
    continue;
  }
  if (ch === "(") profundidad++;
  else if (ch === ")") {
    profundidad--;
    if (profundidad === 0) {
      finLlamada = i;
      break;
    }
  }
}

if (finLlamada === -1) throw new Error("No se encontro el cierre de sincronizarPedidoNube(");

codigo =
  codigo.slice(0, inicioLlamada) +
  "sincronizarPedidoNube(extraerDatosDespacho(s, cod), { endpointUrl: process.env.DESPACHO_ENDPOINT || null })" +
  codigo.slice(finLlamada + 1);

fs.writeFileSync(ruta, codigo, "utf8");
console.log("OK: extractor conectado al historial de conversacion");
