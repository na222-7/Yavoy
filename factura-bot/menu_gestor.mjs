import fs from "node:fs";
import path from "node:path";

const RUTA_MENU = path.resolve("menu_rapido.json");
const estadoAdmin = new Map();

function slugId(texto = "") {
  return String(texto)
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_|_$/g, "") || `prod_${Date.now()}`;
}

export function cargarMenuRapido() {
  if (!fs.existsSync(RUTA_MENU)) {
    const base = { productos: [] };
    fs.writeFileSync(RUTA_MENU, JSON.stringify(base, null, 2), "utf8");
    return base;
  }
  const raw = JSON.parse(fs.readFileSync(RUTA_MENU, "utf8"));
  if (!Array.isArray(raw.productos)) raw.productos = [];
  raw.productos = raw.productos.map((p) => ({
    id: p.id || slugId(p.nombre),
    nombre: String(p.nombre || "").trim(),
    disponible: Boolean(p.disponible),
    variantes: Array.isArray(p.variantes)
      ? p.variantes.map((v) => ({
          nombre: String(v.nombre || "").trim(),
          disponible: Boolean(v.disponible)
        }))
      : []
  }));
  return raw;
}

export function guardarMenuRapido(data) {
  fs.writeFileSync(RUTA_MENU, JSON.stringify(data, null, 2), "utf8");
}

export function esPropietario(ctx) {
  const ownerId = String(process.env.OWNER_ID || process.env.PROPIETARIO_ID || "").trim();
  const fromId = String(ctx?.from?.id || "").trim();
  if (!ownerId) return true;
  return fromId === ownerId;
}

export function obtenerDisponiblesYVY() {
  const { productos } = cargarMenuRapido();
  const res = [];
  for (const p of productos) {
    if (!p.disponible) continue;
    if (p.variantes?.length) {
      const varsDisp = p.variantes.filter((v) => v.disponible).map((v) => v.nombre);
      if (varsDisp.length) {
        res.push(`${p.nombre} (${varsDisp.join(", ")})`);
      }
    } else {
      res.push(p.nombre);
    }
  }
  return res;
}

export function obtenerNoDisponiblesYVY() {
  const { productos } = cargarMenuRapido();
  const res = [];
  for (const p of productos) {
    if (!p.disponible) {
      res.push(p.nombre);
      continue;
    }
    if (p.variantes?.length) {
      const varsNoDisp = p.variantes.filter((v) => !v.disponible).map((v) => v.nombre);
      if (varsNoDisp.length) {
        res.push(`${p.nombre}: ${varsNoDisp.join(", ")}`);
      }
    }
  }
  return res;
}

export function construirReglaMenuIA(nombreCliente = "") {
  const disp = obtenerDisponiblesYVY();
  const noDisp = obtenerNoDisponiblesYVY();
  const txtDisp = disp.length ? disp.join(" | ") : "ninguno por el momento";
  const txtNoDisp = noDisp.length ? noDisp.join(" | ") : "ninguno";
  const limpioNombre = String(nombreCliente || "").trim();
  const nombreValido = limpioNombre && limpioNombre.toLowerCase() !== "nada" ? limpioNombre : "";

  return [
    "DISPONIBILIDAD ACTUAL (SOLO ESTO PUEDES OFRECER COMO DISPONIBLE):",
    `- Disponibles hoy: ${txtDisp}.`,
    `- No disponibles hoy: ${txtNoDisp}.`,
    nombreValido
      ? `- Nombre del cliente: ${nombreValido} (saluda y trátalo por su nombre con naturalidad y calidez cuando corresponda).`
      : "- Saluda con calidez y naturalidad.",
    "- Eres un asistente de comida rápida de ¡Ya voy! (solo comida y antojos; NUNCA hables de telefonía, planes móviles ni servicios externos).",
    "- Si algo o alguna denominación/sabor/tamaño no está disponible hoy, dilo con mucha sutileza, tacto y calidez, sin sonar duro, cortante ni seco con lo que dijo el cliente.",
    "- Toma como experiencia todo lo que el cliente ha dicho o pedido en la conversación para ofrecerle con naturalidad la mejor opción posible dentro de Disponibles hoy.",
    "- Nunca inventes productos o variantes ni menciones cantidades exactas o inventario."
  ].join("\n");
}

function tecladoMenuPrincipal(productos) {
  const filas = [];
  for (const p of productos) {
    const icon = p.disponible ? "✅" : "❌";
    filas.push([
      { text: `${icon} ${p.nombre}`, callback_data: `m_toggle_${p.id}` },
      { text: `🧩 Opciones (${p.variantes.length})`, callback_data: `m_vars_${p.id}` }
    ]);
  }
  filas.push([
    { text: "➕ Agregar producto", callback_data: "m_add_prod" },
    { text: "🗑️ Eliminar producto", callback_data: "m_del_prod_list" }
  ]);
  filas.push([{ text: "🔍 Buscar producto", callback_data: "m_buscar" }]);
  return { inline_keyboard: filas };
}

function tecladoVariantes(prod) {
  const filas = [];
  prod.variantes.forEach((v, idx) => {
    const icon = v.disponible ? "✅" : "❌";
    filas.push([
      { text: `${icon} ${v.nombre}`, callback_data: `m_vtoggle_${prod.id}_${idx}` },
      { text: "✖️", callback_data: `m_vdel_${prod.id}_${idx}` }
    ]);
  });
  filas.push([{ text: "➕ Agregar opción/variante", callback_data: `m_vadd_${prod.id}` }]);
  filas.push([{ text: "⬅️ Volver al menú", callback_data: "m_home" }]);
  return { inline_keyboard: filas };
}

export async function abrirPanelPropietario(ctx, edit = false) {
  if (!esPropietario(ctx)) return ctx.reply("Solo el propietario puede gestionar el menú.");
  const data = cargarMenuRapido();
  const texto = "🍽️ *Gestión de menú — ¡Ya voy!*\nToca un producto para prender/apagar (`✅`/`❌`) o entra a *Opciones* para manejar sus denominaciones.";
  if (edit && ctx.callbackQuery) {
    try {
      return await ctx.editMessageText(texto, { parse_mode: "Markdown", reply_markup: tecladoMenuPrincipal(data.productos) });
    } catch {
      return ctx.reply(texto, { parse_mode: "Markdown", reply_markup: tecladoMenuPrincipal(data.productos) });
    }
  }
  return ctx.reply(texto, { parse_mode: "Markdown", reply_markup: tecladoMenuPrincipal(data.productos) });
}

export function registrarGestorMenu(bot) {
  bot.command("menu", (ctx) => abrirPanelPropietario(ctx, false));

  bot.action("m_home", async (ctx) => {
    if (!esPropietario(ctx)) return ctx.answerCbQuery("Sin permiso", { show_alert: true });
    estadoAdmin.delete(ctx.from.id);
    await ctx.answerCbQuery();
    return abrirPanelPropietario(ctx, true);
  });

  bot.action(/^m_toggle_(.+)$/, async (ctx) => {
    if (!esPropietario(ctx)) return ctx.answerCbQuery("Sin permiso", { show_alert: true });
    const id = ctx.match[1];
    const data = cargarMenuRapido();
    const prod = data.productos.find((x) => x.id === id);
    if (!prod) return ctx.answerCbQuery("No encontrado");
    prod.disponible = !prod.disponible;
    guardarMenuRapido(data);
    await ctx.answerCbQuery(prod.disponible ? `${prod.nombre} encendido ✅` : `${prod.nombre} apagado ❌`);
    return abrirPanelPropietario(ctx, true);
  });

  bot.action(/^m_vars_(.+)$/, async (ctx) => {
    if (!esPropietario(ctx)) return ctx.answerCbQuery("Sin permiso", { show_alert: true });
    const id = ctx.match[1];
    const data = cargarMenuRapido();
    const prod = data.productos.find((x) => x.id === id);
    if (!prod) return ctx.answerCbQuery("No encontrado");
    await ctx.answerCbQuery();
    const texto = `🧩 *Opciones de ${prod.nombre}*\nToca una opción para prender/apagar o ✖️ para quitarla:`;
    try {
      return await ctx.editMessageText(texto, { parse_mode: "Markdown", reply_markup: tecladoVariantes(prod) });
    } catch {
      return ctx.reply(texto, { parse_mode: "Markdown", reply_markup: tecladoVariantes(prod) });
    }
  });

  bot.action(/^m_vtoggle_(.+)_(\d+)$/, async (ctx) => {
    if (!esPropietario(ctx)) return ctx.answerCbQuery("Sin permiso", { show_alert: true });
    const [, id, idxStr] = ctx.match;
    const idx = Number(idxStr);
    const data = cargarMenuRapido();
    const prod = data.productos.find((x) => x.id === id);
    if (!prod || !prod.variantes[idx]) return ctx.answerCbQuery("Opción no encontrada");
    prod.variantes[idx].disponible = !prod.variantes[idx].disponible;
    if (prod.variantes[idx].disponible) prod.disponible = true;
    guardarMenuRapido(data);
    await ctx.answerCbQuery(`${prod.variantes[idx].nombre}: ${prod.variantes[idx].disponible ? "✅" : "❌"}`);
    return ctx.editMessageReplyMarkup(tecladoVariantes(prod));
  });

  bot.action(/^m_vdel_(.+)_(\d+)$/, async (ctx) => {
    if (!esPropietario(ctx)) return ctx.answerCbQuery("Sin permiso", { show_alert: true });
    const [, id, idxStr] = ctx.match;
    const idx = Number(idxStr);
    const data = cargarMenuRapido();
    const prod = data.productos.find((x) => x.id === id);
    if (!prod || !prod.variantes[idx]) return ctx.answerCbQuery("Opción no encontrada");
    const quitada = prod.variantes.splice(idx, 1)[0];
    guardarMenuRapido(data);
    await ctx.answerCbQuery(`Quitada: ${quitada.nombre}`);
    return ctx.editMessageReplyMarkup(tecladoVariantes(prod));
  });

  bot.action(/^m_vadd_(.+)$/, async (ctx) => {
    if (!esPropietario(ctx)) return ctx.answerCbQuery("Sin permiso", { show_alert: true });
    const id = ctx.match[1];
    estadoAdmin.set(ctx.from.id, { paso: "esperando_variante", prodId: id });
    await ctx.answerCbQuery();
    return ctx.reply("Escribe el nombre de la nueva opción/denominación (o varias separadas por coma):");
  });

  bot.action("m_add_prod", async (ctx) => {
    if (!esPropietario(ctx)) return ctx.answerCbQuery("Sin permiso", { show_alert: true });
    estadoAdmin.set(ctx.from.id, { paso: "esperando_nuevo_producto" });
    await ctx.answerCbQuery();
    return ctx.reply(
      "Escribe el nombre del nuevo producto. Si tiene denominaciones/opciones, ponlas separadas por dos puntos así:\n`Refresco: Coca Cola, Pepsi, Manzana`",
      { parse_mode: "Markdown" }
    );
  });

  bot.action("m_del_prod_list", async (ctx) => {
    if (!esPropietario(ctx)) return ctx.answerCbQuery("Sin permiso", { show_alert: true });
    const data = cargarMenuRapido();
    await ctx.answerCbQuery();
    if (!data.productos.length) return ctx.reply("No hay productos para eliminar.");
    const filas = data.productos.map((p) => [{ text: `🗑️ ${p.nombre}`, callback_data: `m_del_do_${p.id}` }]);
    filas.push([{ text: "⬅️ Volver al menú", callback_data: "m_home" }]);
    return ctx.reply("Selecciona el producto que deseas eliminar:", { reply_markup: { inline_keyboard: filas } });
  });

  bot.action(/^m_del_do_(.+)$/, async (ctx) => {
    if (!esPropietario(ctx)) return ctx.answerCbQuery("Sin permiso", { show_alert: true });
    const id = ctx.match[1];
    const data = cargarMenuRapido();
    const idx = data.productos.findIndex((p) => p.id === id);
    if (idx === -1) return ctx.answerCbQuery("No encontrado");
    const borrado = data.productos.splice(idx, 1)[0];
    guardarMenuRapido(data);
    await ctx.answerCbQuery(`Eliminado: ${borrado.nombre}`);
    return abrirPanelPropietario(ctx, true);
  });

  bot.action("m_buscar", async (ctx) => {
    if (!esPropietario(ctx)) return ctx.answerCbQuery("Sin permiso", { show_alert: true });
    estadoAdmin.set(ctx.from.id, { paso: "esperando_busqueda" });
    await ctx.answerCbQuery();
    return ctx.reply("🔍 Escribe el nombre del producto o variante que quieres buscar (ej. `doble`, `pizza`, `tamarindo`, `para 4`):", {
      parse_mode: "Markdown"
    });
  });
}

export async function manejarEntradaAdminMenu(ctx) {
  if (!esPropietario(ctx)) return false;
  const st = estadoAdmin.get(ctx.from.id);
  if (!st) return false;

  const texto = String(ctx.message?.text || "").trim();
  if (!texto) return false;

  if (st.paso === "esperando_nuevo_producto") {
    estadoAdmin.delete(ctx.from.id);
    const data = cargarMenuRapido();
    const [nombreRaw, varsRaw] = texto.split(":");
    const nombre = String(nombreRaw || "").trim();
    if (!nombre) {
      await ctx.reply("Nombre inválido. Intenta de nuevo.");
      return true;
    }
    const variantes = varsRaw
      ? varsRaw
          .split(",")
          .map((v) => v.trim())
          .filter(Boolean)
          .map((v) => ({ nombre: v, disponible: true }))
      : [];

    const idBase = slugId(nombre);
    const existe = data.productos.some((p) => p.id === idBase);
    const nuevo = {
      id: existe ? `${idBase}_${Date.now().toString().slice(-3)}` : idBase,
      nombre,
      disponible: true,
      variantes
    };
    data.productos.push(nuevo);
    guardarMenuRapido(data);
    await ctx.reply(`✅ Producto *${nuevo.nombre}* agregado al menú.`, { parse_mode: "Markdown" });
    await abrirPanelPropietario(ctx, false);
    return true;
  }

  if (st.paso === "esperando_variante") {
    estadoAdmin.delete(ctx.from.id);
    const data = cargarMenuRapido();
    const prod = data.productos.find((p) => p.id === st.prodId);
    if (!prod) {
      await ctx.reply("Producto no encontrado.");
      return true;
    }
    const nuevas = texto
      .split(",")
      .map((v) => v.trim())
      .filter(Boolean);
    for (const v of nuevas) {
      prod.variantes.push({ nombre: v, disponible: true });
    }
    prod.disponible = true;
    guardarMenuRapido(data);
    await ctx.reply(`✅ Agregadas opciones a *${prod.nombre}*: ${nuevas.join(", ")}`, { parse_mode: "Markdown" });
    await abrirPanelPropietario(ctx, false);
    return true;
  }

  if (st.paso === "esperando_busqueda") {
    estadoAdmin.delete(ctx.from.id);
    const q = texto.toLowerCase();
    const data = cargarMenuRapido();
    const filas = [];
    const lineas = [];

    data.productos.forEach((p) => {
      const matchProd = p.nombre.toLowerCase().includes(q);
      const varsMatch = p.variantes
        .map((v, idx) => ({ ...v, idx }))
        .filter((v) => v.nombre.toLowerCase().includes(q));

      if (matchProd || varsMatch.length) {
        lineas.push(`• *${p.nombre}* (${p.disponible ? "✅" : "❌"})`);
        filas.push([
          { text: `${p.disponible ? "✅" : "❌"} ${p.nombre}`, callback_data: `m_toggle_${p.id}` },
          { text: `🧩 Opciones (${p.variantes.length})`, callback_data: `m_vars_${p.id}` }
        ]);
        varsMatch.forEach((vm) => {
          lineas.push(`   ↳ ${vm.nombre}: ${vm.disponible ? "✅" : "❌"}`);
          filas.push([
            {
              text: `${vm.disponible ? "✅" : "❌"} ${p.nombre} — ${vm.nombre}`,
              callback_data: `m_vtoggle_${p.id}_${vm.idx}`
            }
          ]);
        });
      }
    });

    filas.push([{ text: "⬅️ Volver al menú", callback_data: "m_home" }]);
    if (!lineas.length) {
      await ctx.reply(`No encontré nada con *"${texto}"*.`, {
        parse_mode: "Markdown",
        reply_markup: { inline_keyboard: [[{ text: "⬅️ Volver al menú", callback_data: "m_home" }]] }
      });
      return true;
    }

    await ctx.reply(`🔍 *Resultados para "${texto}":*\n\n${lineas.join("\n")}`, {
      parse_mode: "Markdown",
      reply_markup: { inline_keyboard: filas }
    });
    return true;
  }

  return false;
}
