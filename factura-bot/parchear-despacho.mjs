import fs from "node:fs";

const ruta = "index.js";
let codigo = fs.readFileSync(ruta, "utf8");

const helper = String.raw`const PRECIOS_BASE_YVY = [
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

function extraerDatosDespacho(s, cod) {
  const texto = String(
    (s && s.pedidoActual && (s.pedidoActual.resumen || s.pedidoActual.texto)) ||
    (s && s.ultimoResumenYVY) ||
    ""
  );

  let direccion = (s && (s.direccion || (s.pedidoActual && s.pedidoActual.direccion))) || "";
  if (!direccion) {
    const matchDir = texto.match(/dir(?:ecci[oó]n)?(?:\s+de\s+entrega)?\s*[:*]+\s*([^\n]+)/i);
    if (matchDir && matchDir[1]) {
      direccion = matchDir[1]
        .replace(/\*+/g, "")
        .replace(/\s*(?:¿me confirmas|confirmar|c[oó]digo|total|notas?).*$/i, "")
        .trim();
    }
  }
  if (!direccion) direccion = "Pereira, Risaralda";

  const esRuido = (str) => {
    const t = String(str || "").trim();
    if (!t) return true;
    if (/^(dir(?:ecci[oó]n)?|los lagos|manzana|casa|barrio|c[oó]digo|total|subtotal|domicilio|env[ií]o|notas?|observaciones?|m[eé]todo|pago|estado)\b/i.test(t)) return true;
    if (/^(¿?me confirmas|todo est[aá] perfecto|solo dime|confirma|si necesitas|me avisas|gracias|hola|pedido confirmado)/i.test(t)) return true;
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
      const limpia = rawLinea.replace(/\*+/g, "").replace(/^[\s\-•]+/, "").trim();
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
        const limpia = rawLinea.replace(/\*+/g, "").replace(/^[\s\-•]+/, "").trim();
        if (!limpia || esRuido(limpia)) continue;
        if (/^\d+\s*x?\s+[a-záéíóúñ]/i.test(limpia)) {
          rawFragmentos.push(limpia);
        }
      }
    }

    const candidatos = [];
    for (const frag of rawFragmentos) {
      const porComa = frag.split(",");
      for (const p of porComa) {
        const porY = p.split(/\s+\by\b\s+(?=\d+\s*x?\s+)/i);
        candidatos.push(...porY);
      }
    }

    items = candidatos
      .map((parte) => parte.replace(/\*+/g, "").replace(/^[\s\-•]+/, "").replace(/[.,;]+$/, "").trim())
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

if (!codigo.includes("function extraerDatosDespacho(")) {
  const ancla = "sincronizarPedidoNube({";
  const idx = codigo.indexOf(ancla);
  if (idx === -1) throw new Error("No se encontro sincronizarPedidoNube({ en index.js");
  const fnIdx = codigo.lastIndexOf("function ", idx);
  const asyncFnIdx = codigo.lastIndexOf("async function ", idx);
  const posInsercion = Math.max(fnIdx, asyncFnIdx);
  if (posInsercion === -1) throw new Error("No se pudo ubicar la funcion contenedora");
  codigo = codigo.slice(0, posInsercion) + helper + codigo.slice(posInsercion);
}

const patronSync = /sincronizarPedidoNube\(\{[\s\S]*?\},\s*\{\s*endpointUrl:\s*process\.env\.DESPACHO_ENDPOINT\s*\|\|\s*null\s*\}\)/;
if (!patronSync.test(codigo)) throw new Error("No se encontro la llamada completa a sincronizarPedidoNube");

codigo = codigo.replace(
  patronSync,
  "sincronizarPedidoNube(extraerDatosDespacho(s, cod), { endpointUrl: process.env.DESPACHO_ENDPOINT || null })"
);

fs.writeFileSync(ruta, codigo, "utf8");
console.log("Base de precios y calculo de total listos en index.js");
