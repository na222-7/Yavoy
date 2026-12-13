import { esPropietarioAutorizado, sincronizarPedidoNube } from "./despacho.js";
const IDS_PROPIETARIOS = ["9269949108", "9139862749"];


import { cargarMenuRapido, guardarMenuRapido, esPropietario, obtenerDisponiblesYVY, obtenerNoDisponiblesYVY, construirReglaMenuIA, abrirPanelPropietario, registrarGestorMenu, manejarEntradaAdminMenu } from "./menu_gestor.mjs";

import fsPersist from "node:fs";
const ARCHIVO_ESTADO_ROLES = "./estado_roles.json";

function guardarEstadoEnDisco() {
  try {
    const data = {
      rolPorChat: typeof rolPorChat !== "undefined" ? Array.from(rolPorChat.entries()) : [],
      perfilesAcceso: typeof perfilesAcceso !== "undefined" ? Array.from(perfilesAcceso.entries()) : [],
      pinesActivos: typeof pinesActivos !== "undefined" ? Array.from(pinesActivos.entries()) : [],
      solicitudesPendientes: typeof solicitudesPendientes !== "undefined" ? Array.from(solicitudesPendientes.entries()) : [],
      contadorSolicitudes: typeof contadorSolicitudes !== "undefined" ? contadorSolicitudes : 1,
      historialCambios: typeof historialCambios !== "undefined" ? historialCambios : []
    };
    fsPersist.writeFileSync(ARCHIVO_ESTADO_ROLES, JSON.stringify(data, null, 2), "utf8");
  } catch (e) {}
}

function cargarEstadoDesdeDisco() {
  try {
    if (!fsPersist.existsSync(ARCHIVO_ESTADO_ROLES)) return;
    const raw = JSON.parse(fsPersist.readFileSync(ARCHIVO_ESTADO_ROLES, "utf8"));
    if (typeof rolPorChat !== "undefined" && Array.isArray(raw.rolPorChat)) {
      raw.rolPorChat.forEach(([k, v]) => rolPorChat.set(String(k), v));
    }
    if (typeof perfilesAcceso !== "undefined" && Array.isArray(raw.perfilesAcceso)) {
      raw.perfilesAcceso.forEach(([k, v]) => perfilesAcceso.set(String(k), v));
    }
    if (typeof pinesActivos !== "undefined" && Array.isArray(raw.pinesActivos)) {
      raw.pinesActivos.forEach(([k, v]) => pinesActivos.set(String(k), v));
    }
    if (typeof solicitudesPendientes !== "undefined" && Array.isArray(raw.solicitudesPendientes)) {
      raw.solicitudesPendientes.forEach(([k, v]) => solicitudesPendientes.set(Number(k), v));
    }
    if (typeof contadorSolicitudes !== "undefined" && raw.contadorSolicitudes) {
      contadorSolicitudes = Math.max(contadorSolicitudes, Number(raw.contadorSolicitudes));
    }
    if (typeof historialCambios !== "undefined" && Array.isArray(raw.historialCambios)) {
      historialCambios.push(...raw.historialCambios);
    }
  } catch (e) {}
}

setTimeout(cargarEstadoDesdeDisco, 150);
setInterval(guardarEstadoEnDisco, 3000);


const respaldoSolicitudes = globalThis.__respaldoSolicitudes || (globalThis.__respaldoSolicitudes = new Map());
function guardarSolicitudSegura(id, data) {
  if (typeof solicitudesPendientes !== "undefined") solicitudesPendientes.set(id, data);
  respaldoSolicitudes.set(Number(id), data);
}
function obtenerSolicitudSegura(id) {
  const num = Number(String(id || "").replace(/^#/, ""));
  if (typeof solicitudesPendientes !== "undefined" && solicitudesPendientes.get(num)) {
    return solicitudesPendientes.get(num);
  }
  return respaldoSolicitudes.get(num) || null;
}


function obtenerNivelChat(ctxOrCid) {
  const cid = typeof ctxOrCid === "string" || typeof ctxOrCid === "number"
    ? String(ctxOrCid)
    : String((ctxOrCid && ctxOrCid.chat && ctxOrCid.chat.id) || "");
  const r = (typeof rolPorChat !== "undefined" && rolPorChat.get(cid)) || null;
  if (r === "propietario") return 3;
  if (r === "supervisor") return 2;
  if (r === "administrador") return 1;
  return 0;
}

function mensajeBienvenidaLogin(ctx, rol = "propietario", extra = {}) {
  if (typeof construirPerfilEntradaRol === "function") {
    return construirPerfilEntradaRol(ctx, rol, extra);
  }
  const badge = rol === "propietario" ? "🌟" : (rol === "supervisor" ? "🔰" : "🟡");
  const titulo = rol === "propietario" ? "👑 👀 🛠️ Propietario" : (rol === "supervisor" ? "👀 Supervisor" : "🛠️ Administrador");
  return badge + " *BIENVENIDO: " + titulo + "*";
}

const perfilesAcceso = new Map();
import "dotenv/config";
import { Telegraf } from "telegraf";
import { GoogleGenAI } from "@google/genai";

if (!process.env.TELEGRAM_TOKEN) {
  console.error("Falta TELEGRAM_TOKEN en el archivo .env");
  process.exit(1);
}

if (!process.env.GEMINI_API_KEY) {
  console.error("Falta GEMINI_API_KEY en el archivo .env");
  process.exit(1);
}

const bot = new Telegraf(process.env.TELEGRAM_TOKEN);

/* === ROL_IA_SIN_COMIDA_INICIO === */
const ROLES_STAFF_YVY = new Set(["propietario", "administrador", "supervisor"]);

function resolverRolActualYVY(ctx) {
  const cid = String((ctx && ctx.chat && ctx.chat.id) || "");
  const uid = String((ctx && ctx.from && ctx.from.id) || "");
  let rol = "";
  if (typeof rolPorChat !== "undefined" && rolPorChat && typeof rolPorChat.get === "function") {
    rol = String(rolPorChat.get(cid) || rolPorChat.get(uid) || "").trim().toLowerCase();
  }
  if (!rol && typeof perfilesAcceso !== "undefined" && perfilesAcceso && typeof perfilesAcceso.get === "function") {
    const p = perfilesAcceso.get(cid) || perfilesAcceso.get(uid);
    if (p && p.rol) rol = String(p.rol).trim().toLowerCase();
  }
  return rol || "sin_rol";
}

function esRespuestaDeComidaStaff(txt) {
  if (typeof txt !== "string" || !txt.trim()) return false;
  return /(salchipapa|perros*caliente|alitas|hamburguesa|bebidas|limonada|gaseosa|mes*dios*hambre|tes*tincas*pedir|antoja|armamoss*tus*pedido|consentirte)/i.test(txt);
}

function construirDirectivaPorRol(rol) {
  if (rol === "propietario") {
    return "MODO ESTRICTO PROPIETARIO: Responde unicamente como asistente operativo para el Propietario. Prohibido hablar de comida, menus, antojos o chistes de hambre. Enfocate solo en control total, aprobaciones, roles, auditoria, ordenes YVY-###### y estado del sistema.";
  }
  if (rol === "administrador") {
    return "MODO ESTRICTO ADMINISTRADOR: Responde unicamente como asistente operativo para el Administrador. Prohibido hablar de comida, menus, antojos o chistes de hambre. Enfocate solo en gestion operativa, ordenes YVY-######, validaciones, reportes y soporte del rol.";
  }
  if (rol === "supervisor") {
    return "MODO ESTRICTO SUPERVISOR: Responde unicamente como asistente operativo para el Supervisor. Prohibido hablar de comida, menus, antojos o chistes de hambre. Enfocate solo en supervision de ordenes YVY-######, incidencias, cancelaciones validas y seguimiento del turno.";
  }
  return "MODO CLIENTE: Atiende de forma abierta, amable y natural para pedidos de comida y consultas del cliente.";
}

if (typeof globalThis !== "undefined") {
  globalThis.resolverRolActualYVY = resolverRolActualYVY;
  globalThis.construirDirectivaPorRol = construirDirectivaPorRol;
}

/* === CIERRE_SESION_CONFIRMACION_INICIO === */
const __pendLogoutV6 = globalThis.__pendLogoutV6 || (globalThis.__pendLogoutV6 = new Map());
const __rolesLogoutV6 = new Set(["propietario", "administrador", "supervisor"]);
const __B6 = String.fromCharCode(92);
function idsLogoutV6(ctx){const c=ctx&&ctx.chat&&ctx.chat.id!=null?String(ctx.chat.id):"";const u=ctx&&ctx.from&&ctx.from.id!=null?String(ctx.from.id):"";return [...new Set([c,u].filter(Boolean))];}
function getRolLogoutV6(ctx){const ids=idsLogoutV6(ctx);for(const k of ids){if(typeof rolPorChat!=="undefined"&&rolPorChat&&typeof rolPorChat.get==="function"){const v=rolPorChat.get(k);if(typeof v==="string"&&__rolesLogoutV6.has(v.toLowerCase()))return v.toLowerCase();if(v&&typeof v==="object"&&v.rol&&__rolesLogoutV6.has(String(v.rol).toLowerCase()))return String(v.rol).toLowerCase();}if(typeof perfilesAcceso!=="undefined"&&perfilesAcceso&&typeof perfilesAcceso.get==="function"){const pr=perfilesAcceso.get(k);if(typeof pr==="string"&&__rolesLogoutV6.has(pr.toLowerCase()))return pr.toLowerCase();if(pr&&typeof pr==="object"&&pr.rol&&__rolesLogoutV6.has(String(pr.rol).toLowerCase()))return String(pr.rol).toLowerCase();}}const st=ctx&&ctx.state?(ctx.state.rolYVY||ctx.state.rol||""):"";if(typeof st==="string"&&__rolesLogoutV6.has(st.toLowerCase()))return st.toLowerCase();return "sin_rol";}
function limpiarSesionCompletaV6(ctx){const ids=idsLogoutV6(ctx);for(const k of[...ids,ids.join(":")].filter(Boolean)){const p=__pendLogoutV6.get(k);if(p&&p.timer)clearTimeout(p.timer);__pendLogoutV6.delete(k);}for(const k of ids){if(typeof rolPorChat!=="undefined"&&rolPorChat){if(typeof rolPorChat.delete==="function")try{rolPorChat.delete(k);}catch(_){}if(typeof rolPorChat.set==="function")try{rolPorChat.set(k,"sin_rol");}catch(_){}}if(typeof perfilesAcceso!=="undefined"&&perfilesAcceso&&typeof perfilesAcceso.delete==="function")try{perfilesAcceso.delete(k);}catch(_){}if(typeof chatsAutorizados!=="undefined"&&chatsAutorizados&&typeof chatsAutorizados.forEach==="function")try{const del=[];chatsAutorizados.forEach((_,key)=>{if(String(key).includes(k))del.push(key);});for(const dk of del)chatsAutorizados.delete(dk);}catch(_){}}if(ctx&&ctx.state){ctx.state.rolYVY="sin_rol";ctx.state.rol="sin_rol";ctx.state.directivaRolYVY="MODO CLIENTE";}}
const kbAbrirConfirmacionV6=()=>({parse_mode: "Markdown", reply_markup:{inline_keyboard:[[{text:"Cerrar sesion",callback_data:"yvy_v6_abrir_conf"},{text:"🔄 Refrescar",callback_data:"yvy_refrescar"}]]}});
const kbSiNoLogoutV6=()=>({parse_mode: "Markdown", reply_markup:{inline_keyboard:[[{text:"Cerrar sesion: Si",callback_data:"yvy_v6_si"},{text:"Cerrar sesion: No",callback_data:"yvy_v6_no"}]]}});
async function pedirConfirmacionLogoutV6(ctx){const ids=idsLogoutV6(ctx);const cid=ids[0]||"";const key=ids.join(":")||cid||"default";for(const k of[key,...ids]){const prev=__pendLogoutV6.get(k);if(prev&&prev.timer)clearTimeout(prev.timer);__pendLogoutV6.delete(k);}const timer=setTimeout(async()=>{const cur=__pendLogoutV6.get(key);if(!cur)return;__pendLogoutV6.delete(key);try{if(typeof bot!=="undefined"&&bot.telegram&&cid)await bot.telegram.sendMessage(cid,"La sesion no se cerro porque no terminaron de confirmarle. La sesion sigue abierta.",kbAbrirConfirmacionV6());}catch(_){}},120000);__pendLogoutV6.set(key,{timer,cid});await ctx.reply("Confirmar cierre de sesion (2 minutos):",kbSiNoLogoutV6());}
const PRECIOS_BASE_YVY = [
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

function buscarPendienteLogoutV6(ids){const kc=ids.join(":");if(kc&&__pendLogoutV6.has(kc))return{key:kc,data:__pendLogoutV6.get(kc)};for(const k of ids)if(__pendLogoutV6.has(k))return{key:k,data:__pendLogoutV6.get(k)};return null;}
if(typeof bot!=="undefined"){
bot.action("yvy_v6_abrir_conf",async(ctx)=>{await ctx.answerCbQuery().catch(()=>{});await pedirConfirmacionLogoutV6(ctx);});
bot.action("yvy_v6_si",async(ctx)=>{await ctx.answerCbQuery("Sesion cerrada").catch(()=>{});limpiarSesionCompletaV6(ctx);await ctx.editMessageText("Sesion cerrada. Ya estas en modo cliente sin rol.").catch(async()=>{await ctx.reply("Sesion cerrada. Ya estas en modo cliente sin rol.");});});
bot.action("yvy_v6_no",async(ctx)=>{await ctx.answerCbQuery("Sesion abierta").catch(()=>{});const ids=idsLogoutV6(ctx);for(const k of[...ids,ids.join(":")].filter(Boolean)){const p=__pendLogoutV6.get(k);if(p&&p.timer)clearTimeout(p.timer);__pendLogoutV6.delete(k);}await ctx.editMessageText("Sesion mantenida abierta.",kbAbrirConfirmacionV6()).catch(async()=>{await ctx.reply("Sesion mantenida abierta.",kbAbrirConfirmacionV6());});});
const rStart=new RegExp("^"+__B6+"/start"+__B6+"b","i");
const rRollo=new RegExp("(reporte"+__B6+"s+de"+__B6+"s+(incidencias|novedades|turno)|clave"+__B6+"s+operativa|cierre"+__B6+"s+de"+__B6+"s+sesi[oó]n"+__B6+"s+registrado|relevo"+__B6+"s+operativo|cu[aá]l"+__B6+"s+es"+__B6+"s+(la"+__B6+"s+prioridad|el"+__B6+"s+estatus)|quedo"+__B6+"s+a"+__B6+"s+la"+__B6+"s+espera|antojo|hamburguesa|salchipapa|🍔|🍟)","i");
const rCmds=new RegExp("comandos"+__B6+"s+disponibles|comandos"+__B6+"s+operativos","i");
const rLogoutTag=new RegExp(__B6+"/logout","i");
const rSi=new RegExp("^(si|sí|confirmar|confirmo|cerrar|dale|ok|yes)$","i");
const rNo=new RegExp("^(no|cancelar|mantener|nop)$","i");
const rPedir=new RegExp("^"+__B6+"/(logout|cerrar_turno)"+__B6+"b|(cerrar|cierra)"+__B6+"s+(la"+__B6+"s+)?sesi[oó]n","i");
const rIgnorar=new RegExp("(cu[aá]l"+__B6+"s+es"+__B6+"s+el"+__B6+"s+comando|comando"+__B6+"s+o"+__B6+"s+para)","i");


/* __BORRADOR_EDICION_TEMPRANO_YVY__ */
bot.use(async (ctx, next) => {
  try {
    if (ctx && ctx.message && typeof ctx.message.text === "string") {
      const raw = ctx.message.text.trim();
      if (raw && !raw.startsWith("/") && !/^(confirmar|confirmo|listo|si|sí|dale|ok|va|hecho)$/i.test(raw.toLowerCase())) {
        const ids = typeof idsDeCtx === "function"
          ? idsDeCtx(ctx)
          : [String((ctx.chat && ctx.chat.id) || ""), String((ctx.from && ctx.from.id) || "")].filter(Boolean);
        if (typeof sesiones !== "undefined" && sesiones && typeof sesiones.get === "function") {
          for (const k of ids) {
            const s = sesiones.get(k) || sesiones.get(Number(k));
            if (s && s.estado === "editando_orden" && s.editandoOrdenId) {
              const keyBorrador = String(s.editandoOrdenId);
              __borradoresOrdenYvy.set(keyBorrador, raw);
              const aviso = "📝 Borrador listo para *" + keyBorrador + "*:\n\"" + raw + "\"\n\nPulsa *Guardar* en el panel para aplicarlo.";
              await ctx.reply(typeof limpiarNanTexto === "function" ? limpiarNanTexto(aviso) : aviso, { parse_mode: "Markdown" });
              return;
            }
          }
        }
      }
    }
  } catch (_) {}
  return next();
});

/* __CONFIRMACION_DIRECTA_COCINA_YVY__ */
bot.use(async (ctx, next) => {
  try {
    if (ctx && ctx.message && typeof ctx.message.text === "string") {
      const raw = ctx.message.text.trim();
      const low = raw.toLowerCase();
      if (!raw.startsWith("/") && /^(confirmar|confirmo|listo|si|sí|dale|ok|va|hecho)$/i.test(low)) {
        const ids = typeof idsDeCtx === "function"
          ? idsDeCtx(ctx)
          : [String((ctx.chat && ctx.chat.id) || ""), String((ctx.from && ctx.from.id) || "")].filter(Boolean);
        if (typeof sesiones !== "undefined" && sesiones && typeof sesiones.get === "function") {
          for (const k of ids) {
            const s = sesiones.get(k) || sesiones.get(Number(k));
            if (s && (s.estado === "esperando_confirmacion" || s.pedidoActual || s.ultimoCodigoYVY)) {
              const cod = (s.pedidoActual && s.pedidoActual.idPedido) || s.ultimoCodigoYVY || ("YVY-" + Math.floor(100000 + Math.random() * 900000));
              if (!s.pedidoActual) {
                s.pedidoActual = { idPedido: cod, creadoEn: Date.now(), resumen: s.ultimoResumenYVY || "Pedido confirmado" };
              } else if (!s.pedidoActual.idPedido) {
                s.pedidoActual.idPedido = cod;
              }
              s.estado = "en_preparacion";
              s.pedidoConfirmado = true;
sincronizarPedidoNube(extraerDatosDespacho(s, cod), { endpointUrl: "http://127.0.0.1:3000/despacho" }).catch((err) => console.error("Sync despacho error:", err.message));
              const claveMapa = String((ctx.chat && ctx.chat.id) || (ctx.from && ctx.from.id) || k);
              if (__ordenesEnCocinaYvy.get(claveMapa) !== cod) {
                __ordenesEnCocinaYvy.set(claveMapa, cod);
                await iniciarBarraCocina5Min(ctx, cod);
              } else {
                await ctx.reply("✅ Tu pedido (" + cod + ") ya está pasando a cocina en preparación.");
              }
              return;
            }
          }
        }
      }
    }
  } catch (_) {}
  return next();
});

bot.use(async(ctx,next)=>{
const ids=idsLogoutV6(ctx);
const tx=ctx&&ctx.message&&typeof ctx.message.text==="string"?ctx.message.text.trim():"";
if(tx&&rStart.test(tx)&&__rolesLogoutV6.has(getRolLogoutV6(ctx)))limpiarSesionCompletaV6(ctx);
if(ctx&&typeof ctx.reply==="function"){
const orig=ctx.reply.bind(ctx);
ctx.reply=async(text,extra)=>{
let out=text;
const rNow=getRolLogoutV6(ctx);
const stNow=__rolesLogoutV6.has(rNow);
if(typeof out==="string"){
if(rRollo.test(out)&&stNow)out="["+rNow.toUpperCase()+"] Modo activo. Usa /logout o el boton para cerrar sesion.";
else if(stNow&&rCmds.test(out)&&!rLogoutTag.test(out))out=out+String.fromCharCode(10)+"- /logout - Cerrar sesion";
}
const ex=extra&&typeof extra==="object"?{...extra}:{};
if(stNow&&!ex.reply_markup&&typeof out==="string"&&!/Confirmar cierre de sesion/i.test(out))ex.reply_markup=kbAbrirConfirmacionV6().reply_markup;
return orig(out,ex);
};
}
const found=buscarPendienteLogoutV6(ids);
if(found&&tx){
if(rSi.test(tx)){for(const k of[...ids,ids.join(":")].filter(Boolean)){const p=__pendLogoutV6.get(k);if(p&&p.timer)clearTimeout(p.timer);__pendLogoutV6.delete(k);}limpiarSesionCompletaV6(ctx);await ctx.reply("Sesion cerrada. Ya estas en modo cliente sin rol.");return;}
if(rNo.test(tx)){for(const k of[...ids,ids.join(":")].filter(Boolean)){const p=__pendLogoutV6.get(k);if(p&&p.timer)clearTimeout(p.timer);__pendLogoutV6.delete(k);}await ctx.reply("Sesion mantenida abierta.",kbAbrirConfirmacionV6());return;}
}
if(tx&&rPedir.test(tx)&&!rIgnorar.test(tx)){await pedirConfirmacionLogoutV6(ctx);return;}
return next();
});
}
/* === CIERRE_SESION_CONFIRMACION_FIN === */

registrarGestorMenu(bot);

bot.use(async (ctx, next) => {
  if (ctx && ctx.message && typeof ctx.message.text === "string") {
    if (await manejarEntradaAdminMenu(ctx)) return;
  }
  ctx.state = ctx.state || {};
  ctx.state.reglaMenuRapidoYVY = construirReglaMenuIA(ctx.state?.nombreCliente || "");
  return next();
});
/* === MENU_RAPIDO_YVY_FIN === */

if (typeof bot !== "undefined") {
  bot.use(async (ctx, next) => {
    const rol = resolverRolActualYVY(ctx);
    const esStaff = ROLES_STAFF_YVY.has(rol);
    ctx.state = ctx.state || {};
    ctx.state.rolYVY = rol;
    ctx.state.directivaRolYVY = construirDirectivaPorRol(rol);

    if (esStaff && ctx && typeof ctx.reply === "function") {
      const origReply = ctx.reply.bind(ctx);
      ctx.reply = async (text, ...rest) => {
        if (typeof text === "string" && esRespuestaDeComidaStaff(text)) {
          const rolUpper = rol.toUpperCase();
          return origReply(

            ...rest
          );
        }
        return origReply(text, ...rest);
      };
    }

    return next();
  });
}
/* === ROL_IA_SIN_COMIDA_FIN === */

/* === BLOQUEO_ESTRICTO_YVY_INICIO === */
const REGEX_YVY_EXACTO = /^YVY-\d{6}$/;
const __ordenesSistemaYVY = globalThis.__ordenesSistemaYVY || (globalThis.__ordenesSistemaYVY = new Set());
function registrarOrdenesRealesDesdeTexto(txt) {
  if (typeof txt !== "string" || !txt) return;
  const matches = txt.match(/\bYVY-\d{6}\b/gi);
  if (!matches) return;
  for (const m of matches) {
    const cod = m.toUpperCase();
    if (/pedido\s+\*?d{6}|c[oó]digo.*YVY-\d{6}|orden.*YVY-\d{6}|confirmado/i.test(txt)) {
      __ordenesSistemaYVY.add(cod);
    }
  }
}
function esOrdenValidaYExistente(codRaw) {
  const cod = String(codRaw || "").trim().toUpperCase();
  if (!REGEX_YVY_EXACTO.test(cod)) {
    return { ok: false, cod, motivo: "El codigo debe empezar por YVY- y tener 6 digitos (ejemplo: YVY-084015)." };
  }
  if (!__ordenesSistemaYVY.has(cod)) {
    return { ok: false, cod, motivo: "La orden " + cod + " aun no existe en el sistema o fue colocada mal." };
  }
  return { ok: true, cod };
}
for (const fnName of ["registrarAuditoria", "agregarAuditoria", "registrarEventoAuditoria", "guardarAuditoria"]) {
  if (typeof globalThis[fnName] === "function" && !globalThis["__orig_" + fnName]) {
    globalThis["__orig_" + fnName] = globalThis[fnName];
    globalThis[fnName] = function (...args) {
      const joined = JSON.stringify(args || []);
      const codMatch = joined.match(/YVY-\d{6}/i);
      if (/CANCELAR_ORDEN|Orden cancelada|cancelada/i.test(joined)) {
        if (!codMatch || !esOrdenValidaYExistente(codMatch[0]).ok) return false;
      }
      return globalThis["__orig_" + fnName].apply(this, args);
    };
  }
}
if (typeof bot !== "undefined") {
  bot.use(async (ctx, next) => {
    const txt = (ctx && ctx.message && typeof ctx.message.text === "string") ? ctx.message.text.trim() : "";
    if (txt && txt.toLowerCase().startsWith("/cancelarorden")) {
      const parts = txt.split(/\s+/);
      const codIngresado = (parts[1] || "").trim();
      const lupa = await ctx.reply(limpiarNanTexto("🔍 *Validando orden en el sistema...*"), { parse_mode: "Markdown" }).catch(() => null);
      await new Promise((r) => setTimeout(r, 400));
      if (lupa && lupa.chat && lupa.message_id) {
        await bot.telegram.deleteMessage(lupa.chat.id, lupa.message_id).catch(() => {});
      }
      if (__ordenesSistemaYVY.size === 0) {
        await ctx.reply("# 😭 ERROR: NO HAY ÓRDENES EN EL SISTEMA 😭\n\n🚫 *No existe ninguna orden activa/confirmada con formato YVY-###### (ejemplo: YVY-084015).*");
        return;
      }
      const check = esOrdenValidaYExistente(codIngresado);
      if (!check.ok) {
        await ctx.reply("# 😭 ERROR: ORDEN NO VÁLIDA O INEXISTENTE 😭\n\n🚫 *Codigo ingresado:* " + (codIngresado || "VACIO") + "\n⚠️ *" + check.motivo + "*");
        return;
      }
      ctx.message.text = "/cancelarorden " + check.cod + (parts.slice(2).length ? " " + parts.slice(2).join(" ") : "");
      return next();
    }
    if (ctx && typeof ctx.reply === "function") {
      const origReply = ctx.reply.bind(ctx);
      ctx.reply = async (text, ...rest) => {
        if (typeof text === "string") {
          registrarOrdenesRealesDesdeTexto(text);
          if (/orden\s+\*?[^*\n]+\*?\s+cancelada/i.test(text)) {
            const mCod = text.match(/YVY-\d{6}/i);
            if (!mCod || !esOrdenValidaYExistente(mCod[0]).ok) {
              return origReply("# 😭 ERROR: NO SE PUEDE CANCELAR 😭\n\n🚫 *La orden no existe en el sistema o no cumple el formato YVY-######.*");
            }
          }
        }
        return origReply(text, ...rest);
      };
    }
    return next();
  });
}
/* === BLOQUEO_ESTRICTO_YVY_FIN === */


/* === PIN_4_DIGITOS_Y_RELOGUEO_INICIO === */
const __pinesPrimeraVez4 = globalThis.__pinesPrimeraVez4 || (globalThis.__pinesPrimeraVez4 = new Map());
const __usuariosRelogueoPin = globalThis.__usuariosRelogueoPin || (globalThis.__usuariosRelogueoPin = new Map());

function normTxtPin(v) {
  return String(v || "").trim().toLowerCase().replace(/\s+/g, " ");
}
function normCcPin(v) {
  return String(v || "").replace(/\D+/g, "");
}
function obtenerPin4Digitos(clave) {
  const k = String(clave || Date.now()).trim();
  if (__pinesPrimeraVez4.has(k)) return __pinesPrimeraVez4.get(k);
  const pin = String(Math.floor(1000 + Math.random() * 9000));
  __pinesPrimeraVez4.set(k, pin);
  return pin;
}
function guardarUsuarioRelogueo(perfil) {
  if (!perfil || typeof perfil !== "object") return;
  const cc = normCcPin(perfil.cedula);
  const nom = normTxtPin(perfil.nombre);
  if (!cc || !nom) return;
  const pin = (perfil.pin && /^\d{4}$/.test(String(perfil.pin))) ? String(perfil.pin) : obtenerPin4Digitos(cc);
  perfil.pin = pin;
  __usuariosRelogueoPin.set(cc, {
    cedula: cc,
    nombreOriginal: String(perfil.nombre).trim(),
    nombreNorm: nom,
    rol: String(perfil.rol || "administrador").trim().toLowerCase(),
    pin
  });
}
const pinPorChatYVY = new Map();
globalThis.pinPorChatYVY = pinPorChatYVY;

function procesarTextoPinYRelogueo(texto, ctx) {
  if (typeof texto !== "string" || !texto.trim()) return texto;
  if (/pedido\s*\*?YVY-\d{6}\*?/i.test(texto)) return texto;
  const pidePinEnRelogueo = /ingrese\s+(su\s+)?pin|ingrese\s+(el\s+)?c[oó]digo\s+de\s+4\s+d[ií]gitos/i.test(texto)
    && !/aprobar|aprobado|aprobada|solicitud\s+aprobada|bienvenido|acceso\s+(concedido|aprobado|habilitado)/i.test(texto);
  if (pidePinEnRelogueo) {
    return "Reingreso: ingresa tu cedula y tu nombre registrados para entrar.";
  }
  const esPrimeraAlta = /(aprobar|aprobado|aprobada|solicitud\s+aprobada|acceso\s+(concedido|aprobado|habilitado)|bienvenido|rol\s+(asignado|activado|aprobado)|entrada\s+(aprobada|habilitada))/i.test(texto)
    && /(propietario|supervisor|administrador|rol|acceso|c[eé]dula|cc|pin|solicitud)/i.test(texto);
  if (!esPrimeraAlta) return texto;
  const ccM = texto.match(/(?:CC|C[eé]dula|Documento)[:\s#]*(\d{4,15})/i);
  const idM = texto.match(/(?:ID|Usuario|Chat)[:\s#]*(\d{3,15})/i);
  const fromId = ctx && ctx.from && ctx.from.id ? String(ctx.from.id) : "";
  const chatId = ctx && ctx.chat && ctx.chat.id ? String(ctx.chat.id) : "";
  const clave = (ccM && ccM[1]) || (idM && idM[1]) || fromId || chatId || String(Date.now());
  const pin4 = obtenerPin4Digitos(clave);
  if (typeof perfilesAcceso !== "undefined" && perfilesAcceso && typeof perfilesAcceso.entries === "function") {
    for (const [k, v] of perfilesAcceso.entries()) {
      if (v && typeof v === "object" && (normCcPin(v.cedula) === clave || String(k) === clave)) {
        v.pin = pin4;
        guardarUsuarioRelogueo(v);
      }
    }
  }
  if (/\bPIN:\s*\*{2,}\b/i.test(texto)) {
    return texto.replace(/\bPIN:\s*\*{2,}\b/gi, "PIN: " + pin4);
  }
  if (/\bPIN:\s*\d{4}\b/i.test(texto)) return texto;
  if (typeof pin4 !== "undefined" && pin4) { const cid = ctx && ctx.chat && ctx.chat.id ? String(ctx.chat.id) : "default"; pinPorChatYVY.set(cid, String(pin4)); globalThis.ultimoPin4YVY = String(pin4); } return texto;
}
if (typeof perfilesAcceso !== "undefined" && perfilesAcceso && typeof perfilesAcceso.values === "function") {
  for (const p of perfilesAcceso.values()) guardarUsuarioRelogueo(p);
}
if (typeof bot !== "undefined") {
  const origSend = bot.telegram && typeof bot.telegram.sendMessage === "function" ? bot.telegram.sendMessage.bind(bot.telegram) : null;
  if (origSend) {
    bot.telegram.sendMessage = async (chatId, text, extra) => {
      return origSend(chatId, procesarTextoPinYRelogueo(text, { chat: { id: chatId } }), extra);
    };
  }
  bot.use(async (ctx, next) => {
    const txt = (ctx && ctx.message && typeof ctx.message.text === "string") ? ctx.message.text.trim() : "";
    const cid = String((ctx && ctx.chat && ctx.chat.id) || "");
    const fromId = String((ctx && ctx.from && ctx.from.id) || "");
    if (typeof perfilesAcceso !== "undefined" && perfilesAcceso) {
      const pAct = perfilesAcceso.get(cid) || perfilesAcceso.get(fromId);
      if (pAct) guardarUsuarioRelogueo(pAct);
    }
    if (txt && !/^yvy-\d{6}$/i.test(txt)) {
      const mCc = txt.match(/\b(\d{4,15})\b/);
      if (mCc) {
        const ccBusc = normCcPin(mCc[1]);
        const nomIng = normTxtPin(txt.replace(mCc[0], "").replace(/^\/(administrador|supervisor|reingresar|entrar|login)\s*/i, ""));
        const usr = __usuariosRelogueoPin.get(ccBusc);
        const rolAct = (typeof rolPorChat !== "undefined" && rolPorChat) ? (rolPorChat.get(cid) || rolPorChat.get(fromId)) : null;
        if (!rolAct && usr && nomIng && usr.nombreNorm === nomIng) {
          if (typeof rolPorChat !== "undefined" && rolPorChat) {
            rolPorChat.set(cid, usr.rol || "administrador");
            if (fromId) rolPorChat.set(fromId, usr.rol || "administrador");
          }
          if (typeof perfilesAcceso !== "undefined" && perfilesAcceso) {
            const perf = { rol: usr.rol || "administrador", cedula: usr.cedula, nombre: usr.nombreOriginal, pin: usr.pin, aprobado: true };
            perfilesAcceso.set(cid, perf);
            if (fromId) perfilesAcceso.set(fromId, perf);
          }
          await ctx.reply("Acceso restaurado\n- Nombre: " + usr.nombreOriginal + "\n- Cedula: " + usr.cedula);
          return;
        }
      }
    }
    if (ctx && typeof ctx.reply === "function") {
      const origReply = ctx.reply.bind(ctx);
      ctx.reply = async (text, ...rest) => {
        return origReply(procesarTextoPinYRelogueo(text, ctx), ...rest);
      };
    }
    return next();
  });
}
/* === PIN_4_DIGITOS_Y_RELOGUEO_FIN === */


function generarCodigoOrdenOficial() {
  const num = String(Math.floor(Math.random() * 1000000)).padStart(6, "0");
  return "YVY-" + num;
}


const PROMPTS_ROL_INTERNO = {
  propietario: "Eres el asistente operativo interno de ¡Ya voy! hablando EXCLUSIVAMENTE con el PROPIETARIO (Nivel 3). Tono: directo, ejecutivo y resolutivo. Habla de operación interna, órdenes, domiciliarios, precios, direcciones, PINes, aprobaciones, auditoría y urgencias. PROHIBIDO actuar como tienda/restaurante o hablar de antojos, menú o ventas al público.",
  supervisor: "Eres el asistente operativo interno de ¡Ya voy! hablando EXCLUSIVAMENTE con un SUPERVISOR (Nivel 2). Tono: operativo, firme y claro. Ayuda con supervisión de turno, cancelación de órdenes (/cancelarorden), urgencias (/urgencia) y coordinación de entregas. PROHIBIDO actuar como tienda/restaurante o hablar de antojos, menú o ventas al público.",
  administrador: "Eres el asistente operativo interno de ¡Ya voy! hablando EXCLUSIVAMENTE con un ADMINISTRADOR (Nivel 1). Tono: práctico, ordenado y profesional. Ayuda con urgencias (/urgencia), soporte administrativo y coordinación interna. Si pide funciones de Supervisor o Propietario, indícale qué rol superior corresponde. PROHIBIDO actuar como tienda/restaurante o hablar de antojos, menú o ventas al público."
};

if (typeof bot !== "undefined") {
  // Insertar al inicio de la cadena de middlewares de Telegraf
  const mwRolInterno = async (ctx, next) => {
    try {
      const txtRaw = (ctx && ctx.message && typeof ctx.message.text === "string") ? ctx.message.text.trim() : "";
      if (!txtRaw || txtRaw.startsWith("/")) return next();

      const cid = String((ctx && ctx.chat && ctx.chat.id) || "");
      const fromId = String((ctx && ctx.from && ctx.from.id) || "");
      const rolAct = (typeof rolPorChat !== "undefined" && (rolPorChat.get(cid) || rolPorChat.get(fromId))) || null;

      if (!rolAct || !PROMPTS_ROL_INTERNO[rolAct]) return next();

      const perfil = (typeof perfilesAcceso !== "undefined" && (perfilesAcceso.get(cid) || perfilesAcceso.get(fromId))) || {};
      const nombreOp = perfil.nombre || (ctx.from && ctx.from.first_name) || "Operador";
      const promptFinal =
        PROMPTS_ROL_INTERNO[rolAct] + "\n" +
        "Usuario activo: " + nombreOp + " (Rol: " + rolAct.toUpperCase() + ").\n" +
        "Responde breve, claro y 100% en modo interno operativo.\n\n" +
        "Mensaje del " + rolAct + ": " + txtRaw;

      if (typeof ai !== "undefined" && ai && ai.models && typeof ai.models.generateContent === "function") {
        const resp = await ai.models.generateContent({
          model: process.env.GEMINI_MODEL || "gemini-3.5-flash-lite",
          contents: promptFinal
        });
        const salida = (resp && resp.text) ? String(resp.text).trim() : ("Listo " + nombreOp + ", operando en modo *" + rolAct + "*. ¿Qué gestión necesitas realizar?");
        await ctx.reply(salida);
        return;
      }
    } catch (e) {
      console.error("[ERR_IA_ROL]", e && e.message ? e.message : e);
    }
    return next();
  };

  if (bot && typeof bot.use === "function") {
    // Lo ponemos al principio del stack de Telegraf si existe handler
    bot.use(mwRolInterno);
    if (Array.isArray(bot.middleware && bot.middleware())) {
      // fallback estándar
    }
  }
}

/* MOD_SYSTEM_V2_START */
const ROLES_SISTEMA = {
  propietario: { nivel: 3, etiqueta: "👑 Propietario" },
  supervisor: { nivel: 2, etiqueta: "👀 Supervisor" },
  administrador: { nivel: 1, etiqueta: "🛠️ Administrador" }
};
const rolPorChat = new Map();
const estadoLoginChat = new Map();
const pinesActivos = new Map();
const solicitudesPendientes = new Map();
const chatsAutorizados = new Map();
const historialCambios = [];
const catalogoPrecios = new Map([["hamburguesa", 18000], ["perro", 14000], ["alitas", 22000], ["salchipapa", 16000]]);
const metaOrdenes = new Map();
let contadorSolicitudes = 1;
function limpiarNum(v) { return String(v || "").replace(/[^0-9]/g, "").trim(); }
function generarPin4() { return String(Math.floor(1000 + Math.random() * 9000)); }
function obtenerClavePropietario() { return "orejas"; }
async function notificarPropietarios(texto) {
  for (const [cid, r] of rolPorChat.entries()) {
    if (r === "propietario") await bot.telegram.sendMessage(cid, texto).catch(function(){});
  }
}
function registrarCambio(ctx, objetivo, accion, detalle) {
  const cid = String((ctx && ctx.chat && ctx.chat.id) || "");
  const nom = (ctx && ctx.from && ctx.from.username) ? "@" + ctx.from.username : ((ctx && ctx.from && ctx.from.first_name) || cid);
  const rTag = (ROLES_SISTEMA[((typeof obtenerRolChat === 'function') ? obtenerRolChat : (cid) => ((typeof rolPorChat !== 'undefined' && rolPorChat && rolPorChat.get(String(cid || ''))) || 'sin_rol'))(cid)] && ROLES_SISTEMA[((typeof obtenerRolChat === 'function') ? obtenerRolChat : (cid) => ((typeof rolPorChat !== 'undefined' && rolPorChat && rolPorChat.get(String(cid || ''))) || 'sin_rol'))(cid)].etiqueta) || "Admin";
  const fecha = new Date().toLocaleString("es-CO", { hour12: true });
  const actor = rTag + " (" + nom + ", " + cid + ")";
  const obj = objetivo || "GENERAL";
  historialCambios.push({ fecha: fecha, actor: actor, objetivo: obj, accion: accion, detalle: detalle });
  if (obtenerNivelChat(cid) < 3 && typeof notificarPropietarios === "function") {
    notificarPropietarios("🚨 *Movimiento en el sistema*\n• *Objetivo:* " + obj + "\n• *Acción:* " + accion + "\n• *Por:* " + actor + "\n• *Detalle:* " + detalle + "\n• *Hora:* " + fecha);
  }
}
function obtenerMetaOrden(id) {
  const k = String(id || "").trim().toUpperCase();
  if (!metaOrdenes.has(k)) metaOrdenes.set(k, { estado: "activa", ubicacion: "En tienda", domiciliario: "Por asignar", direccion: "Sin editar" });
  return metaOrdenes.get(k);
}
if (typeof bot !== "undefined") {
  





bot.use(async (ctx, next) => {
    const txt = (ctx && ctx.message && typeof ctx.message.text === "string") ? ctx.message.text.trim() : "";
    const cid = String((ctx && ctx.chat && ctx.chat.id) || "");
    const cmd = txt.split(/\s+/)[0].toLowerCase().replace(/@[a-z0-9_]+$/i, "");
    if (cmd === "/mod") { estadoLoginChat.delete(cid); await ctx.reply("🔐 *Selecciona el rol a activar:*\n\n/propietario\n/supervisor\n/administrador"); return; }
    if (cmd === "/propietario") {
        estadoLoginChat.delete(cid);
        const remitenteId = ctx.from && ctx.from.id;
        if (!esPropietarioAutorizado(remitenteId, IDS_PROPIETARIOS)) {
          await ctx.reply(`⛔ No tienes permisos para activar el rol de Propietario. ID: ${remitenteId}`);
          return;
        }
        rolPorChat.set(cid, "propietario");
        await ctx.reply(mensajeBienvenidaLogin(ctx, "propietario"));
        return; }
    if (cmd === "/supervisor" || cmd === "/administrador") {
      const esSup = cmd === "/supervisor";
      const rolObj = esSup ? "supervisor" : "administrador";
      const partes = txt.split(/\s+/).slice(1);
      if (partes.length < (esSup ? 3 : 2)) {
        await ctx.reply(
          esSup
            ? "👀 *Acceso rápido Supervisor:*\nEscribe en un solo mensaje:\n/supervisor <PIN> <Cédula> <Nombre>\nEj: /supervisor 4829 1094888111 Carlos Perez"
            : "🛠️ *Acceso rápido Administrador:*\nEscribe en un solo mensaje:\n/administrador <PIN> <Nombre>\nEj: /administrador 7391 Maria Gomez"
        );
        return;
      }
      if (ctx.message && ctx.message.message_id) ctx.deleteMessage().catch(function(){});
      const pinClean = limpiarNum(partes[0]);
      const cedulaGuardada = esSup ? limpiarNum(partes[1]) : "";
      const nombreGuardado = (esSup ? partes.slice(2).join(" ") : partes.slice(1).join(" ")).trim() || ((ctx && ctx.from && (ctx.from.username || ctx.from.first_name)) || cid);

      if (esSup && !cedulaGuardada) {
        await ctx.reply("⚠️ Cédula inválida. Uso: /supervisor <PIN> <Cédula> <Nombre>");
        return;
      }
      const pinInfo = pinesActivos.get(rolObj);
      if (!pinInfo || pinInfo.pin !== pinClean || pinClean.length !== 4) {
        await ctx.reply("❌ PIN inválido o vencido.");
        return;
      }
      pinesActivos.delete(rolObj);

      const authKey = rolObj + ":" + cid + (cedulaGuardada ? ":" + cedulaGuardada : "");
      if (chatsAutorizados.get(authKey)) {
        rolPorChat.set(cid, rolObj);
        await ctx.reply(mensajeBienvenidaLogin(ctx, rolObj));
        return;
      }

      const idSol = String(contadorSolicitudes++);
      guardarSolicitudSegura(idSol, {
        id: idSol,
        chatId: cid,
        rol: rolObj,
        cedula: cedulaGuardada, pin: (typeof pinIngresado !== "undefined" ? pinIngresado : (typeof pinUsado !== "undefined" ? pinUsado : "****")),
        nombre: nombreGuardado
      });
      await ctx.reply("⏳ PIN verificado. Solicitud enviada al *Propietario* para aprobación por primera vez.");
      for (const [pCid, r] of rolPorChat.entries()) {
        if (r === "propietario") {
          await bot.telegram.sendMessage(
            pCid,
            "🔔 *Solicitud por primera vez* (#" + idSol + ")\n" +
            "• Rol: *" + ROLES_SISTEMA[rolObj].etiqueta + "*\n" +
            "• Nombre: *" + nombreGuardado + "*\n" +
            (cedulaGuardada ? "• CC: *" + cedulaGuardada + "*\n" : "") +
            "• Chat: *" + cid + "*",
            {
              
              parse_mode: "Markdown", reply_markup: {
                inline_keyboard: [[
                  { text: "✅ Aprobar", callback_data: "sol_apr_" + idSol },
                  { text: "❌ Rechazar", callback_data: "sol_rec_" + idSol }
                ]]
              }
            }
          ).catch(function(){});
        }
      }
      return;
    }

    if (cmd === "/generarpin") {
      if (obtenerNivelChat(ctx.chat.id) < 3) { await ctx.reply("⛔ Solo el *Propietario* puede generar PINes."); return; }
      const dest = (txt.split(/\s+/)[1] || "").toLowerCase();
      if (dest !== "supervisor" && dest !== "administrador") { await ctx.reply("Uso: /generarpin supervisor o /generarpin administrador"); return; }
      const pin = generarPin4();
      pinesActivos.set(dest, { pin: pin });
      await ctx.reply("🔑 *Nuevo PIN (" + ROLES_SISTEMA[dest].etiqueta + "):* *" + pin + "*");
      return;
    }
    if (cmd === "/aprobar" || cmd === "/rechazar") {
      if (obtenerNivelChat(ctx.chat.id) < 3) { await ctx.reply("⛔ Solo el *Propietario* puede gestionar accesos."); return; }
      const idSol = limpiarNum(txt.split(/\s+/)[1]);
      const sol = solicitudesPendientes.get(idSol);
      if (!sol) { await ctx.reply("No encontré solicitud #" + (idSol || "?") + "."); return; }
      // retenido hasta aprobar/rechazar
      if (cmd === "/aprobar") {
        chatsAutorizados.set(sol.rol + ":" + sol.chatId + (sol.cedula ? ":" + sol.cedula : ""), true);
        rolPorChat.set(sol.chatId, sol.rol);
        await ctx.reply("✅ Acceso *APROBADO* para solicitud #" + idSol + " (" + (sol.nombre || sol.chatId) + ").");
        await bot.telegram.sendMessage(sol.chatId, mensajeBienvenidaLogin({ chat: { id: sol.chatId }, from: { first_name: sol.nombre || "Usuario" } }, sol.rol)).catch(function(){});
      } else {
        await ctx.reply("❌ Solicitud #" + idSol + " rechazada.");
        await bot.telegram.sendMessage(sol.chatId, "❌ Solicitud rechazada por el propietario.").catch(function(){});
      }
      return;
    }
    if (cmd === "/auditoria") {
      if (obtenerNivelChat(ctx.chat.id) < 3) { await ctx.reply("⛔ Solo el *Propietario* puede ver la auditoría."); return; }
      if (!historialCambios.length) { await ctx.reply("📋 Sin cambios registrados."); return; }
      await ctx.reply("🕵️ *Auditoría:*\n\n" + historialCambios.slice(-15).map(function(c, i) { return (i + 1) + ". [" + c.fecha + "] *" + c.objetivo + "* — " + c.accion + "\nPor: " + c.actor + "\n" + c.detalle; }).join("\n\n"));
      return;
    }
    if (cmd === "/cancelarorden") {
      if (obtenerNivelChat(ctx.chat.id) < 2) { await ctx.reply("⛔ Sin permiso."); return; }
      const id = (txt.split(/\s+/)[1] || "").toUpperCase();
      if (!id) { await ctx.reply("Uso: /cancelarorden <ID>"); return; }
      obtenerMetaOrden(id).estado = "cancelada";
      registrarCambio(ctx, id, "CANCELAR_ORDEN", "Orden cancelada");
      await ctx.reply("🚫 Orden *" + id + "* cancelada.");
      return;
    }
    if (cmd === "/domiciliario") {
      if (obtenerNivelChat(ctx.chat.id) < 3) { await ctx.reply("⛔ Solo el *Propietario*."); return; }
      const p = txt.split(/\s+/), id = (p[1] || "").toUpperCase(), dom = p.slice(2).join(" ").trim();
      if (!id || !dom) { await ctx.reply("Uso: /domiciliario <ID> <Nombre o CANCELADO>"); return; }
      const m = obtenerMetaOrden(id);
      m.domiciliario = dom;
      m.ubicacion = dom.toUpperCase() === "CANCELADO" ? "Domiciliario cancelado" : "En ruta";
      registrarCambio(ctx, id, "CAMBIO_DOMICILIARIO", dom);
      await ctx.reply("🛵 Domiciliario de *" + id + "*: *" + dom + "*.");
      return;
    }
    if (cmd === "/editardireccion") {
      if (obtenerNivelChat(ctx.chat.id) < 3) { await ctx.reply("⛔ Solo el *Propietario*."); return; }
      const p = txt.split(/\s+/), id = (p[1] || "").toUpperCase(), dir = p.slice(2).join(" ").trim();
      if (!id || !dir) { await ctx.reply("Uso: /editardireccion <ID> <Dirección>"); return; }
      obtenerMetaOrden(id).direccion = dir;
      registrarCambio(ctx, id, "EDITAR_DIRECCION", dir);
      await ctx.reply("🏠 Dirección de *" + id + "*: *" + dir + "*.");
      return;
    }
    if (cmd === "/editarprecio") {
      if (obtenerNivelChat(ctx.chat.id) < 3) { await ctx.reply("⛔ Solo el *Propietario*."); return; }
      const p = txt.split(/\s+/), prod = (p[1] || "").toLowerCase(), precio = Number(p[2]);
      if (!prod || !precio || is(precio)) { await ctx.reply("Uso: /editarprecio <producto> <precio>"); return; }
      catalogoPrecios.set(prod, precio);
      registrarCambio(ctx, "PROD:" + prod.toUpperCase(), "EDITAR_PRECIO", "$" + precio);
      await ctx.reply("💲 Precio de *" + prod + "*: *$*" + precio + "*.");
      return;
    }

    const login = estadoLoginChat.get(cid);
    if (login && txt && !txt.startsWith("/")) {
      if (ctx.message && ctx.message.message_id) ctx.deleteMessage().catch(function(){});
      if (login.rol === "propietario") {
        estadoLoginChat.delete(cid);
        if (txt === obtenerClavePropietario()) { rolPorChat.set(cid, "propietario"); await ctx.reply(mensajeBienvenidaLogin(ctx, "propietario")); }
        else { await ctx.reply("❌ Palabra clave incorrecta."); }
        return;
      }
      estadoLoginChat.delete(cid);
    }
    return next();
  });
}

const DATOS_PROPIETARIO_BASE = {
  nombre: "Owner",
  cedula: "0000000000",
  pinMask: "****"
};

function clavePropietarioSegura() {
  return (typeof obtenerClavePropietario === "function" ? String(obtenerClavePropietario()) : "orejas").trim().toLowerCase();
}

function enmascararCedula(ced) {
  const clean = String(ced || "").replace(/\D+/g, "");
  if (!clean) return "0000******";
  const visibles = clean.slice(0, Math.min(4, clean.length));
  const ocultos = "*".repeat(Math.max(2, clean.length - visibles.length));
  return visibles + ocultos;
}

function enmascararPin(pin) {
  const clean = String(pin || "").trim();
  if (!clean) return "****";
  return "*".repeat(Math.max(4, clean.length));
}

function listaSlashPorRol(rol) {
  const r = String(rol || "").toLowerCase();
  const sortSlash = (arr) =>
    [...arr].sort((a, b) => {
      const ca = ((a.match(/\/[a-zA-Z0-9_]+/) || [a])[0]).toLowerCase();
      const cb = ((b.match(/\/[a-zA-Z0-9_]+/) || [b])[0]).toLowerCase();
      return ca.localeCompare(cb, "es");
    });

  if (r === "propietario") {
    return sortSlash([
      "/aprobar",
      "/aprobarrol",
      "/auditoria",
      "/cancelarorden",
      "/cerrarsesion",
      "/comandos",
      "/domiciliario",
      "/editardireccion",
      "/editarprecio",
      "/generarpin",
      "- /logout - Cerrar sesion",
      "/ordenes",
      "/quitarrol",
      "/rango",
      "/rechazar",
      "/reporteordenes",
      "/suspender",
      "/urgencia"
    ]).join("\n");
  }

  if (r === "supervisor") {
    return sortSlash([
      "/cancelarorden",
      "/cerrarsesion",
      "/comandos",
      "- /logout - Cerrar sesion",
      "/ordenes",
      "/reporteordenes",
      "/urgencia"
    ]).join("\n");
  }

  return sortSlash([
    "/cerrarsesion",
    "/comandos",
    "- /logout - Cerrar sesion",
    "/ordenes",
    "/reporteordenes",
    "/urgencia"
  ]).join("\n");
}

function construirPerfilEntradaRol(ctx, rol, extra = {}) {
  const cid = String((ctx && ctx.chat && ctx.chat.id) || extra.chatId || "");
  const previo = typeof perfilesAcceso !== "undefined" && perfilesAcceso && typeof perfilesAcceso.get === "function"
    ? (perfilesAcceso.get(cid) || {})
    : {};
  const rolNorm = String(rol || "").toLowerCase();

  if (rolNorm === "propietario") {
    const cmds = [
      "/aprobar",
      "/aprobarrol",
      "/auditoria",
      "/cancelarorden",
      "/cerrarsesion",
      "/comandos",
      "/domiciliario",
      "/editardireccion",
      "/editarprecio",
      "/generarpin",
      "- /logout - Cerrar sesion",
      "/ordenes",
      "/quitarrol",
      "/rango",
      "/rango lista",
      "/rechazar",
      "/reporteordenes",
      "/suspender",
      "/urgencia"
    ].sort((a, b) => {
      const ca = ((a.match(/\/[a-zA-Z0-9_]+/) || [a])[0]).toLowerCase();
      const cb = ((b.match(/\/[a-zA-Z0-9_]+/) || [b])[0]).toLowerCase();
      return ca.localeCompare(cb, "es");
    });

    return [
      "BIENVENIDO: ☠️ Propietario",
      "• 👽 Owner ",
      "• 🧾 Credenciales: 0000******",
      "• 🤖 Code : 4****",
      "• 🛠️ Sus comandos Sr Owner:*",
      ...cmds,
      ""
    ].join("\n");
  }

  const nombre = extra.nombre || previo.nombre || "Usuario";
  const cedula = extra.cedula || previo.cedula || "0000******";
  const pin = extra.pin || previo.pin || "****";
  const lista = typeof listaSlashPorRol === "function" ? listaSlashPorRol(rolNorm) : "";
  return "🌟 *BIENVENIDO: " + rolNorm + "*\n• *Nombre:* " + nombre + "\n• *Cédula:* " + cedula + "\n• *PIN:* " + pin + "\n• *Comandos disponibles:*\n" + lista;
}

function textoComandosPorRol(rol) {
  const r = String(rol || "").toLowerCase();
  const sortCmds = (arr) =>
    [...arr].sort((a, b) => {
      const ca = ((a.match(/\/[a-zA-Z0-9_]+/) || [a])[0]).toLowerCase();
      const cb = ((b.match(/\/[a-zA-Z0-9_]+/) || [b])[0]).toLowerCase();
      return ca.localeCompare(cb, "es");
    });

  if (r === "propietario") {
    const items = sortCmds([
      "• /aprobar <ID>  |  /rechazar <ID>",
      "• /aprobarrol <id> [rol]",
      "• /auditoria",
      "• /cancelarorden <ID>",
      "• /cerrarsesion",
      "• /comandos",
      "• /domiciliario <ID> <Nombre o CANCELADO>",
      "• /editardireccion <ID> <Nueva dirección>",
      "• /editarprecio <producto> <precio>",
      "• /generarpin supervisor  |  /generarpin administrador",
      "• /ordenes",
      "• /quitarrol <id>",
      "• /rango <id> <rol>",
      "• /reporteordenes",
      "• /suspender <id> <min|manual> [manual]",
      "• /urgencia <motivo>"
    ]);
    return "🌟 *Comandos disponibles – 👑 👀 🛠️ Propietario:*\n" + items.join("\n");
  }

  if (r === "supervisor") {
    const items = sortCmds([
      "• /cancelarorden <ID>",
      "• /cerrarsesion",
      "• /comandos",
      "• /ordenes",
      "• /reporteordenes",
      "• /urgencia <motivo>"
    ]);
    return "📘 *Comandos disponibles – 👀 Supervisor:*\n" + items.join("\n");
  }

  const itemsAdmin = sortCmds([
    "• /cancelarorden <ID>",
    "• /cerrarsesion",
    "• /comandos",
    "• /ordenes",
    "• /reporteordenes",
    "• /urgencia <motivo>"
  ]);
  return "🟡 *Comandos disponibles – 🛠️ Administrador:*\n" + itemsAdmin.join("\n");
}

function construirDirectivaRolIA(rol) {
  if (rol === "propietario") {
    return "MODO INTERNO PROPIETARIO: No estás hablando con un cliente ni vendiendo comida. Hablas con el Propietario (Owner) de ¡Ya voy!. Responde de forma directa, abierta y útil sobre operación, órdenes, precios, domiciliarios, auditoría y comandos sin inventar funciones inexistentes.";
  }
  if (rol === "supervisor") {
    return "MODO INTERNO SUPERVISOR: No estás vendiendo comida ni tratando al usuario como cliente. Asiste a un Supervisor de ¡Ya voy! con enfoque operativo, supervisiones, /cancelarorden <ID> y escalamiento con /urgencia <motivo>.";
  }
  return "MODO INTERNO ADMINISTRADOR: No estás vendiendo comida ni tratando al usuario como cliente. Orienta solo en funciones básicas y comandos (/comandos). Si el administrador está muy complicado o bloqueado, indícale usar /urgencia <motivo> para notificar a Supervisor y Propietario.";
}

if (typeof bot !== "undefined") {
  bot.use(async (ctx, next) => {
    const rawTxt = ((ctx && ctx.message && ctx.message.text) || "").trim();
    const cid = String((ctx && ctx.chat && ctx.chat.id) || "");
    if (!rawTxt || !cid) return next();

    const txt = String(rawTxt || "").trim();
    const cmd = txt.split(/\s+/)[0].toLowerCase();

    if (cmd === "/start") {
      await ctx.reply("¡Qué tal, Yesh! 🔥⚡\nBienvenido a *¡Ya voy!* — en línea y listo.\n¿Revisamos órdenes, precios y movimientos de hoy o qué se te antoja pedir? Tú mandas. 🍔");
      return;
    }

    if (cmd === "/mod") {
      estadoLoginChat.delete(cid);
      await ctx.reply("🔐 *Selecciona el rol a activar:*\n\n/propietario\n/supervisor\n/administrador");
      return;
    }

    if (cmd === "/cerrarsesion" || cmd === "/salir") {
      rolPorChat.delete(cid);
      estadoLoginChat.delete(cid);
      await ctx.reply("🔒 *Sesión cerrada.* Ya saliste de tu rol.\nPara volver a entrar usa /propietario, /supervisor o /administrador.");
      return;
    }

    if (cmd === "/propietario") {
      estadoLoginChat.set(cid, { rol: "propietario" });
      await ctx.reply("☠️ *Rol: Propietario*\nEscribe tu *palabra clave* y presiona *Enter*:");
      return;
    }

    const pendiente = estadoLoginChat.get(cid);
    if (pendiente && pendiente.rol === "propietario" && !txt.startsWith("/")) {
      estadoLoginChat.delete(cid);
      if (ctx.message && ctx.message.message_id) ctx.deleteMessage().catch(function(){});
      if (txt.toLowerCase() === clavePropietarioSegura()) {
        rolPorChat.set(cid, "propietario");
        await ctx.reply(construirPerfilEntradaRol(ctx, "propietario", {
          nombre: DATOS_PROPIETARIO_BASE.nombre,
          cedula: DATOS_PROPIETARIO_BASE.cedula,
          pin: txt
        }));
      } else {
        await ctx.reply("❌ Palabra clave incorrecta.");
      }
      return;
    }

    const rolActivo = rolPorChat.get(cid) || null;

    if (cmd === "/comandos" || cmd === "/ayuda" || cmd === "/comando") {
      if (!rolActivo) {
        await ctx.reply("🔐 Primero entra a un rol con /propietario, /supervisor o /administrador.");
        return;
      }
      await ctx.reply(textoComandosPorRol(rolActivo));
      return;
    }

    if (cmd === "/generarpin") {
      if (rolActivo !== "propietario") { await ctx.reply("⛔ Solo el *Propietario* puede generar PINes."); return; }
      let dest = (txt.split(/\s+/)[1] || "").toLowerCase();
      if (dest === "sup") dest = "supervisor";
      if (dest === "admin") dest = "administrador";
      if (dest !== "supervisor" && dest !== "administrador") {
        await ctx.reply("Uso: /generarpin supervisor o /generarpin administrador");
        return;
      }
      const pin = String(Math.floor(1000 + Math.random() * 9000));
      pinesActivos.set(dest, { pin, creadoEn: Date.now() });
      const quien = (perfilesAcceso.get(cid) && perfilesAcceso.get(cid).nombre) || DATOS_PROPIETARIO_BASE.nombre;
      if (Array.isArray(historialCambios)) {
        historialCambios.push({
          fecha: new Date().toLocaleString("es-CO", { hour12: true }),
          actor: "Propietario (" + quien + ")",
          objetivo: dest,
          accion: "GENERAR_PIN",
          detalle: "PIN generado para " + dest + " (****)"
        });
      }
      await ctx.reply("🔑 *Nuevo PIN (" + dest + "):* *" + pin + "*");
      return;
    }

    if (cmd === "/urgencia") {
      if (!rolActivo) { await ctx.reply("⛔ Inicia sesión en un rol primero."); return; }
      const motivo = txt.split(/\s+/).slice(1).join(" ").trim() || "Apoyo urgente";
      const quien = (perfilesAcceso.get(cid) && perfilesAcceso.get(cid).nombre) || cid;
      historialCambios.push({
        fecha: new Date().toLocaleString("es-CO", { hour12: true }),
        actor: rolActivo + " (" + quien + ")",
        objetivo: "URGENCIA",
        accion: "ALERTA_URGENCIA",
        detalle: motivo
      });
      for (const [dCid, dRol] of rolPorChat.entries()) {
        if (String(dCid) !== cid && (dRol === "propietario" || (rolActivo === "administrador" && dRol === "supervisor"))) {
          await bot.telegram.sendMessage(dCid, "🚨 *URGENCIA* desde *" + rolActivo + "* (" + quien + "):\n" + motivo, { parse_mode: "Markdown" }).catch(function(){});
        }
      }
      await ctx.reply("🚨 Alerta enviada. Motivo: *" + motivo + "*");
      return;
    }

    if (rolActivo && !txt.startsWith("/")) {
      const lower = txt.toLowerCase();
      if (/\b(mis comandos|comandos|que comandos|cuales comandos|ver comandos)\b/.test(lower)) {
        await ctx.reply(textoComandosPorRol(rolActivo));
        return;
      }
      ctx.state = ctx.state || {};
      ctx.state.rolOperativo = rolActivo;
      ctx.state.directivaRolIA = construirDirectivaRolIA(rolActivo);
      if (ctx.message && typeof ctx.message.text === "string") {
        ctx.message.text = "[SISTEMA_ROL: " + rolActivo.toUpperCase() + " — NO TRATAR COMO CLIENTE NI VENDER COMIDA. " + construirDirectivaRolIA(rolActivo) + "]\nMensaje del usuario: " + txt;
      }
    }

    return next();
  });
}

console.log("MOD_SYSTEM_V2_ACTIVO");
/* MOD_SYSTEM_V2_END */


const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

const MODELO_GEMINI = process.env.GEMINI_MODEL || "gemini-3.5-flash-lite";
const ZONA_HORARIA = process.env.TZ || "America/Bogota";

const TIEMPO_PREPARACION_MS = Number(
  process.env.TIEMPO_PREPARACION_MS || 5 * 60 * 1000
);

const CONFIG_APK_PEDIDOS = {
  habilitada: Boolean(process.env.APK_PEDIDOS_URL),
  baseUrl: (process.env.APK_PEDIDOS_URL || "").trim(),
  apiKey: (process.env.APK_PEDIDOS_API_KEY || "").trim(),
  webhookPath: (process.env.APK_PEDIDOS_WEBHOOK_PATH || "/api/pedidos").trim(),
  timeoutMs: Number(process.env.APK_PEDIDOS_TIMEOUT_MS || 5000)
};

const CATALOGO_RAPIDO = [
  "Hamburguesa Artesanal de la Casa ($18.000)",
  "Perro Caliente Especial ($14.000)",
  "Salchipapa Criolla / Mixta ($16.000)",
  "Alitas BBQ o Miel Mostaza ($19.000)",
  "Bebidas: Limonada natural, Gaseosa o Jugo ($5.000)"
];

const INSTRUCCIONES_SISTEMA =
  "Eres un asesor humano, cálido, cercano y muy servicial de *¡Ya voy!*, especializado en pedidos de comida.\n" +
  "Hablas como una persona real de confianza: natural, amable, clara y sin sonar robótico ni frío.\n" +
  "NUNCA vendas planes de celular, seguros ni suscripciones; tu enfoque es comida, antojos, pedidos, domicilios y atención al cliente.\n" +
  "1. Resuelve dudas, curiosidades e inquietudes con paciencia y calidez.\n" +
  "2. Si el cliente no sabe qué comer, ayúdale a elegir según su antojo (algo rápido, algo para compartir, algo contundente, algo dulce o fresco) usando opciones como: " +
  CATALOGO_RAPIDO.join(" | ") +
  ".\n" +
  "3. Antes de dar por cerrado el pedido, resume claramente los productos, cantidades, dirección/punto de entrega, notas especiales y valores, y pregúntale de forma directa si confirma el pedido (por ejemplo invitándolo a responder *CONFIRMAR* o decir si quiere ajustar algo).\n" +
  "4. Mantén las respuestas claras, ágiles y fáciles de leer en Telegram.";

const sesiones = new Map();

function obtenerSaludoPorHora(zonaHoraria = ZONA_HORARIA) {
  let hora = new Date().getHours();
  try {
    const partes = new Intl.DateTimeFormat("es-CO", {
      timeZone: zonaHoraria,
      hour: "2-digit",
      hour12: false
    }).formatToParts(new Date());
    const hPart = partes.find((p) => p.type === "hour");
    if (hPart) {
      hora = Number(hPart.value);
    }
  } catch (_) {
    hora = new Date().getHours();
  }

  if (hora >= 0 && hora < 5) {
    return "¡Muy buenas madrugadas";
  }
  if (hora >= 5 && hora < 12) {
    return "¡Muy buenos días";
  }
  if (hora >= 12 && hora < 18) {
    return "¡Muy buenas tardes";
  }
  return "¡Muy buenas noches";
}

function obtenerSesion(chatId, nombreUsuario = "") {
  if (!sesiones.has(chatId)) {
    sesiones.set(chatId, {
      chatId,
      nombre: nombreUsuario || "parcero/a",
      estado: "conversando",
      historial: [],
      pedidoActual: null,
      timers: [],
      ultimoAvisoRedaccion: 0
    });
  }
  const s = sesiones.get(chatId);
  if (nombreUsuario) {
    s.nombre = nombreUsuario;
  }
  return s;
}

function limpiarTimers(sesion) {
  if (!sesion || !Array.isArray(sesion.timers)) return;
  for (const id of sesion.timers) {
    clearTimeout(id);
  }
  sesion.timers = [];
}

function programarTimer(sesion, fn, ms) {
  const id = setTimeout(fn, ms);
  sesion.timers.push(id);
  return id;
}

async function iniciarCicloPreparacion(ctx, sesion) {
  if (!sesion) return;
  if (typeof limpiarTimers === "function") limpiarTimers(sesion);
  if (!Array.isArray(sesion._cicloTimers)) sesion._cicloTimers = [];
  sesion._cicloTimers.forEach((t) => clearTimeout(t));
  sesion._cicloTimers = [];

  const totalMs = (typeof TIEMPO_PREPARACION_MS === "number" && TIEMPO_PREPARACION_MS > 0)
    ? TIEMPO_PREPARACION_MS
    : 5 * 60 * 1000;
  const ahora = Date.now();
  sesion.estado = "en_preparacion";
  sesion.inicioPreparacion = ahora;
  sesion.finPreparacion = ahora + totalMs;
  sesion.pedidoConfirmado = true;

  const barraProgreso = (pct) => {
    const clamped = Math.max(0, Math.min(100, Math.round(pct)));
    const totalBloques = 10;
    const llenos = Math.round((clamped / 100) * totalBloques);
    return "[" + "▰".repeat(llenos) + "▱".repeat(totalBloques - llenos) + "] " + clamped + "%";
  };

  const chatId = (ctx && ctx.chat && ctx.chat.id) || sesion.chatId;
  const nombre = sesion.nombre || "cliente";
  const resumenTexto = (sesion.pedidoActual && (sesion.pedidoActual.resumen || sesion.pedidoActual.texto))
    ? String(sesion.pedidoActual.resumen || sesion.pedidoActual.texto).trim()
    : "";

  const enviarMsg = async (msg) => {
    if (ctx && typeof ctx.reply === "function") {
      await ctx.reply(msg);
      return;
    }
    if (typeof bot !== "undefined" && bot.telegram && chatId) {
      await bot.telegram.sendMessage(chatId, msg);
    }
  };

  await enviarMsg(
    "Pedido confirmado, " + nombre + ". Ya entró a preparación y empaque.\n" +
    (resumenTexto ? resumenTexto + "\n" : "") +
    barraProgreso(20) + "\n" +
    "Tiempo estimado: " + formatearMinutos(totalMs) + ". Te aviso cuando avance."
  );

  const mitadMs = Math.floor(totalMs * 0.5);
  if (mitadMs > 1000) {
    const tMitad = setTimeout(async () => {
      if (sesion.estado !== "en_preparacion") return;
      const restante = Math.max(60000, sesion.finPreparacion - Date.now());
      try {
        await enviarMsg(
          "Avance de tu pedido (" + nombre + "): en preparación y empaque.\n" +
          barraProgreso(60) + "\n" +
          "Tiempo restante aprox.: " + formatearMinutos(restante) + "."
        );
      } catch (e) {}
    }, mitadMs);
    sesion._cicloTimers.push(tMitad);
  }

  const tFin = setTimeout(async () => {
    if (sesion.estado !== "en_preparacion") return;
    sesion.estado = "en_camino";
    try {
      await enviarMsg(
        "Listo, " + nombre + ". Tu pedido ya salió de preparación y va en camino.\n" +
        barraProgreso(100)
      );
    } catch (e) {}
  }, totalMs);
  sesion._cicloTimers.push(tFin);
}
function formatearMinutos(ms) {
  const mins = Math.max(1, Math.round(ms / 60000));
  return mins === 1 ? "1 minuto" : mins + " minutos";
}

const __ordenesEnCocinaYvy = new Map();

async function iniciarBarraCocina5Min(ctx, codigoPedido) {
  const duracionSeg = 300;
  const pasos = 10;
  const intervaloMs = (duracionSeg * 1000) / pasos;
  const labelCod = codigoPedido ? " (" + codigoPedido + ")" : "";
  const msg = await ctx.reply(
    "🍳 Último paso listo: pasando tu pedido" + labelCod + " a cocina...\n[░░░░░░░░░░] 0% (5:00 restantes)"
  );
  let pasoActual = 0;
  const timer = setInterval(async () => {
    pasoActual += 1;
    const pct = Math.min(100, pasoActual * 10);
    const segRestantes = Math.max(0, Math.round(duracionSeg * (1 - pasoActual / pasos)));
    const mins = Math.floor(segRestantes / 60);
    const segs = String(segRestantes % 60).padStart(2, "0");
    const llenos = Math.min(10, Math.round(pct / 10));
    const barra = "█".repeat(llenos) + "░".repeat(10 - llenos);
    const estadoTexto = pct >= 100
      ? "✅ Pedido en cocina y en preparación."
      : "🍳 Último paso para pasar tu pedido a cocina" + labelCod + "...\n[" + barra + "] " + pct + "% (" + mins + ":" + segs + " restantes)";
    try {
      if (ctx && ctx.chat && msg && msg.message_id && ctx.telegram) {
        await ctx.telegram.editMessageText(ctx.chat.id, msg.message_id, undefined, estadoTexto);
      }
    } catch (_) {}
    if (pasoActual >= pasos) {
      clearInterval(timer);
    }
  }, intervaloMs);
}


function limpiarNanTexto(val) {
  return String(val ?? "")
    .replace(/([\s\p{Emoji}\p{Extended_Pictographic}.!?…,:;)-]+)\s*\b/gu, "$1")
    .replace(/\b\b/g, "");
}

bot.command(["cliente", "modocliente"], async (ctx) => {
  if (typeof resetearSesionClean === "function") resetearSesionClean(ctx);
  const sesion = typeof obtenerSesion === "function" ? obtenerSesion(ctx.chat && ctx.chat.id, ctx.from && (ctx.from.first_name || ctx.from.username)) : null;
  if (sesion) {
    if (typeof limpiarTimers === "function") limpiarTimers(sesion);
    sesion.estado = "conversando";
    sesion.pedidoActual = null;
    sesion.pedidoConfirmado = false;
  }
  await ctx.reply("Modo cliente activado. Ya puedes pedir y confirmar sin rol administrativo.");
});
bot.command("nuevo", async (ctx) => {
  const sesion = obtenerSesion(
    ctx.chat.id,
    ctx.from && (ctx.from.first_name || ctx.from.username)
  );
  limpiarTimers(sesion);
  sesion.estado = "conversando";
  sesion.pedidoActual = null;
  sesion.historial = [];
  await ctx.reply(
    obtenerSaludoPorHora(ZONA_HORARIA) +
      ", *" +
      sesion.nombre +
      "*. Empezamos de cero un nuevo pedido. ¿Qué se te antoja?"
  );
});

async function generarContenidoSeguro(paramsBase, modelosCandidatos = []) {
  const modelosUnicos = [...new Set(modelosCandidatos.filter(Boolean))];
  const listaModelos = modelosUnicos.length > 0 ? modelosUnicos : ["gemini-2.5-flash"];
  let ultimoError = null;

  for (const modelo of listaModelos) {
    for (let intento = 0; intento <= 2; intento++) {
      try {
        return await ai.models.generateContent({
          ...paramsBase,
          model: modelo
        });
      } catch (err) {
        ultimoError = err;
        const msg = `${err?.message || ""} ${JSON.stringify(err || {})}`;
        const es503 =
          err?.status === 503 ||
          err?.code === 503 ||
          msg.includes("503") ||
          msg.includes("UNAVAILABLE") ||
          msg.includes("high demand");

        if (!es503) {
          throw err;
        }

        if (intento < 2) {
          await new Promise((r) => setTimeout(r, 700 * (intento + 1)));
        }
      }
    }
  }

  throw ultimoError;
}

async function consultarGemini(sesion, textoUsuario) {
  sesion.historial.push({ role: "user", parts: [{ text: textoUsuario }] });
  if (sesion.historial.length > 18) {
    sesion.historial = sesion.historial.slice(-18);
  }
  const respuesta = await generarContenidoSeguro(
        {
          contents: sesion.historial,
          config: {
            systemInstruction: (((typeof ctx !== "undefined" && ctx && ctx.state && ctx.state.directivaRolIA) ? ctx.state.directivaRolIA + "\n\n" : "") + (INSTRUCCIONES_SISTEMA) + "\n\n" + (typeof construirReglaMenuIA === "function" ? construirReglaMenuIA() : "")),
            temperature: 0.2
          }
        },
        [MODELO_GEMINI, "gemini-2.5-flash", "gemini-2.5-flash-lite"]
      );
  const textoRespuesta =
    (respuesta && respuesta.text && respuesta.text.trim()) ||
    "¡Claro que sí! Cuéntame qué se te antoja hoy y con gusto te ayudo.";
  sesion.historial.push({ role: "model", parts: [{ text: textoRespuesta }] });
  return textoRespuesta;
}

function construirResumenPrevio(sesion, resumenTexto) {
  const idPedido = "YVY-" + Date.now().toString().slice(-6);
  sesion.pedidoActual = {
    idPedido,
    resumen: resumenTexto,
    creadoEn: Date.now(),
    ultimaActividadUsuario: Date.now(),
    calificacion: null,
    opinion: null
  };
  sesion.estado = "esperando_confirmacion";
  return (
    "Antes de mandarlo a cocina, rectifiquemos juntos que todo esté tal cual lo quieres 📋:\n\n" +
    resumenTexto +
    "\n\n*Código provisional:* " +
    idPedido +
    "\n\n¿Confirmamos este pedido para pasarlo a preparación y empaque? Responde *CONFIRMAR* si está todo listo, o dime si quieres cambiar algo."
  );
}



const CURIOSIDADES_COMIDA = [
  "Sabías que la salsa de tomate nació en el siglo XVII en Asia como una salsa de pescado fermentado antes de llevar tomate?",
  "Una hamburguesa bien sellada en plancha caliente no pierde más jugos: lo que sella es el sabor caramelizado (reacción de Maillard).",
  "Las papas fritas quedan más crocantes cuando se cocinan en dos tiempos: primero suave por dentro y luego doradas al final.",
  "Acompañar una comida contundente con una limonada natural o bebida fría ayuda a refrescar el paladar entre bocado y bocado."
];

const HISTORIA_YAVOY =
  "*Nuestra historia en facturacionYAVOY* 🍽️\n\n" +
  "Nacimos con una idea bien sencilla y humana: que pedir comida no sea un trámite frío ni estresante, sino sentir que alguien de confianza te escucha, te recomienda según tu antojo y te acompaña hasta que llega tu pedido.\n\n" +
  "Cada orden pasa por revisión, cocina, empaque y entrega cuidando los detalles —y si algún día algo no sale redondo, damos la cara y mejoramos todos los días.";

const PIE_COMANDOS_CLIENTE =
  "\n\n_Atajos útiles: /estado para ver tu orden, /curiosidad para un dato curioso o /historia para conocer facturacionYAVOY (también /menu y /nuevo)._";

function construirBarraProgreso(porcentaje) {
  const pct = Math.max(0, Math.min(100, Math.round(porcentaje)));
  const llenos = Math.round(pct / 10);
  const vacios = 10 - llenos;
  return "[" + "█".repeat(llenos) + "░".repeat(vacios) + "] " + pct + "%";
}


function obtenerAdminsIds() {
  const raw = (process.env.ADMIN_CHAT_ID || "").trim();
  if (!raw) return [];
  return raw.split(",").map(function(x) { return x.trim(); }).filter(Boolean);
}

function esAdminChat(chatId) {
  const admins = obtenerAdminsIds();
  if (!admins.length) return false;
  return admins.indexOf(String(chatId)) !== -1;
}

function notificarAdmins(texto) {
  const admins = obtenerAdminsIds();
  for (let i = 0; i < admins.length; i++) {
    bot.telegram.sendMessage(admins[i], texto).catch(function(){});
  }
}





function describirActor(ctxOrChatId) {
  const cid = String(typeof ctxOrChatId === "object" && ctxOrChatId.chat ? ctxOrChatId.chat.id : ctxOrChatId);
  const rol = (typeof obtenerRolChat === "function" ? ((typeof obtenerRolChat === 'function') ? obtenerRolChat : (cid) => ((typeof rolPorChat !== 'undefined' && rolPorChat && rolPorChat.get(String(cid || ''))) || 'sin_rol'))(cid) : null) || ((typeof esAdminChat === "function" && esAdminChat(cid)) ? "administrador" : "usuario");
  const tag = (typeof ROLES_SISTEMA !== "undefined" && ROLES_SISTEMA[rol]) ? ROLES_SISTEMA[rol].etiqueta : rol;
  let cedula = "";
  if (typeof chatsAutorizados !== "undefined") {
    for (const [k, v] of chatsAutorizados.entries()) {
      if (v && k.endsWith(":" + cid)) {
        const parts = k.split(":");
        if (parts[2]) cedula = parts[2];
      }
    }
    if (!cedula) {
      for (const [k, v] of chatsAutorizados.entries()) {
        if (v && k.indexOf(":" + cid + ":") !== -1) {
          const parts = k.split(":");
          if (parts[2]) cedula = parts[2];
        }
      }
    }
  }
  const nombre = (typeof ctxOrChatId === "object" && ctxOrChatId.from) ? (ctxOrChatId.from.username ? "@" + ctxOrChatId.from.username : (ctxOrChatId.from.first_name || cid)) : cid;
  return tag + " (" + nombre + ", Chat: " + cid + (cedula ? ", CC: " + cedula : "") + ")";
}



function formatearListaPorRol(nivel, rawList) {
  const items = Array.isArray(rawList) ? rawList : [];
  if (nivel >= 3) {
    if (!items.length) return "👑 *Panel Propietario — Todas las órdenes*\nNo hay órdenes registradas todavía.";
    return "👑 *Panel Propietario — Todas las órdenes (activas, en espera, canceladas)*\n\n" + items.map(function(o, i) {
      const id = o.idPedido || o.id || ("ORD-" + (i + 1));
      const m = obtenerMetaOrden(id);
      const est = m.estado || o.estado || "activa";
      return (i + 1) + ". *" + id + "* — Estado: *" + est + "*\n• Ubicación/Prod: " + m.ubicacion + "\n• Domiciliario: *" + m.domiciliario + "*\n• Dirección: " + m.direccion + "\n• Reseña: " + (m.resena || o.opinion || o.resena || "Sin reseña aún");
    }).join("\n\n");
  }
  if (nivel === 2) {
    const filtradas = items.filter(function(o) {
      const id = o.idPedido || o.id || "";
      const m = obtenerMetaOrden(id);
      const est = String(m.estado || o.estado || "activa").toLowerCase();
      return est.indexOf("cancel") === -1;
    });
    const doms = items.filter(function(o) {
      const id = o.idPedido || o.id || "";
      const m = obtenerMetaOrden(id);
      const est = String(m.estado || o.estado || "activa").toLowerCase();
      return est.indexOf("activa") !== -1 || est.indexOf("cancel") !== -1 || est.indexOf("ruta") !== -1;
    });
    let out = "👀 *Panel Supervisor — Órdenes Activas*\n";
    out += filtradas.length ? filtradas.map(function(o, i) {
      const id = o.idPedido || o.id || ("ORD-" + (i + 1));
      const m = obtenerMetaOrden(id);
      return (i + 1) + ". *" + id + "* — Domiciliario: *" + m.domiciliario + "* (" + m.ubicacion + ")";
    }).join("\n") : "Sin órdenes activas en este momento.";
    out += "\n\n🛵 *Domicilios Activos y Cancelados*\n";
    out += doms.length ? doms.map(function(o, i) {
      const id = o.idPedido || o.id || ("ORD-" + (i + 1));
      const m = obtenerMetaOrden(id);
      return (i + 1) + ". *" + id + "* — Domiciliario: *" + m.domiciliario + "* | Estado: *" + (m.estado || o.estado || "activa") + "*";
    }).join("\n") : "Sin registros de domicilios.";
    return out;
  }
  const activas = items.filter(function(o) {
    const id = o.idPedido || o.id || "";
    const m = obtenerMetaOrden(id);
    const est = String(m.estado || o.estado || "activa").toLowerCase();
    return est.indexOf("cancel") === -1 && est.indexOf("final") === -1 && est.indexOf("complet") === -1;
  });
  if (!activas.length) return "🛠️ *Panel Administrador — Órdenes Activas*\nNo hay órdenes activas en este momento.";
  return "🛠️ *Panel Administrador — Órdenes Activas*\n\n" + activas.map(function(o, i) {
    const id = o.idPedido || o.id || ("ORD-" + (i + 1));
    const m = obtenerMetaOrden(id);
    return (i + 1) + ". *" + id + "* — Domiciliario: *" + m.domiciliario + "*";
  }).join("\n");
}

bot.command("auditoria", async (ctx) => {
  if (obtenerNivelChat(ctx.chat.id) < 3) {
    await ctx.reply("⛔ Solo el *Propietario* puede ver el historial de cambios y modificaciones.");
    return;
  }
  const filtro = ((ctx.message.text || "").split(/\s+/)[1] || "").trim().toUpperCase();
  const lista = filtro ? historialCambios.filter(function(c) { return String(c.objetivo).toUpperCase().indexOf(filtro) !== -1; }) : historialCambios;
  if (!lista.length) {
    await ctx.reply("📋 No hay cambios registrados" + (filtro ? " para *" + filtro + "*" : "") + ".");
    return;
  }
  const ultimos = lista.slice(-15).map(function(c, idx) {
    return (idx + 1) + ". [" + c.fecha + "] *" + c.objetivo + "* — " + c.accion + "\n   Por: " + c.actor + "\n   Detalle: " + c.detalle;
  }).join("\n\n");
  await ctx.reply("🕵️ *Auditoría de Cambios (Propietario)*\n\n" + ultimos);
});

bot.command("cancelarorden", async (ctx) => {
  const nivel = obtenerNivelChat(ctx.chat.id);
  if (nivel < 2) {
    await ctx.reply("⛔ Solo *Supervisor* o *Propietario* pueden cancelar órdenes.");
    return;
  }
  const idPedido = ((ctx.message.text || "").split(/\s+/)[1] || "").trim().toUpperCase();
  if (!idPedido) {
    await ctx.reply("Uso: /cancelarorden <ID_PEDIDO>");
    return;
  }
  const hallado = buscarOrdenYVY(idPedido);
  if (!hallado || !hallado.pedido) {
    await ctx.reply(limpiarNanTexto("⚠️ No encontré una orden activa o registrada con el código *" + idPedido + "*. Verifica el código de la orden antes de cancelar."), { parse_mode: "Markdown" });
    return;
  }
  const codReal = String(hallado.pedido.idPedido || idPedido).toUpperCase();
  if (esOrdenAceptadaYVY(hallado.sesion, hallado.pedido)) {
    await ctx.reply(limpiarNanTexto("⚠️ La orden *" + codReal + "* ya fue aceptada. ¿Confirmas que deseas cancelarla o prefieres que siga activa?"),
      {
        
        parse_mode: "Markdown", reply_markup: {
          inline_keyboard: [[
            { text: "✅ Sí, cancelar orden", callback_data: "yvy_ord_confirm_cancel:" + codReal },
            { text: "🟢 No, seguir activa", callback_data: "yvy_ord_seguir:" + codReal }
          ]]
        }
      }
    );
    return;
  }
  if (typeof limpiarTimers === "function") limpiarTimers(hallado.sesion);
  hallado.sesion.pedidoActual = null;
  hallado.sesion.pedidoConfirmado = false;
  hallado.sesion.estado = "conversando";
  if (typeof obtenerMetaOrden === "function") {
    const m = obtenerMetaOrden(codReal);
    if (m) m.estado = "cancelada";
  }
  if (typeof registrarCambio === "function") {
    registrarCambio(ctx, codReal, "CANCELAR_ORDEN", "Orden marcada como cancelada");
  }
  await ctx.reply(limpiarNanTexto("🚫 Orden *" + codReal + "* cancelada. Cambio registrado en auditoría."), { parse_mode: "Markdown" });
});

bot.command("domiciliario", async (ctx) => {
  if (obtenerNivelChat(ctx.chat.id) < 3) {
    await ctx.reply("⛔ Solo el *Propietario* puede asignar, cancelar o cambiar domiciliarios.");
    return;
  }
  const partes = (ctx.message.text || "").trim().split(/\s+/);
  const idPedido = (partes[1] || "").toUpperCase();
  const nuevoDom = partes.slice(2).join(" ").trim();
  if (!idPedido || !nuevoDom) {
    await ctx.reply("Uso: /domiciliario <ID_PEDIDO> <Nombre_Domiciliario o CANCELADO>");
    return;
  }
  const m = obtenerMetaOrden(idPedido);
  const anterior = m.domiciliario;
  m.domiciliario = nuevoDom;
  if (nuevoDom.toUpperCase() === "CANCELADO") m.ubicacion = "Domiciliario cancelado / reasignando";
  else m.ubicacion = "En ruta con domiciliario";
  registrarCambio(ctx, idPedido, "CAMBIO_DOMICILIARIO", "De \"" + anterior + "\" a \"" + nuevoDom + "\"");
  await ctx.reply("🛵 Domiciliario actualizado para *" + idPedido + "*: *" + nuevoDom + "* (antes: " + anterior + ").");
});

bot.command("ubicacion", async (ctx) => {
  if (obtenerNivelChat(ctx.chat.id) < 3) {
    await ctx.reply("⛔ Solo el *Propietario* puede modificar la ubicación o estado de producción.");
    return;
  }
  const partes = (ctx.message.text || "").trim().split(/\s+/);
  const idPedido = (partes[1] || "").toUpperCase();
  const nuevaUb = partes.slice(2).join(" ").trim();
  if (!idPedido || !nuevaUb) {
    await ctx.reply("Uso: /ubicacion <ID_PEDIDO> <En tienda / En preparación / En ruta>");
    return;
  }
  const m = obtenerMetaOrden(idPedido);
  const anterior = m.ubicacion;
  m.ubicacion = nuevaUb;
  registrarCambio(ctx, idPedido, "CAMBIO_UBICACION_PRODUCCION", "De \"" + anterior + "\" a \"" + nuevaUb + "\"");
  await ctx.reply("📍 Ubicación/producción actualizada para *" + idPedido + "*: *" + nuevaUb + "*.");
});

bot.command("editardireccion", async (ctx) => {
  if (obtenerNivelChat(ctx.chat.id) < 3) {
    await ctx.reply("⛔ Solo el *Propietario* puede editar direcciones de entrega.");
    return;
  }
  const partes = (ctx.message.text || "").trim().split(/\s+/);
  const idPedido = (partes[1] || "").toUpperCase();
  const nuevaDir = partes.slice(2).join(" ").trim();
  if (!idPedido || !nuevaDir) {
    await ctx.reply("Uso: /editardireccion <ID_PEDIDO> <Nueva dirección>");
    return;
  }
  const m = obtenerMetaOrden(idPedido);
  const anterior = m.direccion;
  m.direccion = nuevaDir;
  registrarCambio(ctx, idPedido, "EDITAR_DIRECCION", "De \"" + anterior + "\" a \"" + nuevaDir + "\"");
  await ctx.reply("🏠 Dirección actualizada para *" + idPedido + "*: *" + nuevaDir + "*.");
});

bot.command("editarprecio", async (ctx) => {
  if (obtenerNivelChat(ctx.chat.id) < 3) {
    await ctx.reply("⛔ Solo el *Propietario* puede editar precios de productos.");
    return;
  }
  const partes = (ctx.message.text || "").trim().split(/\s+/);
  const prod = (partes[1] || "").toLowerCase();
  const precio = Number(partes[2]);
  if (!prod || !precio || is(precio)) {
    await ctx.reply("Uso: /editarprecio <producto> <nuevo_precio>");
    return;
  }
  const anterior = catalogoPrecios.get(prod) ?? "no definido";
  catalogoPrecios.set(prod, precio);
  registrarCambio(ctx, "PRODUCTO:" + prod.toUpperCase(), "EDITAR_PRECIO", "De " + anterior + " a " + precio);
  await ctx.reply("💲 Precio actualizado para *" + prod + "*: $" + precio + " (antes: " + anterior + ").");
});

bot.command("editarproducto", async (ctx) => {
  if (obtenerNivelChat(ctx.chat.id) < 3) {
    await ctx.reply("⛔ Solo el *Propietario* puede editar productos.");
    return;
  }
  const partes = (ctx.message.text || "").trim().split(/\s+/);
  const prodKey = (partes[1] || "").toLowerCase();
  const nuevoNombre = partes.slice(2).join(" ").trim();
  if (!prodKey || !nuevoNombre) {
    await ctx.reply("Uso: /editarproducto <clave_producto> <Nuevo nombre o detalle>");
    return;
  }
  const precioActual = catalogoPrecios.get(prodKey) ?? 0;
  catalogoPrecios.delete(prodKey);
  catalogoPrecios.set(nuevoNombre.toLowerCase(), precioActual);
  registrarCambio(ctx, "PRODUCTO:" + prodKey.toUpperCase(), "EDITAR_PRODUCTO", "Renombrado/actualizado a \"" + nuevoNombre + "\"");
  await ctx.reply("🍔 Producto actualizado: *" + prodKey + "* → *" + nuevoNombre + "*.");
});

bot.command("resena", async (ctx) => {
  if (obtenerNivelChat(ctx.chat.id) < 3) {
    await ctx.reply("⛔ Solo el *Propietario* puede consultar las reseñas por código de orden.");
    return;
  }
  const idPedido = ((ctx.message.text || "").split(/\s+/)[1] || "").trim().toUpperCase();
  if (!idPedido) {
    await ctx.reply("Uso: /resena <ID_PEDIDO>");
    return;
  }
  const m = obtenerMetaOrden(idPedido);
  await ctx.reply("⭐ *Reseña de orden " + idPedido + "*\n" + (m.resena || "Aún no hay reseña registrada para este código de orden."));
});


function buscarOrdenYVY(rawCodigo) {
  const limpio = String(rawCodigo || "").trim().toUpperCase();
  if (!limpio || limpio.length < 3) return null;
  const digitos = limpio.replace(/[^0-9]/g, "");
  if (typeof sesiones !== "undefined" && sesiones && typeof sesiones.entries === "function") {
    for (const [chatKey, ses] of sesiones.entries()) {
      const ped = ses && ses.pedidoActual;
      if (!ped || !ped.idPedido) continue;
      const idPed = String(ped.idPedido).toUpperCase();
      const idDig = idPed.replace(/[^0-9]/g, "");
      if (
        idPed === limpio ||
        (limpio.startsWith("YVY") && idPed.includes(limpio)) ||
        (digitos.length >= 4 && (idDig === digitos || idDig.endsWith(digitos)))
      ) {
        return { chatKey, sesion: ses, pedido: ped };
      }
    }
  }
  return null;
}

function esOrdenAceptadaYVY(ses, ped) {
  const st = String((ses && ses.estado) || (ped && ped.estado) || "").toLowerCase();
  return Boolean(
    (ses && ses.pedidoConfirmado) ||
    (ped && (ped.confirmado || ped.aceptado)) ||
    ["confirmado", "aceptado", "en_preparacion", "en_camino"].includes(st)
  );
}

const FRASES_BENDICION_YVY = [
  "¡Qué alegría atenderte! Muchas gracias a ti por escribir; que Dios te bendiga hoy y siempre. Si te provoca armar otra orden más adelante o simplemente quedarnos charlando un rato, por aquí ando.",
  "¡De corazón, gracias a ti! Que Dios te bendiga hoy y siempre. Cuando quieras hacer otro pedido o si te apetece seguir conversando de cualquier cosa, aquí estoy.",
  "¡Qué gusto haberte ayudado! Muchas gracias por la confianza; que Dios te bendiga hoy y siempre. Si se te antoja pedir algo más o quieres seguir charlando, aquí seguimos."
];

function listarOrdenesAdmin() {
  const lista = [];
  for (const [, ses] of sesiones.entries()) {
    if (ses.pedidoActual) {
      const ped = ses.pedidoActual;
      const transcurrido = Date.now() - (ped.creadoEn || Date.now());
      const restanteMs = Math.max(0, TIEMPO_PREPARACION_MS - transcurrido);
      lista.push({
        idPedido: ped.idPedido,
        cliente: ses.nombre,
        estado: ses.estado,
        restante: ses.estado === "en_preparacion" ? formatearMinutos(restanteMs) : "-",
        calificacion: ped.calificacion || "-",
        resumen: (ped.resumen || "").split("\n")[0].slice(0, 70)
      });
    }
  }
  return lista;
}

bot.command("curiosidad", async (ctx) => {
  const idx = Math.floor(Math.random() * CURIOSIDADES_COMIDA.length);
  await ctx.reply("💡 *Dato curioso:* " + CURIOSIDADES_COMIDA[idx] + PIE_COMANDOS_CLIENTE);
});

bot.command("historia", async (ctx) => {
  await ctx.reply(HISTORIA_YAVOY + PIE_COMANDOS_CLIENTE);
});



function __puedeUsarBotonOrdenYvy(ctx) {
  try {
    const cid = ctx && ctx.chat && ctx.chat.id ? String(ctx.chat.id) : "";
    const uid = ctx && ctx.from && ctx.from.id ? String(ctx.from.id) : "";
    if (typeof esAdminChat === "function" && (esAdminChat(cid) || esAdminChat(uid))) return true;
    if (typeof leerRolReal === "function") {
      const r = String(leerRolReal(ctx) || "").toLowerCase();
      if (["propietario", "supervisor", "admin", "administrador"].includes(r)) return true;
    }
    if (typeof sesiones !== "undefined" && sesiones && typeof sesiones.get === "function") {
      for (const k of [cid, uid, Number(cid), Number(uid)]) {
        if (k === "" || k === 0 || Number.is(k)) continue;
        const s = sesiones.get(k);
        const rol = s && (s.rol || s.role) ? String(s.rol || s.role).toLowerCase() : "";
        if (["propietario", "supervisor", "admin", "administrador"].includes(rol) || (s && s.modoPropietario === true)) {
          return true;
        }
      }
    }
  } catch (_) {}
  return false;
}

bot.action(/^yvy_ord_cancel:(.+)$/, async (ctx) => {
  if (!__puedeUsarBotonOrdenYvy(ctx)) {
    await ctx.answerCbQuery("Solo disponible para supervisor o propietario.", { show_alert: true });
    return;
  }
  const cod = String(ctx.match[1] || "").trim();
  const hallado = buscarOrdenYVY(cod);
  if (!hallado || !hallado.pedido) {
    await ctx.answerCbQuery("Orden no encontrada.", { show_alert: true });
    return;
  }
  if (esOrdenAceptadaYVY(hallado.sesion, hallado.pedido)) {
    await ctx.answerCbQuery("Confirma si deseas cancelar");
    await ctx.reply(
      "⚠️ Esta orden (*" + hallado.pedido.idPedido + "*) ya fue aceptada. ¿Estás seguro de que deseas cancelarla o prefieres que siga activa?",
      {
        
        parse_mode: "Markdown", reply_markup: {
          inline_keyboard: [[
            { text: "✅ Sí, cancelar orden", callback_data: "yvy_ord_confirm_cancel:" + hallado.pedido.idPedido },
            { text: "🟢 No, seguir activa", callback_data: "yvy_ord_seguir:" + hallado.pedido.idPedido }
          ]]
        }
      }
    );
    return;
  }
  if (typeof limpiarTimers === "function") limpiarTimers(hallado.sesion);
  hallado.sesion.pedidoActual = null;
  hallado.sesion.pedidoConfirmado = false;
  hallado.sesion.estado = "conversando";
  await ctx.answerCbQuery("Orden cancelada");
  await ctx.editMessageText("🗑 Orden *" + hallado.pedido.idPedido + "* cancelada.", { parse_mode: "Markdown" });
});

bot.action(/^yvy_ord_confirm_cancel:(.+)$/, async (ctx) => {
  if (!__puedeUsarBotonOrdenYvy(ctx)) {
    await ctx.answerCbQuery("Solo disponible para supervisor o propietario.", { show_alert: true });
    return;
  }
  const cod = String(ctx.match[1] || "").trim();
  const hallado = buscarOrdenYVY(cod);
  if (hallado && hallado.sesion) {
    if (typeof limpiarTimers === "function") limpiarTimers(hallado.sesion);
    hallado.sesion.pedidoActual = null;
    hallado.sesion.pedidoConfirmado = false;
    hallado.sesion.estado = "conversando";
  }
  await ctx.answerCbQuery("Orden cancelada");
  await ctx.editMessageText("✅ Orden *" + cod + "* cancelada tras confirmación.", { parse_mode: "Markdown" });
});

bot.action(/^yvy_ord_seguir:(.+)$/, async (ctx) => {
  if (!__puedeUsarBotonOrdenYvy(ctx)) {
    await ctx.answerCbQuery("Solo disponible para supervisor o propietario.", { show_alert: true });
    return;
  }
  const cod = String(ctx.match[1] || "").trim();
  const hallado = buscarOrdenYVY(cod);
  if (hallado && hallado.sesion && hallado.pedido) {
    hallado.pedido.estado = hallado.pedido.estado || "activa";
  }
  await ctx.answerCbQuery("La orden sigue activa");
  await ctx.reply(limpiarNanTexto("🟢 Orden *" + cod + "* sigue activa sin cambios."), { parse_mode: "Markdown" });
});


const __borradoresOrdenYvy = new Map();

bot.use(async (ctx, next) => {
  try {
    if (ctx && ctx.message && typeof ctx.message.text === "string" && !ctx.message.text.startsWith("/")) {
      const txt = ctx.message.text.trim();
      const ids = typeof idsDeCtx === "function"
        ? idsDeCtx(ctx)
        : [String((ctx.chat && ctx.chat.id) || ""), String((ctx.from && ctx.from.id) || "")].filter(Boolean);
      if (typeof sesiones !== "undefined" && sesiones && typeof sesiones.get === "function") {
        for (const k of ids) {
          const s = sesiones.get(k) || sesiones.get(Number(k));
          if (s && s.estado === "editando_orden" && s.editandoOrdenId) {
            const keyBorrador = String(s.editandoOrdenId);
            __borradoresOrdenYvy.set(keyBorrador, txt);
            await ctx.reply(limpiarNanTexto("📝 Borrador listo para *" + keyBorrador + "*:\n\"" + txt + "\"\n\nPulsa *Guardar* en el panel para aplicarlo."), { parse_mode: "Markdown" });
            return;
          }
        }
      }
    }
  } catch (_) {}
  return next();
});

bot.action(/^yvy_ord_editar:(.+)$/, async (ctx) => {
  if (!__puedeUsarBotonOrdenYvy(ctx)) {
    await ctx.answerCbQuery("Solo disponible para supervisor o propietario.", { show_alert: true });
    return;
  }
  const cod = String(ctx.match[1] || "").trim();
  const hallado = buscarOrdenYVY(cod);
  if (hallado && hallado.sesion) {
    hallado.sesion.editandoOrdenId = cod;
    hallado.sesion.estado = "editando_orden";
  }
  await ctx.answerCbQuery("Modo edición listo");
  await ctx.reply(limpiarNanTexto("✏️ *Editando orden " + cod + "*\nEscribe el nuevo resumen o usa campos:\n• `resumen: ...`\n• `direccion: ...`\n• `pago: ...`\n• `estado: ...`\n\nCuando termines, pulsa *Guardar* en el panel."), { parse_mode: "Markdown" });
});

bot.action(/^yvy_ord_guardar:(.+)$/, async (ctx) => {
  if (!__puedeUsarBotonOrdenYvy(ctx)) {
    await ctx.answerCbQuery("Solo disponible para supervisor o propietario.", { show_alert: true });
    return;
  }
  const cod = String(ctx.match[1] || "").trim();
  const hallado = buscarOrdenYVY(cod);
  if (hallado && hallado.sesion && hallado.pedido) {
    hallado.sesion.editandoOrdenId = null;
    if (hallado.sesion.estado === "editando_orden") {
      hallado.sesion.estado = hallado.sesion.pedidoConfirmado ? "en_preparacion" : "esperando_confirmacion";
    }
    hallado.pedido.guardadoEn = Date.now();
  }
  await ctx.answerCbQuery("Cambios guardados");
  const _resActual = hallado && hallado.pedido && hallado.pedido.resumen ? String(hallado.pedido.resumen) : "Sin cambios";
        const _msgGuardado = "💾 *Cambios guardados para la orden " + cod + "*\n\n*Resumen actual:*\n" + _resActual;
        await ctx.reply(limpiarNanTexto(_msgGuardado), { parse_mode: "Markdown" });
});


bot.command("reporteordenes", async (ctx) => {
  try {
    if (typeof obtenerAdminsIds === "function" && !obtenerAdminsIds().length) {
      await ctx.reply("ADMIN_CHAT_ID aun no esta configurado en el servidor.");
      return;
    }
    const lista = typeof listarOrdenesAdmin === "function" ? listarOrdenesAdmin() : [];
    if (!lista.length) {
      await ctx.reply("Reporte de ordenes: no hay pedidos registrados en sesion todavia.");
      return;
    }

    const buscarDomiciliario = (o) => {
      if (!o || typeof o !== "object") return "Sin asignar";
      const directos = [
        o.domiciliario,
        o.repartidor,
        o.domiciliarioNombre,
        o.repartidorNombre,
        o.driver,
        o.asignadoA,
        o.domiciliarioId,
        o.repartidorId
      ].filter((v) => v !== undefined && v !== null && String(v).trim() !== "");
      if (directos.length) return String(directos[0]).trim();
      if (o.pedido && typeof o.pedido === "object") {
        const sub = [o.pedido.domiciliario, o.pedido.repartidor, o.pedido.driver].filter(
          (v) => v !== undefined && v !== null && String(v).trim() !== ""
        );
        if (sub.length) return String(sub[0]).trim();
      }
      return "Sin asignar";
    };

    const buscarRegistroCliente = (o) => {
      const partes = [];
      const nombre = (o && (o.cliente || o.nombreCliente || o.clienteNombre)) || "Sin nombre";
      partes.push("Cliente: " + String(nombre).trim());
      const extras = [
        o && (o.telefono || o.celular || o.clienteTelefono) ? "Tel: " + (o.telefono || o.celular || o.clienteTelefono) : "",
        o && (o.chatId || o.clienteId || o.userId || o.cid) ? "ID/Chat: " + (o.chatId || o.clienteId || o.userId || o.cid) : "",
        o && (o.fechaRegistro || o.creadoEn || o.registradoEn || o.horaRegistro || o.fecha)
          ? "Registro: " + (o.fechaRegistro || o.creadoEn || o.registradoEn || o.horaRegistro || o.fecha)
          : ""
      ].filter(Boolean);
      if (extras.length) partes.push(extras.join(" | "));
      return partes.join("\n");
    };

    const bloques = lista.map((o, idx) => {
      const num = idx + 1;
      const cod = String((o && (o.idPedido || o.codigo || o.id)) || "SIN-CODIGO");
      const estado = String((o && o.estado) || "pendiente");
      const restante = (o && o.restante !== undefined && o.restante !== null) ? String(o.restante) : "-";
      const dom = buscarDomiciliario(o);
      const reg = buscarRegistroCliente(o);
      const dir = (o && (o.direccion || (o.pedido && o.pedido.direccion))) || "";
      const pago = (o && (o.pago || o.metodoPago || (o.pedido && o.pedido.pago))) || "";
      const detalle =
        (o && (o.resumen || (o.pedido && o.pedido.resumen) || o.detalle)) || "Sin detalle registrado";

      const lineas = [
        "#" + num + " | Orden: " + cod,
        reg,
        "Domiciliario: " + dom,
        "Estado: " + estado + " | Restante: " + restante
      ];
      if (dir) lineas.push("Direccion: " + String(dir).trim());
      if (pago) lineas.push("Pago: " + String(pago).trim());
      lineas.push("Detalle del pedido:\n" + String(detalle).trim());
      return lineas.join("\n");
    });

    const encabezado = "REPORTE COMPLETO DE ORDENES (Total: " + lista.length + ")\n========================================\n\n";
    const textoCompleto = encabezado + bloques.join("\n\n----------------------------------------\n\n");
    const limpio = typeof limpiarNanTexto === "function" ? limpiarNanTexto(textoCompleto) : textoCompleto;

    const maxLen = 3800;
    for (let i = 0; i < limpio.length; i += maxLen) {
      await ctx.reply(limpio.slice(i, i + maxLen));
    }
  } catch (err) {
    await ctx.reply("Error al generar reporte de ordenes: " + (err && err.message ? err.message : String(err)));
  }
});

bot.command("ordenes", async (ctx) => {
  if (!obtenerAdminsIds().length) {
    await ctx.reply(String("⚠️ *ADMIN_CHAT_ID* aún no está configurado en el servidor.").replace(/[*_`]/g, ""));
    return;
  }
  const _cidOrd = ctx && ctx.chat && ctx.chat.id ? String(ctx.chat.id) : "";
    const _sesOrd = (typeof sesiones !== "undefined" && sesiones && typeof sesiones.get === "function")
      ? (sesiones.get(_cidOrd) || sesiones.get(Number(_cidOrd)))
      : null;
    const _rolFnOrd = (typeof obtenerRolChat === "function") ? String(obtenerRolChat(_cidOrd) || "").toLowerCase() : "";
    const _esPropOrd = Boolean(
      (_sesOrd && (_sesOrd.rol === "propietario" || _sesOrd.modoPropietario === true)) ||
      _rolFnOrd === "propietario" ||
      _rolFnOrd === "admin" ||
      _rolFnOrd === "supervisor"
    );
    if (false) {
      await ctx.reply("Este comando de administración está restringido.");
      return;
    }
  const ordenes = listarOrdenesAdmin();
  /* BOTONES_ORDENES_STAFF_YVY */
  if (!ordenes.length) {
    await ctx.reply("📋 *Panel de órdenes:* No hay pedidos registrados en sesión todavía.");
    return;
  }
  for (const ord of ordenes) {
    const cod = String(ord.idPedido || "SIN-CODIGO");
    const textoOrd =
      "📦 *Orden:* `" + cod + "`\n" +
      "👤 *Cliente:* " + (ord.cliente || "Cliente") + "\n" +
      "📌 *Estado:* " + (ord.estado || "pendiente") + "\n" +
      "⏱ *Restante:* " + (ord.restante || "-") + "\n" +
      "📝 *Resumen:* " + (ord.resumen || "-");
    await ctx.reply((textoOrd || "").replace(/[*_`]/g, ""), { parse_mode: "Markdown", reply_markup: {
        inline_keyboard: [
          [
            { text: "❌ Cancelar", callback_data: "yvy_ord_cancel:" + cod },
            { text: "▶️ Seguir", callback_data: "yvy_ord_seguir:" + cod }
          ],
          [
            { text: "✏️ Editar", callback_data: "yvy_ord_editar:" + cod },
            { text: "💾 Guardar", callback_data: "yvy_ord_guardar:" + cod }
          ]
        ]
      }
    });
  }
  return;
  const lineas = ordenes.map((o, i) =>
    (i + 1) + ". *" + o.idPedido + "* — Cliente: *" + o.cliente + "*\n" +
    "   Estado: *" + o.estado.replace(/_/g, " ") + "*" +
    (o.restante !== "-" ? " | Restante aprox: *" + o.restante + "*" : "") +
    (o.calificacion !== "-" ? " | ⭐ " + o.calificacion + "/5" : "") + "\n" +
    "   Detalle: _" + (o.resumen || "Sin detalle").replace(/\n+/g, " / ").slice(0, 140) + "_" +
    (o.opinion ? "\n   Opinión: _" + o.opinion.slice(0, 100) + "_" : "")
  );
  await ctx.reply("📋 *Órdenes en el sistema (" + ordenes.length + "):*\n\n" + lineas.join("\n\n"));
});

bot.use(async (ctx, next) => {
  const raw = ctx && ctx.message && typeof ctx.message.text === "string" ? ctx.message.text.trim() : "";
  if (!raw.startsWith("/")) return next();
  const parts = raw.split(/\s+/);
  const cmd = parts[0].toLowerCase().split("@")[0];
  const adminCmds = new Set(["/rango", "/quitarrol", "/suspender", "/aprobarrol", "/cuentas"]);

  function resolverCuentaIdYVY(rawId) {
    const val = String(rawId || "").trim();
    if (!val) return null;
    if (typeof rolPorChat !== "undefined" && rolPorChat && rolPorChat.has(val)) return val;
    if (typeof perfilesAcceso !== "undefined" && perfilesAcceso && perfilesAcceso.has(val)) return val;
    if (typeof perfilesAcceso !== "undefined" && perfilesAcceso && typeof perfilesAcceso.entries === "function") {
      for (const [k, p] of perfilesAcceso.entries()) {
        if (!p || typeof p !== "object") continue;
        if (String(p.cedula || "").trim() === val) return String(k);
        if (String(p.nombre || "").trim().toLowerCase() === val.toLowerCase()) return String(k);
      }
    }
    return val;
  }

  function guardarSeguroYVY() {
    try {
      if (typeof guardarEstadoEnDisco === "function") guardarEstadoEnDisco();
    } catch (_) {}
  }

  if (cmd === "/cuentas") {
    const ids = new Set();
    if (typeof rolPorChat !== "undefined" && rolPorChat && typeof rolPorChat.keys === "function") {
      for (const k of rolPorChat.keys()) ids.add(String(k));
    }
    if (typeof perfilesAcceso !== "undefined" && perfilesAcceso && typeof perfilesAcceso.keys === "function") {
      for (const k of perfilesAcceso.keys()) ids.add(String(k));
    }
    if (ids.size === 0) {
      return ctx.reply("No hay cuentas registradas en rolPorChat ni perfilesAcceso.");
    }
    const lineas = ["Cuentas registradas (ID = chatId):"];
    for (const id of ids) {
      const p = (typeof perfilesAcceso !== "undefined" && perfilesAcceso && perfilesAcceso.get) ? (perfilesAcceso.get(id) || {}) : {};
      const r = (typeof rolPorChat !== "undefined" && rolPorChat && rolPorChat.get) ? rolPorChat.get(id) : (p.rol || "sin_rol");
      const nombre = p.nombre || "Sin nombre";
      const cedula = p.cedula || "-";
      lineas.push("- ID: " + id + " | " + nombre + " | CC: " + cedula + " | Rol: " + r);
    }
    return ctx.reply(lineas.join("\n"));
  }
  if (!adminCmds.has(cmd)) return next();

  if (typeof __esAdminSupremoYVY === "function" && !__esAdminSupremoYVY(ctx)) {
    return ctx.reply("⛔ Sin permisos para ejecutar comandos administrativos.");
  }

  if (cmd === "/rango" && String((typeof parts !== "undefined" && parts[1]) || "").toLowerCase() === "lista") {
  const ids = new Set();
  if (typeof rolPorChat !== "undefined" && rolPorChat && typeof rolPorChat.keys === "function") {
    for (const k of rolPorChat.keys()) ids.add(String(k));
  }
  if (typeof perfilesAcceso !== "undefined" && perfilesAcceso && typeof perfilesAcceso.keys === "function") {
    for (const k of perfilesAcceso.keys()) ids.add(String(k));
  }
  if (!ids.size) {
    return ctx.reply("No hay cuentas registradas en rolPorChat ni perfilesAcceso.");
  }
  const filas = [];
  for (const id of ids) {
    const p = (typeof perfilesAcceso !== "undefined" && perfilesAcceso && typeof perfilesAcceso.get === "function")
      ? (perfilesAcceso.get(id) || {})
      : {};
    const rChat = (typeof rolPorChat !== "undefined" && rolPorChat && typeof rolPorChat.get === "function")
      ? rolPorChat.get(id)
      : "";
    const rolActual = (typeof rChat === "object" && rChat && rChat.rol)
      ? rChat.rol
      : (typeof rChat === "string" && rChat)
        ? rChat
        : (p.rol || "sin rol");
    const nombre = p.nombre ? " (" + p.nombre + ")" : "";
    filas.push("• ID: " + id + " -> " + rolActual + nombre);
  }
  return ctx.reply("📋 *IDs y roles registrados:*\n" + filas.join("\n"));
}

if (cmd === "/rango") {
    const targetId = resolverCuentaIdYVY(parts[1]);
    const nuevoRol = parts[2];
    if (!targetId || !nuevoRol) {
      return ctx.reply("Uso: /rango <id> <propietario|administrador|supervisor|domiciliario|cliente>");
    }
    const res = typeof cambiarRangoYVY === "function" ? cambiarRangoYVY(targetId, nuevoRol) : { ok: false, motivo: "Función cambiarRangoYVY no disponible" };
    if (res && res.ok) guardarSeguroYVY(); return ctx.reply(res.ok ? `✅ Rango actualizado para ${res.id}: ${res.rol}` : `❌ ${res.motivo}`);
  }

  if (cmd === "/quitarrol") {
    const targetId = resolverCuentaIdYVY(parts[1]);
    if (!targetId) return ctx.reply("Uso: /quitarrol <id>");
    const res = typeof eliminarRolYVY === "function" ? eliminarRolYVY(targetId) : { ok: false, motivo: "Función eliminarRolYVY no disponible" };
    if (res && res.ok) guardarSeguroYVY(); return ctx.reply(res.ok ? `✅ Rol eliminado para ${res.id}` : `❌ ${res.motivo}`);
  }

  if (cmd === "/suspender") {
    const targetId = resolverCuentaIdYVY(parts[1]);
    const arg3 = parts[2];
    if (!targetId) return ctx.reply("Uso: /suspender <id> [minutos|manual]");
    const res = typeof suspenderRolYVY === "function" ? suspenderRolYVY(targetId, arg3) : { ok: false, motivo: "Función suspenderRolYVY no disponible" };
    if (!res.ok) return ctx.reply(`❌ ${res.motivo}`);
    const minutos = Number(res.minutos || 0);
    const esManual = Boolean(res.manual || !minutos);
    const detalle = !esManual ? `${minutos} min (liberación automática al cumplir tiempo)` : "hasta reaprobación manual";
    guardarSeguroYVY(); return ctx.reply(`⏸️ Rol suspendido para ${res.id} (${detalle}). Rol previo: ${res.rolPrevio}`);
  }

  if (cmd === "/aprobarrol") {
    const targetId = resolverCuentaIdYVY(parts[1]);
    const rolOpcional = parts[2] || null;
    if (!targetId) return ctx.reply("Uso: /aprobarrol <id> [rol_opcional]");
    const res = typeof reaprobarRolYVY === "function" ? reaprobarRolYVY(targetId, rolOpcional) : { ok: false, motivo: "Función reaprobarRolYVY no disponible" };
    if (res && res.ok) guardarSeguroYVY(); return ctx.reply(res.ok ? `✅ Rol reaprobado y activo para ${res.id}: ${res.rol}` : `❌ ${res.motivo}`);
  }

  return next();
});

bot.on("text", async (ctx) => {
  if (await manejarEntradaAdminMenu(ctx)) return;
  const texto = (ctx.message.text || "").trim();
  if (!texto) return;
  const chatId = ctx.chat.id;
  const nombre =
    (ctx.from && (ctx.from.first_name || ctx.from.username)) || "amigo/a";
  const sesion = obtenerSesion(chatId, nombre);
  
  /* AVANCE_TIEMPO_VIVO_YVY */
  if (
    typeof sesion !== "undefined" &&
    sesion &&
    sesion.pedidoActual &&
    /pors*ciento|porcentaje|cuantos+falta|cu[aá]ntos+queda|tiempos+restante|comos+va|c[oó]mos+va|avance/i.test(texto)
  ) {
    const ped = sesion.pedidoActual;
    const totalMs = typeof TIEMPO_PREPARACION_MS !== "undefined" ? TIEMPO_PREPARACION_MS : 300000;
    const inicioMs = ped.iniciadoEn || ped.creadoEn || Date.now();
    const transcurrido = Math.max(0, Date.now() - inicioMs);
    const restanteMs = Math.max(0, totalMs - transcurrido);
    let pct = Math.min(100, Math.max(20, Math.round((transcurrido / totalMs) * 100)));
    if (sesion.estado === "en_camino" || sesion.estado === "finalizado" || sesion.estado === "completada" || restanteMs === 0) {
      pct = 100;
    } else if (pct < 60 && transcurrido >= totalMs * 0.4) {
      pct = 60;
    }
    const tiempoTxt = typeof formatearMinutos === "function"
      ? formatearMinutos(restanteMs)
      : Math.ceil(restanteMs / 60000) + " min";
    const nom = sesion.nombre || "parce";
    const cod = ped.idPedido ? " (*" + ped.idPedido + "*)" : "";
    const msgAvance = pct >= 100
      ? "¡Ya vamos al *100%*, " + nom + "! Tu pedido" + cod + " ya salió de preparación y va en camino. ¡Cualquier cosa aquí estoy!"
      : "¡Claro que sí, " + nom + "! Tu pedido" + cod + " va en el *" + pct + "%* de avance y le quedan aprox. *" + tiempoTxt + "*. ¡Ya casi sale!";
    await ctx.reply(limpiarNanTexto(msgAvance), { parse_mode: "Markdown" });
    return;
  }
  /* AGRADECIMIENTO_BENDICION_YVY */
  if (typeof sesion !== "undefined" && sesion && esAgradecimientoYVY(texto)) {
    if (sesion.estado === "en_camino" || sesion.estado === "finalizado" || sesion.estado === "completada" || sesion.ordenCompletada) {
      sesion.estado = "conversando";
      sesion.pedidoConfirmado = false;
    }
    const frase = FRASES_BENDICION_YVY[Math.floor(Math.random() * FRASES_BENDICION_YVY.length)];
    await ctx.reply(frase);
    return;
  }
  /* ATAJO_CONFIRMACION_TOP */
  if (sesion && (sesion.estado === "esperando_confirmacion" || sesion.pedidoActual) && esConfirmacionClienteYVY(texto)) {
      sesion.estado = "en_preparacion";
      sesion.pedidoConfirmado = true;
      if (sesion.pedidoActual) sesion.pedidoActual.estado = "en_preparacion";
      if (typeof iniciarCicloPreparacion === "function") {
      await iniciarCicloPreparacion(ctx, sesion);
      return;
    }
  }
  const ahora = Date.now();
  if (sesion.pedidoActual) sesion.pedidoActual.ultimaActividadUsuario = ahora;

  if (sesion.estado === "en_preparacion") {
    if (ahora - sesion.ultimoAvisoRedaccion > 15000) {
      sesion.ultimoAvisoRedaccion = ahora;
      await ctx.reply(
        "Te leo tranquilo, *" +
          sesion.nombre +
          "*. Tu tiempo de redacción no le resta minutos a la preparación de tu pedido " +
          (sesion.pedidoActual ? "*" + sesion.pedidoActual.idPedido + "*" : "") +
          " 🙂"
      );
    }
    try {
      const respExtra = await consultarGemini(
        sesion,
        "El cliente tiene su pedido en preparación y escribió: \"" +
          texto +
          "\". Respóndele amablemente sin alterar el tiempo de preparación."
      );
      await ctx.reply(respExtra);
    } catch (_) {
      await ctx.reply("Anotado, *" + sesion.nombre + "*. Seguimos atentos con tu pedido.");
    }
    return;
  }

  if (sesion.estado === "esperando_calificacion") {
    const matchNota = texto.match(/\b([1-5])\b/);
    const nota = matchNota ? Number(matchNota[1]) : null;
    if (sesion.pedidoActual) {
      sesion.pedidoActual.calificacion = nota;
      sesion.pedidoActual.opinion = texto;
      notificarApkPedidos("calificacion_recibida", sesion.pedidoActual);
      notificarAdmins("⭐ *Calificación recibida* en *" + sesion.pedidoActual.idPedido + "* (" + sesion.nombre + "): " + (nota ? "*" + nota + "/5*" : "sin puntaje") + "\n_" + texto + "_");
    }
    sesion.estado = "finalizado";
    await ctx.reply(
      (nota
        ? "¡Gracias por calificarnos con *" + nota + "/5*! ⭐\n"
        : "¡Muchas gracias por tomarte el tiempo de escribirnos! 💬\n") +
        "Guardamos tu comentario para seguir mejorando cada día. ¡Cuando quieras volver a pedir o charlar, aquí nos tienes!"
    );
    return;
  }


function esAgradecimientoYVY(rawTx) {
  const limpio = String(rawTx || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!limpio) return false;
  return /^(gracias|muchas gracias|mil gracias|gracias por todo|muy amable|bendiciones|adios|chao|hasta luego|nos vemos)(\s+(a ti|por la ayuda|por atenderme|amig[oa]|yavy|ya voy|profe|bro|hermano|compa|bendiciones))?$/.test(limpio);
}

function esConfirmacionClienteYVY(rawTx) {
  const limpio = String(rawTx || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!limpio) return false;
  if (new RegExp("^(no|nel|nunca|jamas)\\b").test(limpio)) return false;
  if (new RegExp("\\b(cancelar|cambiar|quitar|agregar|editar|modificar|pero)\\b").test(limpio)) return false;
  const rx1 = new RegExp("^(si|si claro|si confirmo|confirmo|confirmado|confirmar|dale|de una|listo|listo confirmo|hecho|ok|okey|perfecto|va|bueno|hagamosle|procede|adelante|yes|cerrar|aceptar|acepto|correcto)$");
  const rx2 = new RegExp("^(si quiero|confirma el pedido|confirma la orden|listo el pedido|mandalo|envialo)$");
  return rx1.test(limpio) || rx2.test(limpio);
}
globalThis.esConfirmacionClienteYVY = esConfirmacionClienteYVY;
if (sesion.estado === "esperando_confirmacion") {
    const normalizado = texto.toLowerCase();
    if (esConfirmacionClienteYVY(texto)) {
        sesion.estado = "en_preparacion";
        sesion.pedidoConfirmado = true;
        if (sesion.pedidoActual) sesion.pedidoActual.estado = "en_preparacion";
        await iniciarCicloPreparacion(ctx, sesion);
      return;
    }
    if (/^(cancelar|cancelo|no|mejor no|anular)/i.test(normalizado)) {
      sesion.estado = "conversando";
      sesion.pedidoActual = null;
      await ctx.reply("¡Sin problema, *" + sesion.nombre + "*! Cancelamos ese borrador. Dime cómo te gustaría armarlo.");
      return;
    }
    try {
      const ajuste = await consultarGemini(
        sesion,
        "El cliente revisa su pedido antes de confirmarlo y dijo: \"" + texto + "\". Aplica el ajuste y vuelve a pedir confirmación."
      );
      if (sesion.pedidoActual) sesion.pedidoActual.resumen = ajuste;
      await ctx.reply(ajuste + (sesion.estado === "en_preparacion" || sesion.estado === "en_camino" ? "" : + ((typeof sesion !== "undefined" && sesion && (sesion.estado === "en_preparacion" || sesion.estado === "en_camino" || sesion.estado === "finalizado" || sesion.estado === "completada" || sesion.estado === "conversando" || sesion.pedidoConfirmado)) ? "" : "\n\n¿Te provoca sumarle algo más de una vez antes de mandarlo, así sale todo juntito y sin demoras? Si ya está a tu gusto, dime *CONFIRMAR*.")));
    } catch (err) {
      console.error("Error ajustando pedido:", err);
      await ctx.reply("Tuve un detalle al actualizar el resumen. Dime si confirmas (*CONFIRMAR*) o qué cambio quieres.");
    }
    return;
  }

  try {
    const promptConContexto =
      "Mensaje del cliente (" + sesion.nombre + "): \"" + texto + "\"\n" +
      "Responde de forma humana y cercana. Si el cliente está cerrando un pedido concreto, incluye al final [LISTO_PARA_CONFIRMAR] seguido de un resumen limpio; si aún elige o pregunta, NO incluyas [LISTO_PARA_CONFIRMAR].";
    const respuestaRaw = await consultarGemini(sesion, promptConContexto);
    const marcador = "[LISTO_PARA_CONFIRMAR]";
    const idx = respuestaRaw.indexOf(marcador);
    if (idx !== -1) {
      sesion.estado = "esperando_confirmacion";
      const intro = respuestaRaw.slice(0, idx).trim();
      const resumen = respuestaRaw.slice(idx + marcador.length).trim();
      if (intro) await ctx.reply(intro);
      await ctx.reply(construirResumenPrevio(sesion, resumen || "Pedido solicitado por " + sesion.nombre));
    } else {
      await ctx.reply(respuestaRaw);
    }
  } catch (err) {
    console.error("Error consultando Gemini:", err);
    await ctx.reply("Uy, *" + sesion.nombre + "*, tuve un tropiezo momentáneo (" + (err && err.message ? err.message : "error de conexión") + "). ¿Me lo repites?");
  }
});

bot.catch((err) => {
  console.error("Error interno de Telegraf:", err);
});

/* === SESION_BOTON_CONFIRMACION_INICIO === */
const __pendConfLogout=globalThis.__pendConfLogout||(globalThis.__pendConfLogout=new Map());const __rolesStaffBtn=new Set(["propietario","administrador","supervisor"]);function leerRolReal(ctx){const cid=String((ctx&&ctx.chat&&ctx.chat.id)||"");const uid=String((ctx&&ctx.from&&ctx.from.id)||"");const claves=[cid,uid].filter(Boolean);for(const k of claves){if(typeof rolPorChat!=="undefined"&&rolPorChat&&typeof rolPorChat.get==="function"){const v=rolPorChat.get(k);if(typeof v==="string"&&__rolesStaffBtn.has(v.toLowerCase()))return v.toLowerCase();if(v&&typeof v==="object"&&v.rol&&__rolesStaffBtn.has(String(v.rol).toLowerCase()))return String(v.rol).toLowerCase();}if(typeof perfilesAcceso!=="undefined"&&perfilesAcceso&&typeof perfilesAcceso.get==="function"){const p=perfilesAcceso.get(k);if(p&&p.rol&&__rolesStaffBtn.has(String(p.rol).toLowerCase()))return String(p.rol).toLowerCase();}}return "sin_rol";}function borrarSesionReal(ctx){const cid=String((ctx&&ctx.chat&&ctx.chat.id)||"");const uid=String((ctx&&ctx.from&&ctx.from.id)||"");const claves=[cid,uid].filter(Boolean);for(const k of claves){const p=__pendConfLogout.get(k);if(p&&p.timer)clearTimeout(p.timer);__pendConfLogout.delete(k);}for(const mapName of ["rolPorChat","perfilesAcceso","sesiones","sesionesActivas","usuariosActivos","rolesActivos"]){const m=globalThis[mapName];if(m&&typeof m.delete==="function"){for(const k of claves)m.delete(k);}if(mapName==="rolPorChat"&&m&&typeof m.set==="function"){for(const k of claves)m.set(k,"sin_rol");}}if(ctx&&ctx.state){ctx.state.rolYVY="sin_rol";ctx.state.directivaRolYVY="MODO CLIENTE";}}function kbBtnCerrar(){return {parse_mode: "Markdown", reply_markup:{inline_keyboard:[[{text:"🔒 Cerrar sesión",callback_data:"btn_pedir_logout"}]]}};}function kbBtnConfirmar(){return {parse_mode: "Markdown", reply_markup:{inline_keyboard:[[{text:"✅ Sí, cerrar sesión",callback_data:"btn_conf_logout"},{text:"❌ No, mantener",callback_data:"btn_canc_logout"}]]}};}async function lanzarReconfirmacion(ctx){const cid=String((ctx&&ctx.chat&&ctx.chat.id)||"");const uid=String((ctx&&ctx.from&&ctx.from.id)||"");const key=cid||uid;if(!key)return;const prev=__pendConfLogout.get(key);if(prev&&prev.timer)clearTimeout(prev.timer);const timer=setTimeout(async()=>{const act=__pendConfLogout.get(key);if(!act)return;__pendConfLogout.delete(key);try{if(typeof bot!=="undefined"&&bot.telegram&&cid){await bot.telegram.sendMessage(cid,"⏳ La sesión no se cerró porque no terminaron de confirmarle. La sesión sigue abierta.",kbBtnCerrar());}}catch(_){}},120000);__pendConfLogout.set(key,{timer,cid,uid});await ctx.reply("⚠️ ¿Seguro que deseas cerrar sesión? Confirma de nuevo si deseas cerrarla (tienes 2 minutos).",kbBtnConfirmar());}if(typeof bot!=="undefined"){bot.action("btn_pedir_logout",async(ctx)=>{await ctx.answerCbQuery().catch(()=>{});if(!__rolesStaffBtn.has(leerRolReal(ctx))){await ctx.reply("No tienes una sesión de rol activa.");return;}await lanzarReconfirmacion(ctx);});bot.action("btn_conf_logout",async(ctx)=>{await ctx.answerCbQuery().catch(()=>{});borrarSesionReal(ctx);await ctx.reply("🔓 Sesión cerrada correctamente. Ya estás en modo cliente sin rol.");});bot.action("btn_canc_logout",async(ctx)=>{await ctx.answerCbQuery().catch(()=>{});const cid=String((ctx&&ctx.chat&&ctx.chat.id)||"");const uid=String((ctx&&ctx.from&&ctx.from.id)||"");const p=__pendConfLogout.get(cid)||__pendConfLogout.get(uid);if(p&&p.timer)clearTimeout(p.timer);__pendConfLogout.delete(cid);__pendConfLogout.delete(uid);await ctx.reply("✅ Sesión mantenida abierta.",kbBtnCerrar());});bot.use(async(ctx,next)=>{const cid=String((ctx&&ctx.chat&&ctx.chat.id)||"");const uid=String((ctx&&ctx.from&&ctx.from.id)||"");const key=cid||uid;const tx=(ctx&&ctx.message&&typeof ctx.message.text==="string")?ctx.message.text.trim():"";if(tx&&/^\/start\b/i.test(tx)&&__rolesStaffBtn.has(leerRolReal(ctx))){borrarSesionReal(ctx);}const esStaff= __rolesStaffBtn.has(leerRolReal(ctx));if(esStaff&&ctx&&typeof ctx.reply==="function"){const orig=ctx.reply.bind(ctx);ctx.reply=async(text,extra)=>{const ex=(extra&&typeof extra==="object")?{...extra}:{};if(!ex.reply_markup&&typeof text==="string"&&!/¿Seguro que deseas cerrar sesión\?/i.test(text)){ex.reply_markup=kbBtnCerrar().reply_markup;}return orig(text,ex);};}const pend=__pendConfLogout.get(key);if(pend&&tx){if(/^(si|sí|confirmar|confirmo|cerrar|dale|ok|yes)$/i.test(tx)){if(pend.timer)clearTimeout(pend.timer);__pendConfLogout.delete(key);borrarSesionReal(ctx);await ctx.reply("🔓 Sesión cerrada correctamente. Ya estás en modo cliente sin rol.");return;}if(/^(no|cancelar|mantener|nop)$/i.test(tx)){if(pend.timer)clearTimeout(pend.timer);__pendConfLogout.delete(key);await ctx.reply("✅ Sesión mantenida abierta.",kbBtnCerrar());return;}}if(esStaff&&tx&&(/^\/logout\b/i.test(tx)||/^(cerrar|cierra)\s+sesi[oó]n/i.test(tx))){await lanzarReconfirmacion(ctx);return;}return next();});}
/* === SESION_BOTON_CONFIRMACION_FIN === */
/* === FIX_CONFIRMACION_PREP_YVY === */
bot.use(async (ctx, next) => {
  try {
    const tx = ctx && ctx.message && typeof ctx.message.text === "string" ? ctx.message.text.trim() : "";
    const low = tx.toLowerCase();
    const esConf = /^(confirmo|confirmar|listo|si|sí|dale|ok|va|hecho)$/i.test(low);
    const ids = typeof idsDeCtx === "function" ? idsDeCtx(ctx) : [String((ctx.chat && ctx.chat.id) || (ctx.from && ctx.from.id) || "")];
    const tienePendLogout = typeof __pendLogoutClean !== "undefined" && ids.some((k) => __pendLogoutClean.has(k));

    if (esConf && !tienePendLogout && typeof sesiones !== "undefined" && sesiones && typeof sesiones.get === "function") {
      for (const k of ids) {
        const s = sesiones.get(k) || sesiones.get(Number(k));
        if (s && (s.estado === "esperando_confirmacion" || s.pedidoActual || s.ultimoCodigoYVY)) {
          const nomCliente = (s.nombre && s.nombre !== "Nada")
            ? s.nombre
            : ((ctx.from && (ctx.from.first_name || ctx.from.username)) || "Cliente");
          if (!s.nombre || s.nombre === "Nada") s.nombre = nomCliente;

          if (!s.pedidoActual) {
            s.pedidoActual = {
              idPedido: s.ultimoCodigoYVY || ("YVY-" + Math.floor(100000 + Math.random() * 900000)),
              creadoEn: Date.now(),
              resumen: s.ultimoResumenYVY || ("Pedido de " + nomCliente)
            };
          }
          if (!s.pedidoActual.idPedido) {
            s.pedidoActual.idPedido = s.ultimoCodigoYVY || ("YVY-" + Math.floor(100000 + Math.random() * 900000));
          }
          if (!s.pedidoActual.resumen) {
            s.pedidoActual.resumen = s.ultimoResumenYVY || ("Pedido de " + nomCliente);
          }

          s.estado = "en_preparacion";
          s.pedidoConfirmado = true;
          if (typeof iniciarCicloPreparacion === "function") {
            await iniciarCicloPreparacion(ctx, s);
            return;
          }
        }
      }
    }
  } catch (_) {}
  return next();
});


/* === FORCE_PREP_ON_CONFIRM_REPLY_YVY === */
bot.use(async (ctx, next) => {
  const tx = ctx && ctx.message && typeof ctx.message.text === "string" ? ctx.message.text.trim() : "";
  const esConf = /^(confirmo|confirmar|listo|si|sí|dale|ok|va|hecho)$/i.test(tx);
  const ids = typeof idsDeCtx === "function"
    ? idsDeCtx(ctx)
    : [String((ctx.chat && ctx.chat.id) || ""), String((ctx.from && ctx.from.id) || "")].filter(Boolean);

  const origReply = ctx && typeof ctx.reply === "function" ? ctx.reply.bind(ctx) : null;
  if (origReply && ctx) {
    ctx.reply = async (text, extra) => {
      let cleanText = typeof text === "string" ? text.split("").join("").trim() : text;
      const res = await origReply(cleanText, extra);
      try {
        const txtOut = typeof cleanText === "string" ? cleanText : "";
        const pareceConfirmado = /pedido confirmado|qued[oó] registrado oficialmente|ya quedó todo clar[ií]simo|listo el pollo|en camino a ser preparado|entró a preparaci[oó]n/i.test(txtOut);
        if ((esConf || pareceConfirmado) && typeof sesiones !== "undefined" && sesiones && typeof sesiones.get === "function") {
          for (const k of ids) {
            const s = sesiones.get(k) || sesiones.get(Number(k));
            if (s) {
              const nom = (s.nombre && s.nombre !== "Nada")
                ? s.nombre
                : ((ctx.from && (ctx.from.first_name || ctx.from.username)) || "Cliente");
              if (!s.nombre || s.nombre === "Nada") s.nombre = nom;
              if (!s.pedidoActual) {
                s.pedidoActual = {
                  idPedido: s.ultimoCodigoYVY || ("YVY-" + Math.floor(100000 + Math.random() * 900000)),
                  creadoEn: Date.now(),
                  resumen: s.ultimoResumenYVY || txtOut.slice(0, 180) || ("Pedido de " + nom)
                };
              } else {
                if (!s.pedidoActual.idPedido) {
                  s.pedidoActual.idPedido = s.ultimoCodigoYVY || ("YVY-" + Math.floor(100000 + Math.random() * 900000));
                }
                if (!s.pedidoActual.resumen) {
                  s.pedidoActual.resumen = s.ultimoResumenYVY || txtOut.slice(0, 180) || ("Pedido de " + nom);
                }
              }
              s.estado = "en_preparacion";
              s.pedidoConfirmado = true;
            }
          }
        }
      } catch (_) {}
      return res;
    };
  }
  return next();
});

/* === FIX_LOGOUT_LIMPIO_INICIO === */
const __pendLogoutClean = globalThis.__pendLogoutClean || (globalThis.__pendLogoutClean = new Map());
const __rolesStaffClean = new Set(["propietario", "administrador", "supervisor"]);

function idsDeCtx(ctx) {
  const c = ctx && ctx.chat && ctx.chat.id != null ? String(ctx.chat.id) : "";
  const u = ctx && ctx.from && ctx.from.id != null ? String(ctx.from.id) : "";
  return [...new Set([c, u].filter(Boolean))];
}

function rolActualClean(ctx) {
  const ids = idsDeCtx(ctx);
  for (const k of ids) {
    for (const obj of Object.values(globalThis)) {
      if (obj && typeof obj.get === "function") {
        const val = obj.get(k);
        if (typeof val === "string" && __rolesStaffClean.has(val.toLowerCase())) return val.toLowerCase();
        if (val && typeof val === "object" && val.rol && __rolesStaffClean.has(String(val.rol).toLowerCase())) {
          return String(val.rol).toLowerCase();
        }
      }
    }
  }
  return "sin_rol";
}

function resetearSesionClean(ctx) {
  const ids = idsDeCtx(ctx);
  /* LIMPIEZA_MODULO_CLIENTE */
  for (const k of ids) {
    try { if (typeof rolPorChat !== "undefined" && rolPorChat && typeof rolPorChat.delete === "function") rolPorChat.delete(k); } catch (_) {}
    try { if (typeof estadoLoginChat !== "undefined" && estadoLoginChat && typeof estadoLoginChat.delete === "function") estadoLoginChat.delete(k); } catch (_) {}
  }
  for (const k of ids) {
    const p = __pendLogoutClean.get(k);
    if (p && p.timer) clearTimeout(p.timer);
    __pendLogoutClean.delete(k);
  }
  for (const obj of Object.values(globalThis)) {
    if (obj && typeof obj.delete === "function") {
      for (const k of ids) {
        try { obj.delete(k); } catch (_) {}
      }
      if (obj === globalThis.rolPorChat && typeof obj.set === "function") {
        for (const k of ids) {
          try { obj.set(k, "sin_rol"); } catch (_) {}
        }
      }
    }
  }
  if (ctx && ctx.state) {
    ctx.state.rolYVY = "sin_rol";
    ctx.state.directivaRolYVY = "MODO CLIENTE";
  }
}

const mkCerrarBtn = () => ({ parse_mode: "Markdown", reply_markup: { inline_keyboard: [[{ text: "Cerrar sesion", callback_data: "clean_req_logout" }, { text: "🔄 Refrescar", callback_data: "yvy_refrescar" }]] } });
const mkConfBtn = () => ({ parse_mode: "Markdown", reply_markup: { inline_keyboard: [[{ text: "Si, cerrar", callback_data: "clean_yes_logout" }, { text: "No, mantener", callback_data: "clean_no_logout" }]] } });

async function pedirReconfirmacionClean(ctx) {
  const ids = idsDeCtx(ctx);
  const cid = ids[0] || "";
  const key = ids.join(":") || "chat";
  const prev = __pendLogoutClean.get(key);
  if (prev && prev.timer) clearTimeout(prev.timer);
  const timer = setTimeout(async () => {
    const cur = __pendLogoutClean.get(key);
    if (!cur) return;
    __pendLogoutClean.delete(key);
    try {
      if (typeof bot !== "undefined" && bot.telegram && cid) {
        await bot.telegram.sendMessage(cid, "La sesion no se cerro porque no terminaron de confirmarle. La sesion sigue abierta.", mkCerrarBtn());
      }
    } catch (_) {}
  }, 120000);
  __pendLogoutClean.set(key, { timer, cid });
  await ctx.reply("Seguro que deseas cerrar sesion? Responde SI o toca el boton para confirmar (tienes 2 minutos).", mkConfBtn());
}

if (typeof bot !== "undefined") {
  bot.action("clean_req_logout", async (ctx) => {
    await ctx.answerCbQuery().catch(() => {});
    if (!__rolesStaffClean.has(rolActualClean(ctx))) {
      await ctx.reply("No hay una sesion de rol activa.");
      return;
    }
    await pedirReconfirmacionClean(ctx);
  });

  bot.action("clean_yes_logout", async (ctx) => {
    await ctx.answerCbQuery().catch(() => {});
    resetearSesionClean(ctx);
    await ctx.reply("Sesion cerrada correctamente. Ya estas en modo cliente sin rol.");
  });

  bot.action("clean_no_logout", async (ctx) => {
    await ctx.answerCbQuery().catch(() => {});
    const ids = idsDeCtx(ctx);
    for (const k of ids) {
      const p = __pendLogoutClean.get(k);
      if (p && p.timer) clearTimeout(p.timer);
      __pendLogoutClean.delete(k);
    }
    await ctx.reply("Sesion mantenida abierta.", mkCerrarBtn());
  });

  bot.use(async (ctx, next) => {
  if (typeof evaluarSuspensionYVY === "function") {
    const _cidSusp = ctx && ctx.chat && ctx.chat.id ? String(ctx.chat.id) : "";
    const _uidSusp = ctx && ctx.from && ctx.from.id ? String(ctx.from.id) : "";
    const _ev = (_cidSusp && evaluarSuspensionYVY(_cidSusp).suspendido ? evaluarSuspensionYVY(_cidSusp) : null)
      || (_uidSusp && evaluarSuspensionYVY(_uidSusp).suspendido ? evaluarSuspensionYVY(_uidSusp) : null);
    if (_ev && _ev.suspendido) {
      const _txt = _ev.requiereAprobacion
        ? (_ev.restanteSeg ? `⛔ Tu rol está suspendido (quedan ${_ev.restanteSeg}s) y requiere nueva aprobación.` : "⛔ Tu rol está suspendido hasta nueva aprobación.")
        : `⏳ Tu rol está suspendido por tiempo. Tiempo restante: ${_ev.restanteSeg ?? 0}s.`;
      if (ctx.callbackQuery && typeof ctx.answerCbQuery === "function") {
        await ctx.answerCbQuery("Rol suspendido", { show_alert: true }).catch(() => {});
      }
      if (typeof ctx.reply === "function") {
        await ctx.reply(_txt).catch(() => {});
      }
      return;
    }
  }
    const ids = idsDeCtx(ctx);
    const tx = ctx && ctx.message && typeof ctx.message.text === "string" ? ctx.message.text.trim() : "";
    if (tx && /^\/start\b/i.test(tx) && __rolesStaffClean.has(rolActualClean(ctx))) {
      resetearSesionClean(ctx);
    }
    const esStaff = __rolesStaffClean.has(rolActualClean(ctx));
    if (esStaff && ctx && typeof ctx.reply === "function") {
      const orig = ctx.reply.bind(ctx);
      ctx.reply = async (text, extra) => {
        let out = text;
        if (typeof out === "string" && /comandos\s+operativos|comandos\s+disponibles/i.test(out) && !/\/logout/i.test(out)) {
          out = out + "\n- /logout - Cerrar sesion";
        }
        const ex = extra && typeof extra === "object" ? { ...extra } : {};
        if (!ex.reply_markup && typeof out === "string" && !/Seguro que deseas cerrar sesion\?/i.test(out)) {
          ex.reply_markup = mkCerrarBtn().reply_markup;
        }
        return orig(out, ex);
      };
    }
    for (const k of ids) {
      const pend = __pendLogoutClean.get(k);
      if (pend && tx) {
        if (esConfirmacionClienteYVY(tx)) {
          for (const idK of ids) {
            const p2 = __pendLogoutClean.get(idK);
            if (p2 && p2.timer) clearTimeout(p2.timer);
            __pendLogoutClean.delete(idK);
          }
          resetearSesionClean(ctx);
          await ctx.reply("Sesion cerrada correctamente. Ya estas en modo cliente sin rol.");
          return;
        }
        if (/^(no|cancelar|mantener|nop)$/i.test(tx)) {
          for (const idK of ids) {
            const p2 = __pendLogoutClean.get(idK);
            if (p2 && p2.timer) clearTimeout(p2.timer);
            __pendLogoutClean.delete(idK);
          }
          await ctx.reply("Sesion mantenida abierta.", mkCerrarBtn());
          return;
        }
      }
    }
    if (esStaff && tx && (/^\/(logout|cerrar_turno)\b/i.test(tx) || /^(cerrar|cierra)\s+sesi[oó]n/i.test(tx))) {
      await pedirReconfirmacionClean(ctx);
      return;
    }
    return next();
  });
}
/* === FIX_LOGOUT_LIMPIO_FIN === */


/* === FIX_FINAL_BLINDAJE_INICIO === */
const __pendConfFinal = globalThis.__pendConfFinal || (globalThis.__pendConfFinal = new Map());
const __rolesStaffFinal = new Set(["propietario", "administrador", "supervisor"]);

function idsFinal(ctx) {
  const c = ctx && ctx.chat && ctx.chat.id != null ? String(ctx.chat.id) : "";
  const u = ctx && ctx.from && ctx.from.id != null ? String(ctx.from.id) : "";
  return [...new Set([c, u].filter(Boolean))];
}

function rolFinal(ctx) {
  const ids = idsFinal(ctx);
  for (const k of ids) {
    for (const g of Object.values(globalThis)) {
      if (g && typeof g.get === "function") {
        const v = g.get(k);
        if (typeof v === "string" && __rolesStaffFinal.has(v.toLowerCase())) return v.toLowerCase();
        if (v && typeof v === "object" && v.rol && __rolesStaffFinal.has(String(v.rol).toLowerCase())) {
          return String(v.rol).toLowerCase();
        }
      }
    }
  }
  return "sin_rol";
}

function cerrarSesionFinal(ctx) {
  const ids = idsFinal(ctx);
  for (const k of ids) {
    const p = __pendConfFinal.get(k);
    if (p && p.timer) clearTimeout(p.timer);
    __pendConfFinal.delete(k);
  }
  for (const g of Object.values(globalThis)) {
    if (g && typeof g.delete === "function") {
      for (const k of ids) {
        try { g.delete(k); } catch (_) {}
      }
      if (g === globalThis.rolPorChat && typeof g.set === "function") {
        for (const k of ids) {
          try { g.set(k, "sin_rol"); } catch (_) {}
        }
      }
    }
  }
  if (ctx && ctx.state) {
    ctx.state.rolYVY = "sin_rol";
    ctx.state.directivaRolYVY = "MODO CLIENTE";
  }
}

const kbCerrarFinal = () => ({
  parse_mode: "Markdown", reply_markup: { inline_keyboard: [[{ text: "Cerrar sesion", callback_data: "fin_req_logout" }, { text: "🔄 Refrescar", callback_data: "yvy_refrescar" }]] }
});

const kbConfFinal = () => ({
  parse_mode: "Markdown", reply_markup: {
    inline_keyboard: [[
      { text: "Si, cerrar sesion", callback_data: "fin_si_logout" },
      { text: "No, mantener", callback_data: "fin_no_logout" }
    ]]
  }
});

async function pedirConfFinal(ctx) {
  const ids = idsFinal(ctx);
  const cid = ids[0] || "";
  const key = ids.join(":") || "default";
  const prev = __pendConfFinal.get(key);
  if (prev && prev.timer) clearTimeout(prev.timer);

  const timer = setTimeout(async () => {
    const cur = __pendConfFinal.get(key);
    if (!cur) return;
    __pendConfFinal.delete(key);
    try {
      if (typeof bot !== "undefined" && bot.telegram && cid) {
        await bot.telegram.sendMessage(
          cid,
          "La sesion no se cerro porque no terminaron de confirmarle. La sesion sigue abierta.",
          kbCerrarFinal()
        );
      }
    } catch (_) {}
  }, 120000);

  __pendConfFinal.set(key, { timer, cid });
  await ctx.reply(
    "Seguro que deseas cerrar sesion? Responde SI o toca el boton para confirmar (tienes 2 minutos).",
    kbConfFinal()
  );
}

function limpiarTextoStaffFinal(txt, rol) {
  if (typeof txt !== "string" || !txt.trim()) return txt;
  const esComida = /(antojo|hamburguesa|salchipapa|perro\s*caliente|alitas|bebidas|pedidos\s+del\s+d[ií]a|echar.*mano|🍔|🍟|🌭)/i.test(txt);
  if (esComida) {
    return "";
  }
  if (/comandos\s+disponibles|comandos\s+operativos/i.test(txt) && !/\/logout/i.test(txt)) {
    return txt + "\n- /logout - Cerrar sesion";
  }
  return txt;
}

if (typeof bot !== "undefined") {
  bot.action("fin_req_logout", async (ctx) => {
    await ctx.answerCbQuery().catch(() => {});
    if (!__rolesStaffFinal.has(rolFinal(ctx))) {
      await ctx.reply("No hay una sesion de rol activa.");
      return;
    }
    await pedirConfFinal(ctx);
  });

  bot.action("fin_si_logout", async (ctx) => {
    await ctx.answerCbQuery().catch(() => {});
    cerrarSesionFinal(ctx);
    await ctx.reply("Sesion cerrada correctamente. Ya estas en modo cliente sin rol.");
  });

  bot.action("fin_no_logout", async (ctx) => {
    await ctx.answerCbQuery().catch(() => {});
    const ids = idsFinal(ctx);
    for (const k of ids) {
      const p = __pendConfFinal.get(k);
      if (p && p.timer) clearTimeout(p.timer);
      __pendConfFinal.delete(k);
    }
    await ctx.reply("Sesion mantenida abierta.", kbCerrarFinal());
  });

  bot.use(async (ctx, next) => {
    const ids = idsFinal(ctx);
    const tx = ctx && ctx.message && typeof ctx.message.text === "string" ? ctx.message.text.trim() : "";
    const rolActual = rolFinal(ctx);
    const esStaff = __rolesStaffFinal.has(rolActual);

    if (tx && /^\/start\b/i.test(tx) && esStaff) {
      cerrarSesionFinal(ctx);
    }

    const rolPost = rolFinal(ctx);
    const esStaffPost = __rolesStaffFinal.has(rolPost);

    if (esStaffPost && ctx && typeof ctx.reply === "function") {
      const orig = ctx.reply.bind(ctx);
      ctx.reply = async (text, extra) => {
        const out = limpiarTextoStaffFinal(text, rolPost);
        const ex = extra && typeof extra === "object" ? { ...extra } : {};
        if (!ex.reply_markup && typeof out === "string" && !/Seguro que deseas cerrar sesion\?/i.test(out)) {
          ex.reply_markup = kbCerrarFinal().reply_markup;
        }
        return orig(out, ex);
      };
    }

    for (const k of ids) {
      const pend = __pendConfFinal.get(k);
      if (pend && tx) {
        if (/^(si|sí|confirmar|confirmo|cerrar|dale|ok|yes)$/i.test(tx)) {
          for (const idK of ids) {
            const p2 = __pendConfFinal.get(idK);
            if (p2 && p2.timer) clearTimeout(p2.timer);
            __pendConfFinal.delete(idK);
          }
          cerrarSesionFinal(ctx);
          await ctx.reply("Sesion cerrada correctamente. Ya estas en modo cliente sin rol.");
          return;
        }
        if (/^(no|cancelar|mantener|nop)$/i.test(tx)) {
          for (const idK of ids) {
            const p2 = __pendConfFinal.get(idK);
            if (p2 && p2.timer) clearTimeout(p2.timer);
            __pendConfFinal.delete(idK);
          }
          await ctx.reply("Sesion mantenida abierta.", kbCerrarFinal());
          return;
        }
      }
    }

    if (esStaffPost && tx && (/^\/(logout|cerrar_turno)\b/i.test(tx) || /^(cerrar|cierra)\s+sesi[oó]n/i.test(tx))) {
      await pedirConfFinal(ctx);
      return;
    }

    return next();
  });
}
/* === FIX_FINAL_BLINDAJE_FIN === */

















registrarGestorMenu(bot);

bot.command("pin", async (ctx) => {
  const cid = ctx && ctx.chat && ctx.chat.id ? String(ctx.chat.id) : "default";
  const pin = pinPorChatYVY.get(cid) || globalThis.ultimoPin4YVY || process.env.PIN_PROPIETARIO || "No registrado aún";
  return ctx.reply(`🔐 *PIN de sesión (4 dígitos):* ` + pin, { parse_mode: "Markdown" }).catch(() => ctx.reply(`🔐 PIN de sesión (4 dígitos): ${pin}`));
});

const __estadosRolYVY = globalThis.__estadosRolYVY || (globalThis.__estadosRolYVY = new Map());

function __normalizarIdYVY(targetId) {
  return String(targetId ?? "").trim();
}

function cambiarRangoYVY(targetId, nuevoRol) {
  const id = __normalizarIdYVY(targetId);
  const rolLimpio = String(nuevoRol || "").trim().toLowerCase();
  if (!id || !rolLimpio) return { ok: false, motivo: "ID o rol inválido" };

  const prevPerfil = typeof perfilesAcceso !== "undefined" && perfilesAcceso?.get ? (perfilesAcceso.get(id) || {}) : {};
  const actualizado = {
    ...prevPerfil,
    rol: rolLimpio,
    activo: true,
    requiereAprobacion: false,
    suspendidoHasta: null
  };

  if (typeof perfilesAcceso !== "undefined" && perfilesAcceso?.set) {
    perfilesAcceso.set(id, actualizado);
  }
  if (typeof rolPorChat !== "undefined" && rolPorChat?.set) {
    rolPorChat.set(id, rolLimpio);
  }
  __estadosRolYVY.set(id, { estado: "activo", rol: rolLimpio, suspendidoHasta: null, requiereAprobacion: false });
  return { ok: true, id, rol: rolLimpio };
}

function eliminarRolYVY(targetId) {
  const id = __normalizarIdYVY(targetId);
  if (!id) return { ok: false, motivo: "ID inválido" };

  if (typeof rolPorChat !== "undefined" && rolPorChat?.delete) {
    rolPorChat.delete(id);
  }
  if (typeof perfilesAcceso !== "undefined" && perfilesAcceso?.delete) {
    perfilesAcceso.delete(id);
  }
  __estadosRolYVY.delete(id);
  return { ok: true, id, eliminado: true };
}

function suspenderRolYVY(targetId, { minutos = 0, requiereAprobacion = true } = {}) {
  const id = __normalizarIdYVY(targetId);
  if (!id) return { ok: false, motivo: "ID inválido" };

  const rolActual =
    (typeof rolPorChat !== "undefined" && rolPorChat?.get && rolPorChat.get(id)) ||
    (typeof perfilesAcceso !== "undefined" && perfilesAcceso?.get && perfilesAcceso.get(id)?.rol) ||
    "supervisor";

  const ms = Number(minutos) > 0 ? Number(minutos) * 60 * 1000 : 0;
  const suspendidoHasta = ms > 0 ? Date.now() + ms : null;

  const prevPerfil = typeof perfilesAcceso !== "undefined" && perfilesAcceso?.get ? (perfilesAcceso.get(id) || {}) : {};
  if (typeof perfilesAcceso !== "undefined" && perfilesAcceso?.set) {
    perfilesAcceso.set(id, {
      ...prevPerfil,
      rol: rolActual,
      rolPrevio: rolActual,
      activo: false,
      suspendidoHasta,
      requiereAprobacion: Boolean(requiereAprobacion)
    });
  }
  if (typeof rolPorChat !== "undefined" && rolPorChat?.delete) {
    rolPorChat.delete(id);
  }

  const estadoObj = {
    estado: "suspendido",
    rolPrevio: rolActual,
    suspendidoHasta,
    requiereAprobacion: Boolean(requiereAprobacion)
  };
  __estadosRolYVY.set(id, estadoObj);
  return { ok: true, id, ...estadoObj };
}

function reaprobarRolYVY(targetId, rolOpcional = null) {
  const id = __normalizarIdYVY(targetId);
  if (!id) return { ok: false, motivo: "ID inválido" };

  const prevPerfil = typeof perfilesAcceso !== "undefined" && perfilesAcceso?.get ? (perfilesAcceso.get(id) || {}) : {};
  const est = __estadosRolYVY.get(id) || {};
  const rolFinal = String(rolOpcional || prevPerfil.rol || est.rolPrevio || "supervisor").trim().toLowerCase();

  if (typeof perfilesAcceso !== "undefined" && perfilesAcceso?.set) {
    perfilesAcceso.set(id, {
      ...prevPerfil,
      rol: rolFinal,
      activo: true,
      suspendidoHasta: null,
      requiereAprobacion: false
    });
  }
  if (typeof rolPorChat !== "undefined" && rolPorChat?.set) {
    rolPorChat.set(id, rolFinal);
  }
  __estadosRolYVY.set(id, { estado: "activo", rol: rolFinal, suspendidoHasta: null, requiereAprobacion: false });
  return { ok: true, id, rol: rolFinal, reaprobado: true };
}

function evaluarSuspensionYVY(targetId) {
  const id = __normalizarIdYVY(targetId);
  const est = __estadosRolYVY.get(id);
  if (!est || est.estado !== "suspendido") return { suspendido: false };

  const tiempoCumplido = est.suspendidoHasta ? Date.now() >= est.suspendidoHasta : false;

  if (tiempoCumplido && !est.requiereAprobacion) {
    reaprobarRolYVY(id, est.rolPrevio);
    return { suspendido: false, liberadoPorTiempo: true };
  }

  return {
    suspendido: true,
    tiempoCumplido,
    requiereAprobacion: est.requiereAprobacion,
    restanteSeg: est.suspendidoHasta ? Math.max(0, Math.ceil((est.suspendidoHasta - Date.now()) / 1000)) : null
  };
}

function __esAdminSupremoYVY(ctx) {
  const r1 = typeof resolverRolActualYVY === "function" ? String(resolverRolActualYVY(ctx) || "").toLowerCase() : "";
  const r2 = typeof rolActualClean === "function" ? String(rolActualClean(ctx) || "").toLowerCase() : "";
  const validos = new Set(["propietario", "owner", "admin", "administrador"]);
  return validos.has(r1) || validos.has(r2);
}

bot.command("rango", async (ctx) => {
  if (!__esAdminSupremoYVY(ctx)) return ctx.reply("⛔ Sin permisos para cambiar rangos.");
  const parts = String(ctx.message?.text || "").trim().split(/\s+/);
  const targetId = resolverCuentaIdYVY(parts[1]);
  const nuevoRol = parts[2];
  if (!targetId || !nuevoRol) return ctx.reply("Uso: /rango <id> <nuevo_rol> (ej: /rango 123456 administrador)");
  const res = cambiarRangoYVY(targetId, nuevoRol);
  return ctx.reply(res.ok ? `✅ Rango actualizado para ${res.id}: ${res.rol}` : `❌ ${res.motivo}`);
});

bot.command("quitarrol", async (ctx) => {
  if (!__esAdminSupremoYVY(ctx)) return ctx.reply("⛔ Sin permisos para quitar roles.");
  const parts = String(ctx.message?.text || "").trim().split(/\s+/);
  const targetId = resolverCuentaIdYVY(parts[1]);
  if (!targetId) return ctx.reply("Uso: /quitarrol <id>");
  const res = eliminarRolYVY(targetId);
  return ctx.reply(res.ok ? `🗑️ Rol eliminado para ${res.id}` : `❌ ${res.motivo}`);
});

bot.command("suspender", async (ctx) => {
  if (!__esAdminSupremoYVY(ctx)) return ctx.reply("⛔ Sin permisos para suspender roles.");
  const parts = String(ctx.message?.text || "").trim().split(/\s+/);
  const targetId = resolverCuentaIdYVY(parts[1]);
  const arg2 = (parts[2] || "").toLowerCase();
  const arg3 = (parts[3] || "").toLowerCase();
  if (!targetId || !arg2) {
    return ctx.reply("Uso:\n/suspender <id> <minutos> [manual]\n/suspender <id> manual");
  }
  const esManual = arg2 === "manual" || arg3 === "manual";
  const minutos = arg2 === "manual" ? 0 : Number(arg2);
  if (arg2 !== "manual" && (!Number.isFinite(minutos) || minutos < 0)) {
    return ctx.reply("❌ Indica minutos válidos o 'manual'.");
  }
  const res = suspenderRolYVY(targetId, { minutos, requiereAprobacion: esManual });
  if (!res.ok) return ctx.reply(`❌ ${res.motivo}`);
  const detalle = minutos > 0
    ? `${minutos} min${esManual ? " + reaprobación manual" : " (liberación automática al cumplir tiempo)"}`
    : "hasta reaprobación manual";
  return ctx.reply(`⏸️ Rol suspendido para ${res.id} (${detalle}). Rol previo: ${res.rolPrevio}`);
});

bot.command("aprobarrol", async (ctx) => {
  if (!__esAdminSupremoYVY(ctx)) return ctx.reply("⛔ Sin permisos para aprobar roles.");
  const parts = String(ctx.message?.text || "").trim().split(/\s+/);
  const targetId = resolverCuentaIdYVY(parts[1]);
  const rolOpcional = parts[2] || null;
  if (!targetId) return ctx.reply("Uso: /aprobarrol <id> [rol_opcional]");
  const res = reaprobarRolYVY(targetId, rolOpcional);
  return ctx.reply(res.ok ? `✅ Rol reaprobado y activo para ${res.id}: ${res.rol}` : `❌ ${res.motivo}`);
});


async function ejecutarRefrescoPanelYVY(ctx) {
  const nivel = typeof obtenerNivelChat === "function" ? obtenerNivelChat(ctx.chat && ctx.chat.id) : 0;
  const rol = typeof resolverRolActualYVY === "function" ? resolverRolActualYVY(ctx) : (nivel >= 3 ? "propietario" : (nivel >= 2 ? "supervisor" : "cliente"));
  const esStaff = nivel >= 2 || ["supervisor", "propietario"].includes(String(rol || "").toLowerCase());
  if (!esStaff) {
    await ctx.reply("Estado actualizado. Si deseas hacer un pedido o consultar como va el tuyo, escribeme por aqui.");
    return;
  }
  let ordenes = typeof listarOrdenesAdmin === "function" ? listarOrdenesAdmin() : [];
  if (!ordenes.length && typeof sesiones !== "undefined" && sesiones && typeof sesiones.entries === "function") {
    const extra = [];
    for (const [cid, ses] of sesiones.entries()) {
      const cod = (ses && ses.pedidoActual && ses.pedidoActual.idPedido) || (ses && ses.ultimoCodigoYVY) || "";
      if (cod || (ses && ses.pedidoActual)) {
        extra.push({
          idPedido: cod || "YVY-ACTIVA",
          cliente: (ses && ses.nombre) || String(cid),
          estado: (ses && ses.estado) || "en_preparacion",
          restante: "-"
        });
      }
    }
    if (extra.length) ordenes = extra;
  }
  if (!ordenes.length && typeof _ordenesSistemaYVY !== "undefined" && _ordenesSistemaYVY && _ordenesSistemaYVY.size > 0) {
    ordenes = Array.from(_ordenesSistemaYVY).map((cod) => ({
      idPedido: cod,
      cliente: "Sistema",
      estado: "registrada",
      restante: "-"
    }));
  }
  const resumenLineas = ordenes.length
    ? ordenes.map((o, i) => (i + 1) + ". " + (o.idPedido || "ORD") + " - " + (o.cliente || "Cliente") + " (" + (o.estado || "activa") + " | " + (o.restante || "-") + ")").join("\n")
    : "No hay ordenes activas en sesion en este momento.";

  await ctx.reply(
    "Panel refrescado (" + new Date().toLocaleTimeString() + ")\nRol: " + rol + "\n\n" + resumenLineas,
    {
      parse_mode: undefined,
      reply_markup: {
        inline_keyboard: [[
          { text: "Refrescar", callback_data: "yvy_refrescar" }
        ]]
      }
    }
  );
}

bot.command("refrescar", async (ctx) => {
  await ejecutarRefrescoPanelYVY(ctx);
});

bot.action("yvy_refrescar", async (ctx) => {
  await ctx.answerCbQuery("Actualizando...");
  await ejecutarRefrescoPanelYVY(ctx);
});

bot.command("mirol", async (ctx) => {
  const cid = ctx && ctx.chat && ctx.chat.id ? String(ctx.chat.id) : "default";
  const rol = typeof resolverRolActualYVY === "function" ? resolverRolActualYVY(ctx) : "propietario";
  const pin = pinPorChatYVY.get(cid) || globalThis.ultimoPin4YVY || "No registrado aún";
  let perfilTxt = "";
  if (typeof perfilesAcceso !== "undefined" && perfilesAcceso && typeof perfilesAcceso.values === "function") {
    const lista = Array.from(perfilesAcceso.values());
    const match = lista.find((p) => p && String(p.rol || "").toLowerCase() === String(rol).toLowerCase()) || lista[0];
    if (match) {
      perfilTxt = `\n• *Nombre:* ${match.nombre || match.usuario || "Owner"}\n• *Estado:* Activo`;
    }
  }
  const msg = `👑 *Datos del rol activo*\n• *Rol:* ${rol}${perfilTxt}\n• *PIN bajo pedido (/pin):* ${pin}`;
  return ctx.reply(limpiarNanTexto(msg), { parse_mode: "Markdown" }).catch(() => { return ctx.reply(msg.replace(/\*/g, "")); });
});


/* GUARD_UNDEFINED */
if (typeof bot !== "undefined") { const _r = bot.telegram.sendMessage.bind(bot.telegram); bot.telegram.sendMessage = (id, txt, ext) => (!txt || String(txt).trim() === "undefined") ? Promise.resolve() : _r(id, txt, ext); }
bot.launch().then(() => {
  console.log("Bot facturacionYAVOY humano/comida corriendo en Termux... (" + formatearMinutos(TIEMPO_PREPARACION_MS) + ")");
}).catch((err) => {
  console.error("No se pudo iniciar el bot de Telegram:", err);
});

process.once("SIGINT", () => bot.stop("SIGINT"));
process.once("SIGTERM", () => bot.stop("SIGTERM"));


function notificarPropietariosRegistro(texto) {
  if (typeof bot === "undefined" || !bot.telegram || typeof rolPorChat === "undefined") return;
  for (const [dCid, dRol] of rolPorChat.entries()) {
    if (dRol === "propietario") {
      bot.telegram.sendMessage(dCid, texto, { parse_mode: "Markdown" }).catch(function(){});
    }
  }
}

if (typeof bot !== "undefined") {
  bot.use(async (ctx, next) => {
    const rawTxt = ((ctx && ctx.message && ctx.message.text) || "").trim();
    const cid = String((ctx && ctx.chat && ctx.chat.id) || "");
    if (!rawTxt || !cid) return next();

    const txt = String(rawTxt || "").trim();
    const cmd = txt.split(/\s+/)[0].toLowerCase();
    const rolActivo = rolPorChat.get(cid) || null;

    if (cmd === "/supervisor" || cmd === "/administrador") {
      const rolObjetivo = cmd === "/supervisor" ? "supervisor" : "administrador";
      estadoLoginChat.set(cid, { rol: rolObjetivo, paso: "nombre", datos: {} });
      await ctx.reply("🔐 *Registro e ingreso — " + (rolObjetivo === "supervisor" ? "👀 Supervisor" : "🛠️ Administrador") + "*\n\nEscribe tu *Nombre* y presiona *Enter*:");
      return;
    }

    const flujo = estadoLoginChat.get(cid);
    if (flujo && (flujo.rol === "supervisor" || flujo.rol === "administrador") && !txt.startsWith("/")) {
      if (flujo.paso === "nombre") {
        if (txt.length < 2) {
          await ctx.reply("⚠️ Escribe un *Nombre* válido:");
          return;
        }
        flujo.datos.nombre = txt;
        flujo.paso = "cedula";
        estadoLoginChat.set(cid, flujo);
        await ctx.reply("🪪 Ahora escribe tu número de *Cédula* y presiona *Enter*:");
        return;
      }

      if (flujo.paso === "cedula") {
        const cedClean = txt.replace(/\D+/g, "");
        if (cedClean.length < 4) {
          await ctx.reply("⚠️ Escribe una *Cédula* válida (solo números):");
          return;
        }
        flujo.datos.cedula = cedClean;
        flujo.paso = "pin";
        estadoLoginChat.set(cid, flujo);
        await ctx.reply("🔢 Escribe el *PIN* de 4 dígitos que te asignó el Propietario:");
        return;
      }

      if (flujo.paso === "pin") {
        estadoLoginChat.delete(cid);
        if (ctx.message && ctx.message.message_id) ctx.deleteMessage().catch(function(){});

        const pinGuardado = pinesActivos.get(flujo.rol);
        if (!pinGuardado || String(pinGuardado.pin) !== txt.trim()) {
          await ctx.reply("❌ *PIN incorrecto o no generado.* Pídele un PIN vigente al Propietario con /generarpin " + flujo.rol + ".");
          return;
        }

        const perfilFinal = {
          rol: flujo.rol,
          nombre: flujo.datos.nombre,
          cedula: flujo.datos.cedula,
          pin: txt.trim(),
          aprobado: true
        };
        perfilesAcceso.set(cid, perfilFinal);
        rolPorChat.set(cid, flujo.rol);

        
const respaldoSolicitudes = new Map();
function guardarSolicitudSegura(id, data) {
  if (typeof solicitudesPendientes !== "undefined") solicitudesPendientes.set(id, data);
  respaldoSolicitudes.set(Number(id), data);
}
function obtenerSolicitudSegura(id) {
  const num = Number(String(id || "").replace(/^#/, ""));
  if (typeof solicitudesPendientes !== "undefined" && solicitudesPendientes.get(num)) {
    return solicitudesPendientes.get(num);
  }
  return respaldoSolicitudes.get(num) || null;
}

const idSol = contadorSolicitudes++;
        guardarSolicitudSegura(idSol, {
          id: idSol,
          chatId: cid,
          rol: flujo.rol,
          nombre: flujo.datos.nombre,
          cedula: flujo.datos.cedula, pin: (typeof pinIngresado !== "undefined" ? pinIngresado : (typeof pinUsado !== "undefined" ? pinUsado : "****")),
          pin: txt.trim(),
          estado: "activo"
        });

        historialCambios.push({
          fecha: new Date().toLocaleString("es-CO", { hour12: true }),
          actor: flujo.datos.nombre + " (" + cid + ")",
          objetivo: flujo.rol,
          accion: "INGRESO_ROL",
          detalle: "Cédula " + enmascararCedula(flujo.datos.cedula) + " — PIN " + enmascararPin(txt.trim())
        });

        notificarPropietariosRegistro(
          "📥 *Nuevo ingreso registrado #" + idSol + "*\n" +
          "• *Rol:* " + flujo.rol + "\n" +
          "• *Nombre:* " + flujo.datos.nombre + "\n" +
          "• *Cédula:* " + enmascararCedula(flujo.datos.cedula) + "\n" +
          "• *PIN:* " + enmascararPin(txt.trim()) + "\n" +
          "Si deseas revocar/rechazar: /rechazar " + idSol + " o confirmar: /aprobar " + idSol
        );

        await ctx.reply(construirPerfilEntradaRol(ctx, flujo.rol, {
          nombre: flujo.datos.nombre,
          cedula: flujo.datos.cedula,
          pin: txt.trim()
        }));
        return;
      }
    }

    if (cmd === "/aprobar") {
      if (rolActivo !== "propietario") { await ctx.reply("⛔ Solo el *Propietario* puede usar /aprobar."); return; }
      const idNum = Number((txt.split(/\s+/)[1] || "").replace(/^#/, ""));
      const sol = obtenerSolicitudSegura(idNum);
      if (!sol) { await ctx.reply("❌ No encontré el registro #" + (idNum || "?") + "."); return; }
      sol.estado = "aprobado";
      rolPorChat.set(String(sol.chatId), sol.rol);
      perfilesAcceso.set(String(sol.chatId), { rol: sol.rol, nombre: sol.nombre, cedula: sol.cedula, pin: sol.pin, aprobado: true });
      historialCambios.push({
        fecha: new Date().toLocaleString("es-CO", { hour12: true }),
        actor: "Propietario",
        objetivo: sol.nombre + " (" + sol.rol + ")",
        accion: "APROBAR_ACCESO",
        detalle: "Registro #" + idNum
      });
      await bot.telegram.sendMessage(sol.chatId, "✅ Tu acceso como *" + sol.rol + "* ha sido aprobado por el Propietario.").catch(function(){});
      await ctx.reply("✅ Registro #" + idNum + " (*" + sol.nombre + "*) aprobado como *" + sol.rol + "*.");
      return;
    }

    if (cmd === "/rechazar") {
      if (rolActivo !== "propietario") { await ctx.reply("⛔ Solo el *Propietario* puede usar /rechazar."); return; }
      const idNum = Number((txt.split(/\s+/)[1] || "").replace(/^#/, ""));
      const sol = obtenerSolicitudSegura(idNum);
      if (!sol) { await ctx.reply("❌ No encontré el registro #" + (idNum || "?") + "."); return; }
      sol.estado = "rechazado";
      rolPorChat.delete(String(sol.chatId));
      historialCambios.push({
        fecha: new Date().toLocaleString("es-CO", { hour12: true }),
        actor: "Propietario",
        objetivo: sol.nombre + " (" + sol.rol + ")",
        accion: "RECHAZAR_ACCESO",
        detalle: "Registro #" + idNum
      });
      await bot.telegram.sendMessage(sol.chatId, "⛔ Tu acceso como *" + sol.rol + "* fue rechazado o cerrado por el Propietario.").catch(function(){});
      await ctx.reply("🚫 Registro #" + idNum + " (*" + sol.nombre + "*) rechazado y sesión cerrada.");
      return;
    }

    return next();
  });
}


const DURACION_PIN_MS = 15 * 60 * 1000;

function registrarEventoAuditoria(entrada) {
  if (typeof historialCambios !== "undefined" && Array.isArray(historialCambios)) {
    historialCambios.push({
      fecha: new Date().toLocaleString("es-CO", { hour12: true }),
      actor: entrada.actor || "Sistema",
      objetivo: entrada.objetivo || "-",
      accion: entrada.accion || "EVENTO",
      detalle: entrada.detalle || ""
    });
  }
}

function pinEsValido(pinObj, pinIngresado) {
  if (!pinObj || !pinObj.pin) return false;
  if (String(pinObj.pin).trim() !== String(pinIngresado || "").trim()) return false;
  const creado = Number(pinObj.creadoEn || Date.now());
  return (Date.now() - creado) <= DURACION_PIN_MS;
}

async function aprobarSolicitudPorId(ctx, idRaw) {
  const idNum = Number(String(idRaw || "").replace(/^#/, ""));
  const sol = typeof solicitudesPendientes !== "undefined" ? obtenerSolicitudSegura(idNum) : null;
  if (!sol) {
    return { ok: false, msg: "❌ No encontré solicitud #" + (idNum || idRaw || "?") + "." };
  }
  sol.estado = "aprobado";
  const targetCid = String(sol.chatId);
  if (typeof rolPorChat !== "undefined") rolPorChat.set(targetCid, sol.rol);
  if (typeof perfilesAcceso !== "undefined") {
    perfilesAcceso.set(targetCid, {
      rol: sol.rol,
      nombre: sol.nombre,
      cedula: sol.cedula,
      pin: sol.pin || "****",
      aprobado: true
    });
  }
  registrarEventoAuditoria({
    actor: "Propietario",
    objetivo: sol.nombre + " (" + sol.rol + ")",
    accion: "APROBAR_SOLICITUD",
    detalle: "ID #" + idNum + " | PIN: " + (sol.pin || "****") + " | CC: " + (sol.cedula || "-")
  });

  const perfilTexto = typeof construirPerfilEntradaRol === "function"
    ? construirPerfilEntradaRol({ chat: { id: targetCid }, from: { first_name: sol.nombre } }, sol.rol, {
        chatId: targetCid,
        nombre: sol.nombre,
        cedula: sol.cedula,
        pin: sol.pin || "****"
      })
    : ("✅ Tu acceso como *" + sol.rol + "* ha sido aprobado. PIN: *" + (sol.pin || "****") + "*");

  await bot.telegram.sendMessage(
    targetCid,
    "✅ *Solicitud #" + idNum + " aprobada por el Propietario.*\n\n" + perfilTexto,
    { parse_mode: "Markdown" }
  ).catch(async function() {
    await bot.telegram.sendMessage(targetCid, "Solicitud #" + idNum + " aprobada. PIN: " + (sol.pin || "****")).catch(function(){});
  });

  return {
    ok: true,
    msg: "✅ Solicitud #" + idNum + " (*" + sol.nombre + "*) aprobada como *" + sol.rol + "* (PIN: *" + (sol.pin || "****") + "*)."
  };
}

if (typeof bot !== "undefined") {
  bot.use(async (ctx, next) => {
    const rawTxt = ((ctx && ctx.message && ctx.message.text) || "").trim();
    const cid = String((ctx && ctx.chat && ctx.chat.id) || "");
    if (!rawTxt || !cid) return next();

    const txt = String(rawTxt || "").trim();
    const parts = txt.split(/\s+/);
    const cmd = parts[0].toLowerCase();

    if (cmd === "/generarpin") {
      const rolAct = (typeof rolPorChat !== "undefined" && rolPorChat.get(cid)) || null;
      if (rolAct !== "propietario") {
        await ctx.reply(String("⛔ Solo el *Propietario* puede generar PINes.").replace(/[*_`]/g, ""));
        return;
      }
      let dest = (parts[1] || "").toLowerCase();
      if (dest === "sup") dest = "supervisor";
      if (dest === "admin") dest = "administrador";
      if (dest !== "supervisor" && dest !== "administrador") {
        await ctx.reply(("🔑 *¿Para qué rol quieres generar el PIN?* (Vigencia: *15 minutos*)").replace(/[*_`]/g, ""), { parse_mode: "Markdown", reply_markup: {
            inline_keyboard: [
              [
                { text: "👀 Supervisor", callback_data: "genpin_supervisor" },
                { text: "🛠️ Administrador", callback_data: "genpin_administrador" }
              ]
            ]
          }
        });
        return;
      }
      const pin = String(Math.floor(1000 + Math.random() * 9000));
      pinesActivos.set(dest, { pin, creadoEn: Date.now(), expiraEn: Date.now() + DURACION_PIN_MS });
      registrarEventoAuditoria({
        actor: "Propietario",
        objetivo: dest,
        accion: "GENERAR_PIN",
        detalle: "PIN *" + pin + "* válido por 15 min"
      });
      await ctx.reply("🔑 *Nuevo PIN (" + dest + "):* *" + pin + "*\n⏳ Vigencia: *15 minutos*.");
      return;
    }

    if ((cmd === "/supervisor" || cmd === "/administrador") && parts.length >= 4) {
      const rolObjetivo = cmd === "/supervisor" ? "supervisor" : "administrador";
      const pinIngresado = parts[1];
      const cedulaIngresada = parts[2].replace(/\D+/g, "");
      const nombreIngresado = parts.slice(3).join(" ").trim();
      const pinObj = pinesActivos.get(rolObjetivo);

      if (!pinEsValido(pinObj, pinIngresado)) {
        await ctx.reply("❌ *PIN inválido o vencido.* (Los PINes duran 15 minutos; pide uno nuevo con /generarpin " + rolObjetivo + ".)");
        return;
      }

      const idSol = contadorSolicitudes++;
      guardarSolicitudSegura(idSol, {
        id: idSol,
        chatId: cid,
        rol: rolObjetivo,
        nombre: nombreIngresado,
        cedula: cedulaIngresada, pin: (typeof pinIngresado !== "undefined" ? pinIngresado : (typeof pinUsado !== "undefined" ? pinUsado : "****")),
        pin: pinIngresado,
        estado: "pendiente"
      });

      registrarEventoAuditoria({
        actor: nombreIngresado + " (" + cid + ")",
        objetivo: rolObjetivo,
        accion: "SOLICITUD_ACCESO",
        detalle: "ID #" + idSol + " | PIN: *" + pinIngresado + "* | CC: " + enmascararCedula(cedulaIngresada)
      });

      if (typeof notificarPropietarios === "function") {
        notificarPropietarios(
          "🔔 *Solicitud por primera vez (#" + idSol + ")*\n" +
          "• *Rol:* " + (rolObjetivo === "supervisor" ? "👀 Supervisor" : "🛠️ Administrador") + "\n" +
          "• *Nombre:* " + nombreIngresado + "\n" +
          "• *CC:* " + cedulaIngresada + "\n" +
          "• *PIN asignado:* *" + pinIngresado + "*\n" +
          "• *Chat:* " + cid
        );
      } else {
        for (const [dCid, dRol] of rolPorChat.entries()) {
          if (dRol === "propietario") {
            await bot.telegram.sendMessage(
              dCid,
              "🔔 *Solicitud por primera vez (#" + idSol + ")*\n" +
              "• *Rol:* " + (rolObjetivo === "supervisor" ? "👀 Supervisor" : "🛠️ Administrador") + "\n" +
              "• *Nombre:* " + nombreIngresado + "\n" +
              "• *CC:* " + cedulaIngresada + "\n" +
              "• *PIN asignado:* *" + pinIngresado + "*\n" +
              "• *Chat:* " + cid,
              {
                
                parse_mode: "Markdown", reply_markup: {
                  inline_keyboard: [[
                    { text: "✅ Aprobar", callback_data: "aprobar_sol_" + idSol },
                    { text: "❌ Rechazar", callback_data: "rechazar_sol_" + idSol }
                  ]]
                }
              }
            ).catch(function(){});
          }
        }
      }

      await ctx.reply("⏳ *PIN verificado (PIN: *" + pinIngresado + "*).* Solicitud #" + idSol + " enviada al *Propietario* para aprobación por primera vez.");
      return;
    }

    if (cmd === "/aprobar") {
      const rolAct = (typeof rolPorChat !== "undefined" && rolPorChat.get(cid)) || null;
      if (rolAct !== "propietario") {
        await ctx.reply("⛔ Solo el *Propietario* puede aprobar solicitudes.");
        return;
      }
      const res = await aprobarSolicitudPorId(ctx, parts[1]);
      await ctx.reply(res.msg);
      return;
    }

    return next();
  });

  bot.on("callback_query", async (ctx, next) => {
    const data = (ctx && ctx.callbackQuery && ctx.callbackQuery.data) || "";
    const cid = String((ctx && ctx.chat && ctx.chat.id) || (ctx && ctx.callbackQuery && ctx.callbackQuery.message && ctx.callbackQuery.message.chat && ctx.callbackQuery.message.chat.id) || "");
    const rolAct = (typeof rolPorChat !== "undefined" && rolPorChat.get(cid)) || null;

    if (data.startsWith("aprobar_sol_") || data.startsWith("aprobar_") || /^apr(obar)?[:_#]?\d+$/i.test(data)) {
      if (rolAct !== "propietario") {
        await ctx.answerCbQuery("Solo el Propietario puede aprobar", { show_alert: true }).catch(function(){});
        return;
      }
      const idMatch = data.match(/(\d+)/);
      const idVal = idMatch ? idMatch[1] : "";
      await ctx.answerCbQuery("Aprobando solicitud #" + idVal + "...").catch(function(){});
      const res = await aprobarSolicitudPorId(ctx, idVal);
      if (ctx.callbackQuery && ctx.callbackQuery.message) {
        await ctx.editMessageReplyMarkup({ inline_keyboard: [] }).catch(function(){});
      }
      await ctx.reply(res.msg).catch(function(){});
      return;
    }

    if (data.startsWith("rechazar_sol_") || data.startsWith("rechazar_") || /^rech(azar)?[:_#]?\d+$/i.test(data)) {
      if (rolAct !== "propietario") {
        await ctx.answerCbQuery("Solo el Propietario puede rechazar", { show_alert: true }).catch(function(){});
        return;
      }
      const idMatch = data.match(/(\d+)/);
      const idNum = idMatch ? Number(idMatch[1]) : NaN;
      const sol = typeof solicitudesPendientes !== "undefined" ? obtenerSolicitudSegura(idNum) : null;
      await ctx.answerCbQuery("Rechazando solicitud #" + (idNum || "")).catch(function(){});
      if (sol) {
        sol.estado = "rechazado";
        if (typeof rolPorChat !== "undefined") rolPorChat.delete(String(sol.chatId));
        registrarEventoAuditoria({
          actor: "Propietario",
          objetivo: sol.nombre + " (" + sol.rol + ")",
          accion: "RECHAZAR_SOLICITUD",
          detalle: "ID #" + idNum + " | PIN: *" + (sol.pin || "****") + "*"
        });
        await bot.telegram.sendMessage(sol.chatId, "🚫 Tu solicitud #" + idNum + " fue rechazada por el Propietario.").catch(function(){});
        if (ctx.callbackQuery && ctx.callbackQuery.message) {
          await ctx.editMessageReplyMarkup({ inline_keyboard: [] }).catch(function(){});
        }
        await ctx.reply("🚫 Solicitud #" + idNum + " (*" + sol.nombre + "*) rechazada.").catch(function(){});
      } else {
        await ctx.reply("❌ No encontré la solicitud #" + (idNum || "?") + ".").catch(function(){});
      }
      return;
    }

    return next();
  });
}


async function ejecutarAprobacionConAlerta(ctx, idRaw, origen = "boton") {
  const cid = String((ctx && ctx.chat && ctx.chat.id) || (ctx && ctx.callbackQuery && ctx.callbackQuery.message && ctx.callbackQuery.message.chat && ctx.callbackQuery.message.chat.id) || "");
  const fromId = String((ctx && ctx.from && ctx.from.id) || "");
  const rolDetectado = (typeof rolPorChat !== "undefined" && (rolPorChat.get(cid) || rolPorChat.get(fromId))) || null;

  const diagnosticarFalla = async (motivo) => {
    const msgAlerta = "*ALERTA DE APROBACION (" + origen + ")*\n*Motivo:* " + motivo + "\n*Chat:* " + (cid || "-") + "\n*Rol:* " + (rolDetectado || "ninguno");
    console.error("[ALERTA_APROBAR]", String(msgAlerta).split("*").join(""));
    if (ctx && ctx.callbackQuery) {
      await ctx.answerCbQuery("⚠️ " + motivo.slice(0, 175), { show_alert: true }).catch(function(){});
    }
    if (ctx && typeof ctx.reply === "function") {
      await ctx.reply(limpiarNanTexto(msgAlerta), { parse_mode: "Markdown" }).catch(function(){});
    }
  };

  if (rolDetectado !== "propietario") {
    await diagnosticarFalla("No tienes sesión activa como Propietario en este chat (usa /propietario y tu clave).");
    return;
  }

  if (typeof solicitudesPendientes === "undefined") {
    await diagnosticarFalla("No existe el almacén solicitudesPendientes en memoria.");
    return;
  }

  const idNum = Number(String(idRaw || "").replace(/^#/, ""));
  if (!idNum || Number.is(idNum)) {
    await diagnosticarFalla("El botón o comando no envió un número de solicitud válido.");
    return;
  }

  const sol = obtenerSolicitudSegura(idNum);
  if (!sol) {
    await diagnosticarFalla("No existe la solicitud #" + idNum + " en memoria (si reiniciaste el bot antes de aprobar, las solicitudes en memoria se borran).");
    return;
  }

  try {
    sol.estado = "aprobado";
    const targetCid = String(sol.chatId || "");
    if (!targetCid) {
      await diagnosticarFalla("La solicitud #" + idNum + " no tiene chatId de destino.");
      return;
    }

    if (typeof rolPorChat !== "undefined") rolPorChat.set(targetCid, sol.rol || "supervisor");
    if (typeof perfilesAcceso !== "undefined") {
      perfilesAcceso.set(targetCid, {
        rol: sol.rol || "supervisor",
        nombre: sol.nombre || "Usuario",
        cedula: sol.cedula || "0000000000",
        pin: sol.pin || "****",
        aprobado: true
      });
    }

    if (typeof registrarEventoAuditoria === "function") {
      registrarEventoAuditoria({
        actor: "Propietario",
        objetivo: (sol.nombre || "Usuario") + " (" + (sol.rol || "rol") + ")",
        accion: "APROBAR_SOLICITUD",
        detalle: "ID #" + idNum + " | PIN: *" + (sol.pin || "****") + "* | CC: " + (sol.cedula || "-")
      });
    }

    if (ctx && ctx.callbackQuery) {
      await ctx.answerCbQuery("✅ Solicitud #" + idNum + " aprobada").catch(function(){});
      if (ctx.callbackQuery.message) {
        await ctx.editMessageReplyMarkup({ inline_keyboard: [] }).catch(function(){});
      }
    }

    const perfilTexto = typeof construirPerfilEntradaRol === "function"
      ? construirPerfilEntradaRol({ chat: { id: targetCid }, from: { first_name: sol.nombre || "Usuario" } }, sol.rol || "supervisor", {
          chatId: targetCid,
          nombre: sol.nombre || "Usuario",
          cedula: sol.cedula || "0000000000",
          pin: sol.pin || "****"
        })
      : ("✅ Acceso aprobado como *" + (sol.rol || "supervisor") + "* (PIN: *" + (sol.pin || "****") + "*).");

    if (typeof bot !== "undefined" && bot.telegram) {
      await bot.telegram.sendMessage(
        targetCid,
        "✅ *Tu solicitud #" + idNum + " fue aprobada por el Propietario (PIN: *" + (sol.pin || "****") + "*).*\n\n" + perfilTexto,
        { parse_mode: "Markdown" }
      );
    }

    if (ctx && typeof ctx.reply === "function") {
      await ctx.reply("✅ Solicitud #" + idNum + " (*" + (sol.nombre || "Usuario") + "*) aprobada como *" + (sol.rol || "supervisor") + "* — PIN: *" + (sol.pin || "****") + "*.", { parse_mode: "Markdown" });
    }
  } catch (err) {
    await diagnosticarFalla("Error interno al aprobar #" + idNum + ": " + (err && err.message ? err.message : String(err)));
  }
}

if (typeof bot !== "undefined") {
  bot.use(async (ctx, next) => {
    if (ctx && ctx.callbackQuery) {
      const cbData = String(ctx.callbackQuery.data || "");
      if (/aprobar|apr/i.test(cbData)) {
        const m = cbData.match(/(\d+)/);
        await ejecutarAprobacionConAlerta(ctx, m ? m[1] : "", "botón:" + cbData);
        return;
      }
    }
    return next();
  });

}
/* === SIN_ORDENES_INVENTADAS_YVY_INICIO === */
const __ordReal = globalThis.__ordReal || (globalThis.__ordReal = new Map());
const __ordCanc = globalThis.__ordCanc || (globalThis.__ordCanc = new Set());
function asimOrd(t) {
  if (typeof t !== "string") return;
  if (/estado actual de [oó]rdenes activas|orden #\d+/i.test(t)) return;
  const m = t.match(/\bYVY-\d{6}\b/gi) || [];
  for (const x of m) {
    const c = x.toUpperCase();
    if (!__ordCanc.has(c) && /pedido|orden|c[oó]digo|confirmad|cread|registrad/i.test(t) && !__ordReal.has(c)) {
      __ordReal.set(c, { codigo: c, estado: "activa" });
    }
  }
}
function listOrd() {
  const a = [...__ordReal.values()].filter((o) => !__ordCanc.has(o.codigo));
  return a.length ? "Ordenes reales:\n" + a.map((o, k) => (k + 1) + ". " + o.codigo + " (" + o.estado + ")") .join("\n") : "No hay ordenes en el sistema.";
}
if (typeof bot !== "undefined") {
  bot.use(async (ctx, next) => {
    const tx = (ctx && ctx.message && ctx.message.text) || "";
    if (ctx && ctx.reply) {
      const r = ctx.reply.bind(ctx);
      ctx.reply = async (t, ...rest) => {
        if (typeof t === "string") {
          if (/cancelada/i.test(t)) {
            const mc = t.match(/\bYVY-\d{6}\b/i);
            if (mc) { const cc = mc[0].toUpperCase(); __ordReal.delete(cc); __ordCanc.add(cc); }
          } else { asimOrd(t); }
          if (/estado actual de [oó]rdenes activas|pin\s*(de\s*)?entrega|orden\s*#\d+/i.test(t)) return r(listOrd(), ...rest);
          t = t.replace(/(\s*|\s*PIN(?:\s+entrega)?:\s*\d{3,6})/gi, "");
        }
        return r(t, ...rest);
      };
    }
    if (/(ver\s+(las\s+)?[oó]rdenes|[oó]rdenes\s+activas|hay\s+[oó]rdenes)/i.test(tx)) {
      await ctx.reply(listOrd());
      return;
    }
    return next();
  });
}
/* === SIN_ORDENES_INVENTADAS_YVY_FIN === */
