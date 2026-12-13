import fs from "node:fs";

let s = fs.readFileSync("index.js", "utf8");

// 1. Limpiar bloque anterior de validación de orden si existiera y poner versión estricta sin inventar
s = s.replace(
  /const REGEX_CODIGO_ORDEN_YAVOY[\s\S]*?return next\(\);\s*\}\);\s*\}\s*\n/g,
  ""
);

const bloqueOrdenEstricto = `
const REGEX_CODIGO_ORDEN_YAVOY = /^yavoy\\d{3,10}$/i;
const ordenesRealesYavoy = globalThis.__ordenesRealesYavoy || (globalThis.__ordenesRealesYavoy = new Map());

function generarCodigoOrdenYavoy() {
  let codigo = "";
  do {
    const num = Math.floor(1000 + Math.random() * 9000);
    codigo = "yavoy" + num;
  } while (ordenesRealesYavoy.has(codigo));
  ordenesRealesYavoy.set(codigo, {
    codigo,
    creadaEn: Date.now(),
    estado: "activa"
  });
  return codigo;
}

function obtenerColeccionOrdenesReales() {
  const reales = new Map();
  for (const [k, v] of ordenesRealesYavoy.entries()) {
    reales.set(String(k).toLowerCase(), v);
  }
  const candidatos = [
    typeof ordenesActivas !== "undefined" ? ordenesActivas : null,
    typeof pedidosActivos !== "undefined" ? pedidosActivos : null,
    typeof ordenes !== "undefined" ? ordenes : null
  ];
  for (const col of candidatos) {
    if (col && typeof col.entries === "function") {
      for (const [k, v] of col.entries()) {
        const keyLower = String(k || "").trim().toLowerCase();
        if (keyLower) reales.set(keyLower, v);
      }
    }
  }
  return reales;
}

const adminsAprobadosReingreso = globalThis.__adminsAprobadosReingreso || (globalThis.__adminsAprobadosReingreso = new Map());

function normalizarTextoSimple(v) {
  return String(v || "").trim().toLowerCase().replace(/\\s+/g, " ");
}

function normalizarCedulaSimple(v) {
  return String(v || "").replace(/\\D+/g, "");
}

function sincronizarAdminAprobado(perfil) {
  if (!perfil || typeof perfil !== "object") return;
  const rol = normalizarTextoSimple(perfil.rol);
  const ced = normalizarCedulaSimple(perfil.cedula);
  const nom = normalizarTextoSimple(perfil.nombre);
  if (rol === "administrador" && ced && nom) {
    adminsAprobadosReingreso.set(ced, {
      rol: "administrador",
      cedula: ced,
      nombreOriginal: String(perfil.nombre).trim(),
      nombreNormalizado: nom,
      aprobado: true
    });
  }
}

if (typeof perfilesAcceso !== "undefined" && perfilesAcceso && typeof perfilesAcceso.values === "function") {
  for (const p of perfilesAcceso.values()) {
    sincronizarAdminAprobado(p);
  }
}

if (typeof bot !== "undefined") {
  bot.use(async (ctx, next) => {
    const txtRaw = (ctx && ctx.message && typeof ctx.message.text === "string") ? ctx.message.text.trim() : "";
    if (!txtRaw) return next();

    const cid = String((ctx && ctx.chat && ctx.chat.id) || "");
    const fromId = String((ctx && ctx.from && ctx.from.id) || "");

    if (typeof perfilesAcceso !== "undefined" && perfilesAcceso) {
      const pActual = perfilesAcceso.get(cid) || perfilesAcceso.get(fromId);
      if (pActual) sincronizarAdminAprobado(pActual);
    }

    // Interceptar /cancelarorden con lupa, sin inventar órdenes y avisando si no hay órdenes
    if (txtRaw.toLowerCase().startsWith("/cancelarorden")) {
      const parts = txtRaw.split(/\\s+/);
      const idOrdenRaw = (parts[1] || "").trim();

      const msgBusqueda = await ctx.reply("🔍 *Buscando orden...*", { parse_mode: "Markdown" }).catch(() => null);
      await new Promise((r) => setTimeout(r, 450));
      if (msgBusqueda && msgBusqueda.chat && msgBusqueda.message_id) {
        await bot.telegram.deleteMessage(msgBusqueda.chat.id, msgBusqueda.message_id).catch(() => {});
      }

      const todasOrdenes = obtenerColeccionOrdenesReales();
      if (todasOrdenes.size === 0) {
        await ctx.reply(
          "# 😭 NO HAY ÓRDENES 😭\\n\\n" +
          "📭 *No ha entrado ninguna orden hasta el momento.*"
        );
        return;
      }

      if (!idOrdenRaw) {
        return next();
      }

      const codNorm = idOrdenRaw.toLowerCase();
      if (!REGEX_CODIGO_ORDEN_YAVOY.test(codNorm) || !todasOrdenes.has(codNorm)) {
        await ctx.reply(
          "# 😭 ¡TU ORDEN NO EXISTE! 😭\\n\\n" +
          "🚫 *La orden* `" + idOrdenRaw + "` *no existe.*"
        );
        return;
      }

      ctx.message.text = "/cancelarorden " + codNorm + (parts.slice(2).length ? " " + parts.slice(2).join(" ") : "");
      return next();
    }

    // Reingreso rápido para Administrador ya aprobado: solo cédula y nombre
    const rolActual = (typeof rolPorChat !== "undefined" && rolPorChat) ? (rolPorChat.get(cid) || rolPorChat.get(fromId)) : null;
    if (!rolActual) {
      if (txtRaw.toLowerCase().startsWith("/administrador")) {
        const resto = txtRaw.replace(/^\\/administrador\\s*/i, "").trim();
        const matchCed = resto.match(/\\b(\\d{4,15})\\b/);
        if (matchCed) {
          const cedBuscada = normalizarCedulaSimple(matchCed[1]);
          const nombreIngresado = normalizarTextoSimple(resto.replace(matchCed[0], ""));
          const adminGuardado = adminsAprobadosReingreso.get(cedBuscada);

          if (adminGuardado && nombreIngresado && adminGuardado.nombreNormalizado === nombreIngresado) {
            if (typeof rolPorChat !== "undefined" && rolPorChat) {
              rolPorChat.set(cid, "administrador");
              if (fromId) rolPorChat.set(fromId, "administrador");
            }
            if (typeof perfilesAcceso !== "undefined" && perfilesAcceso) {
              const perfilRestaurado = {
                rol: "administrador",
                cedula: adminGuardado.cedula,
                nombre: adminGuardado.nombreOriginal,
                aprobado: true
              };
              perfilesAcceso.set(cid, perfilRestaurado);
              if (fromId) perfilesAcceso.set(fromId, perfilRestaurado);
            }
            await ctx.reply(
              "✅ *Acceso de Administrador restaurado*\\n" +
              "• *Nombre:* " + adminGuardado.nombreOriginal + "\\n" +
              "• *Cédula:* " + adminGuardado.cedula
            );
            return;
          }
        }
      }
    }

    return next();
  });
}
`;

if (!s.includes("obtenerColeccionOrdenesReales")) {
  s = s.replace(
    /(const\s+bot\s*=\s*new\s+Telegraf\([^)]*\)\s*;?)/,
    "$1\n" + bloqueOrdenEstricto
  );
}

fs.writeFileSync("index.js", s, "utf8");
console.log("ORDENES_REALES_Y_REINGRESO_ADMIN_OK");
