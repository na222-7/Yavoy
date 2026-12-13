import fs from "node:fs";

let s = fs.readFileSync("index.js", "utf8");
s = s.replace(/\/\* === BLOQUEO_ESTRICTO_YVY_INICIO === \*\/[\s\S]*?\/\* === BLOQUEO_ESTRICTO_YVY_FIN === \*\//g, "");

const hook = `
/* === BLOQUEO_ESTRICTO_YVY_INICIO === */
const REGEX_YVY_EXACTO = /^YVY-\\d{6}$/;
const __ordenesSistemaYVY = globalThis.__ordenesSistemaYVY || (globalThis.__ordenesSistemaYVY = new Set());

function registrarOrdenesRealesDesdeTexto(txt) {
  if (typeof txt !== "string" || !txt) return;
  const matches = txt.match(/\\bYVY-\\d{6}\\b/gi);
  if (!matches) return;
  for (const m of matches) {
    const cod = m.toUpperCase();
    if (/pedido\\s+\\*?${cod}\\*?\\s+confirmado|c[oó]digo.*${cod}|orden.*${cod}/i.test(txt)) {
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
      const codMatch = joined.match(/YVY-\\d{6}/i);
      if (/CANCELAR_ORDEN|Orden cancelada|cancelada/i.test(joined)) {
        if (!codMatch || !esOrdenValidaYExistente(codMatch[0]).ok) {
          return false;
        }
      }
      return globalThis["__orig_" + fnName].apply(this, args);
    };
  }
}

if (typeof bot !== "undefined") {
  bot.use(async (ctx, next) => {
    const txt = (ctx && ctx.message && typeof ctx.message.text === "string") ? ctx.message.text.trim() : "";

    if (txt && txt.toLowerCase().startsWith("/cancelarorden")) {
      const parts = txt.split(/\\s+/);
      const codIngresado = (parts[1] || "").trim();

      const lupa = await ctx.reply("🔍 *Validando orden en el sistema...*", { parse_mode: "Markdown" }).catch(() => null);
      await new Promise((r) => setTimeout(r, 400));
      if (lupa && lupa.chat && lupa.message_id) {
        await bot.telegram.deleteMessage(lupa.chat.id, lupa.message_id).catch(() => {});
      }

      if (__ordenesSistemaYVY.size === 0) {
        await ctx.reply("# 😭 ERROR: NO HAY ÓRDENES EN EL SISTEMA 😭\\n\\n🚫 *No existe ninguna orden activa/confirmada con formato* `YVY-######` *(ejemplo: `YVY-084015`).*");
        return;
      }

      const check = esOrdenValidaYExistente(codIngresado);
      if (!check.ok) {
        await ctx.reply("# 😭 ERROR: ORDEN NO VÁLIDA O INEXISTENTE 😭\\n\\n🚫 *Codigo ingresado:* `" + (codIngresado || "VACIO") + "`\\n⚠️ *" + check.motivo + "*");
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
          if (/orden\\s+\\*?[^*\\n]+\\*?\\s+cancelada/i.test(text)) {
            const mCod = text.match(/YVY-\\d{6}/i);
            if (!mCod || !esOrdenValidaYExistente(mCod[0]).ok) {
              return origReply("# 😭 ERROR: NO SE PUEDE CANCELAR 😭\\n\\n🚫 *La orden no existe en el sistema o no cumple el formato* `YVY-######` *.*");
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
`;

s = s.includes("const bot =") || s.includes("const bot=") || s.includes("new Telegraf")
  ? s.replace(/(const\s+bot\s*=\s*new\s+Telegraf\([^)]*\)\s*;?)/, "$1\n" + hook)
  : s + "\n" + hook;

fs.writeFileSync("index.js", s, "utf8");
console.log("BLOQUEO_ESTRICTO_YVY_APLICADO_OK");
