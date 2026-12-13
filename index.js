const BOT_TRIGGER_WORD = (process.env.BOT_TRIGGER_WORD || "orejas").toLowerCase();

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
const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

const MODELO_GEMINI = process.env.GEMINI_MODEL || "gemini-3.5-flash-lite";
const ZONA_HORARIA = process.env.TZ || "America/Bogota";

// 5 minutos por defecto para pruebas (20 min en produccion seria 20 * 60 * 1000)
const TIEMPO_PREPARACION_MS = Number(
  process.env.TIEMPO_PREPARACION_MS || 5 * 60 * 1000
);

// Configuracion futura para enlazar con la APK de pedidos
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
  "Eres un asesor humano, cálido, cercano y muy servicial de *facturacionYAVOY*, especializado en pedidos de comida.\n" +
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

function formatearMinutos(ms) {
  const mins = Math.max(1, Math.round(ms / 60000));
  return mins === 1 ? "1 minuto" : mins + " minutos";
}

async function asignarDomicilioEnServer(datos = {}, storeId = "tienda-ferre") {
  const res = await fetch(`http://127.0.0.1:3000/api/stores/${storeId}/assign-delivery`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      orderId: datos.orderId || undefined,
      neighborhood: datos.neighborhood || "Barrio por confirmar",
      courierName: datos.courierName || "Domiciliario asignado",
      orderTotal: Number(datos.orderTotal) || 0,
      deliveryFee: Number(datos.deliveryFee) || 0,
      dispatchStatus: datos.dispatchStatus || "ENCONTRAMOS REPARTIDOR"
    })
  });
  const data = await res.json();
  if (!res.ok || !data.ok) throw new Error(data.error || `Error HTTP ${res.status}`);
  return data;
}

bot.on("text", async (ctx) => {
  const raw = ctx.message?.text || "";
  const lower = raw.toLowerCase();
  if (!lower.includes(BOT_TRIGGER_WORD)) return;
  if (!/\b(asignar|domi|domicilio)\b/i.test(lower)) return;
  const bMatch = raw.match(/barrio\s+([^,]+?)(?=\s+(?:domiciliario|repartidor|pedido|total|domi|valor|estado)\b|$)/i);
  const cMatch = raw.match(/(?:domiciliario|repartidor)\s+([^,]+?)(?=\s+(?:barrio|pedido|total|domi|valor|estado)\b|$)/i);
  const pMatch = raw.match(/(?:pedido|total)\s*\$?\s*([\d.,]+)/i);
  const dMatch = raw.match(/(?:domi|domicilio|envio|envío)\s*\$?\s*([\d.,]+)/i);
  const cleanNum = (v) => Number(String(v || "0").replace(/[^0-9]/g, "")) || 0;
  try {
    const r = await asignarDomicilioEnServer({
      neighborhood: bMatch ? bMatch[1].trim() : "Centro",
      courierName: cMatch ? cMatch[1].trim() : "Domiciliario",
      orderTotal: cleanNum(pMatch && pMatch[1]),
      deliveryFee: cleanNum(dMatch && dMatch[1]),
      dispatchStatus: "ENCONTRAMOS REPARTIDOR"
    });
    await ctx.reply(`Domicilio asignado en Tienda Ferre\nPedido: ${r.orderId}\nBarrio: ${r.delivery.neighborhood}\nDomiciliario: ${r.delivery.courierName}\nPedido: ${r.delivery.orderTotal} | Domi: ${r.delivery.deliveryFee}\nTotal domicilios hoy: ${r.totalDeliveries}`);
  } catch (err) {
    await ctx.reply(`No se pudo asignar el domicilio: ${err.message}`);
  }
});

bot.launch({ dropPendingUpdates: true }).then(() => {
  console.log("Bot facturacionYAVOY activo con trigger:", BOT_TRIGGER_WORD);
});

process.once("SIGINT", () => bot.stop("SIGINT"));
process.once("SIGTERM", () => bot.stop("SIGTERM"));
