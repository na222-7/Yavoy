
window.domiSendIncident = async function (orderId, phone, btnEl) {
  const say = (msg) => {
    if (typeof showToast === "function") showToast(msg);
    else alert(msg);
  };
  const scope = btnEl && btnEl.closest ? (btnEl.closest(".yv-dc") || document) : document;
  const sel = scope.querySelector("#domiIncidentSelect") || document.getElementById("domiIncidentSelect");
  const reason = sel ? sel.value : "";
  if (!reason) {
    say("Elige qué te pasó antes de avisar.");
    sel?.focus();
    return;
  }
  try {
    const res = await fetch("/api/orders/incident", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ orderId, reason })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.ok) {
      say(data.error || ("No se pudo enviar el aviso (HTTP " + res.status + ")."));
      return;
    }
    say(data.telegramSent ? "Aviso automático enviado al cliente por Telegram." : "Novedad guardada y mensaje listo para el cliente.");
    const cleanPhone = String(phone || "").replace(/\D/g, "");
    if (!data.telegramSent && cleanPhone) {
      const wa = cleanPhone.startsWith("57") ? cleanPhone : "57" + cleanPhone;
      window.open("https://wa.me" + wa + "?text=" + encodeURIComponent(data.clientMessage || ""), "_blank");
    }
  } catch (err) {
    say("Error de conexión al enviar el aviso.");
  }
};

  (function () {
    const st = document.getElementById("yvDomiModernCss");
    if (!st) return;
    st.textContent += `
      .yv-dc.warn{border-color:#f59e0b;box-shadow:0 10px 28px rgba(245,158,11,.22)}
      .yv-dc.warn .yv-dc-pill{background:#fef3c7;color:#92400e}
      .yv-dc.warn .yv-dc-road-fill{background:linear-gradient(90deg,#f59e0b,#fbbf24,#fde68a)}
      .yv-dc.late{border-color:#dc2626;box-shadow:0 10px 28px rgba(220,38,38,.26)}
      .yv-dc.late .yv-dc-pill{background:#fee2e2;color:#991b1b}
      .yv-dc.late .yv-dc-road-fill{background:linear-gradient(90deg,#dc2626,#ef4444,#fca5a5)}
      .yv-dc-alert{padding:9px 11px;border-radius:11px;font-size:12px;font-weight:800;line-height:1.35}
      .yv-dc-alert.warn{background:#fef3c7;color:#92400e;border:1px solid #fcd34d}
      .yv-dc-alert.late{background:#fee2e2;color:#991b1b;border:1px solid #fca5a5}
    `;
  })();
  
(function () {
  if (document.getElementById("yvDomiModernCss")) return;
  const st = document.createElement("style");
  st.id = "yvDomiModernCss";
  st.textContent = `
    .yv-dc{background:#ffffff;border:1px solid #e2e8f0;border-radius:18px;padding:16px;box-shadow:0 10px 28px rgba(15,23,42,.07);display:flex;flex-direction:column;gap:12px}
    .yv-dc-head{display:flex;justify-content:space-between;align-items:flex-start;gap:10px}
    .yv-dc-id{font-size:11px;font-weight:800;letter-spacing:.04em;color:#059669;text-transform:uppercase}
    .yv-dc-dest{font-size:16px;font-weight:800;color:#0f172a;line-height:1.25;margin-top:2px}
    .yv-dc-pill{padding:5px 10px;border-radius:999px;font-size:11px;font-weight:800;background:#dcfce7;color:#166534;white-space:nowrap}
    .yv-dc-meta{display:grid;grid-template-columns:1fr 1fr;gap:8px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:12px;padding:10px 12px;font-size:12.5px;color:#334155}
    .yv-dc-meta span{display:block;font-size:10.5px;font-weight:700;color:#64748b;text-transform:uppercase;margin-bottom:2px}
    .yv-dc-kpis{display:grid;grid-template-columns:repeat(3,1fr);gap:8px}
    .yv-dc-kpi{background:#f8fafc;border:1px solid #e2e8f0;border-radius:12px;padding:9px 10px}
    .yv-dc-kpi.hi{background:#ecfdf5;border-color:#a7f3d0}
    .yv-dc-kpi small{display:block;font-size:10px;font-weight:700;color:#64748b;text-transform:uppercase}
    .yv-dc-kpi strong{font-size:14px;font-weight:800;color:#0f172a}
    .yv-dc-kpi.hi strong{color:#047857}
    .yv-dc-road{position:relative;height:8px;border-radius:999px;background:#e2e8f0;margin:20px 10px 4px}
    .yv-dc-road-fill{height:100%;border-radius:999px;background:linear-gradient(90deg,#10b981,#22c55e,#86efac);background-size:200% 100%;animation:yvRoadGlow 2.2s linear infinite;transition:width .65s cubic-bezier(.22,1,.36,1)}
    .yv-dc-bike{position:absolute;top:-20px;transform:translateX(-50%);width:28px;height:22px;transition:left .7s cubic-bezier(.22,1,.36,1);animation:yvBikeBounce .9s ease-in-out infinite alternate}
    .yv-dc-steps{display:grid;grid-template-columns:repeat(3,1fr);gap:8px}
    .yv-dc-step{padding:10px 8px;border-radius:11px;border:1px solid #cbd5e1;background:#f8fafc;color:#334155;font-size:12.5px;font-weight:700;cursor:pointer;transition:all .2s ease}
    .yv-dc-step.on{background:#0f172a;color:#ffffff;border-color:#0f172a;box-shadow:0 6px 14px rgba(15,23,42,.2)}
    .yv-dc-pinrow{display:flex;gap:8px;align-items:center}
    .yv-dc-pin{flex:1;padding:11px 12px;border:1.5px solid #cbd5e1;border-radius:12px;font-size:16px;font-weight:800;letter-spacing:.28em;text-align:center;color:#0f172a;background:#f8fafc}
    .yv-dc-ok{padding:11px 16px;border:none;border-radius:12px;background:linear-gradient(135deg,#10b981,#059669);color:#fff;font-size:13px;font-weight:800;cursor:pointer;box-shadow:0 6px 16px rgba(5,150,105,.28)}
    @keyframes yvBikeBounce{from{transform:translate(-50%,0)}to{transform:translate(-50%,-3px)}}
    @keyframes yvRoadGlow{0%{background-position:0% 50%}100%{background-position:200% 50%}}
    @media (max-width:520px){.yv-dc-kpis{grid-template-columns:1fr}.yv-dc-meta{grid-template-columns:1fr}}
    @media (prefers-reduced-motion:reduce){.yv-dc-bike,.yv-dc-road-fill{animation:none !important;transition:none !important}}
  `;
  document.head.appendChild(st);
})();
window.renderYavoyDomiActiveCard = function (o, ctx) {
  const esc = ctx.esc;
  const cop = ctx.cop;
  const clientName = String(
    o.clientName || o.customerName || o.cliente || o.nombreCliente || (o.tgUser && o.tgUser.first_name) || "Cliente por confirmar"
  ).trim();
  const pickedUp = Boolean(o.pickedUpAtMs) || ctx.curSt.includes("ruta") || ctx.curSt.includes("llegando") || ctx.curSt.includes("entregado");
  const elapsedMin = pickedUp && o.pickedUpAtMs ? Math.max(0, Math.floor((Date.now() - Number(o.pickedUpAtMs)) / 60000)) : 0;
  const agreedMin = Math.max(10, Number(o.agreedMinutes || 20));
  const slaState = !pickedUp ? "ok" : elapsedMin > 30 ? "late" : elapsedMin >= agreedMin ? "warn" : "ok";

  if (slaState === "late" && window.__yvLastLateOrder !== o.orderId) {
    window.__yvLastLateOrder = o.orderId;
    if (typeof showToast === "function") {
      showToast("Vas tarde (" + elapsedMin + " min): si no entregas pronto perderás tus ganancias de este pedido.");
    }
  }

  const bikePct = pickedUp ? Math.max(55, ctx.pct) : 8;
  const bikeSvg = '<svg viewBox="0 0 28 22" width="28" height="22" fill="none"><circle cx="6" cy="17" r="4" stroke="#0f172a" stroke-width="2.2" fill="#fff"/><circle cx="22" cy="17" r="4" stroke="#0f172a" stroke-width="2.2" fill="#fff"/><path d="M6 17l5-7h6l4 7M11 10l-2-4H6M17 10l2-4h3" stroke="#10b981" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/><rect x="4" y="5" width="7" height="5" rx="1.5" fill="#0f172a"/></svg>';
  const waBtn = ctx.phone
    ? '<div style="display:flex;gap:8px;"><a class="mini-btn" href="tel:' + ctx.phone + '">Llamar</a><a class="mini-btn ok" target="_blank" rel="noopener" href="' + ctx.waHref + '">WhatsApp</a></div>'
    : "";

  const alertHtml = slaState === "late"
    ? '<div class="yv-dc-alert late">Vas tarde (' + elapsedMin + ' min, más de 30 min): entrega ya y pide el PIN al cliente o perderás tus ganancias de esta carrera.</div>'
    : slaState === "warn"
      ? '<div class="yv-dc-alert warn">Tiempo acordado superado (' + elapsedMin + ' min / ' + agreedMin + ' min). Acelera la entrega.</div>'
      : "";

  const actionRow = !pickedUp
    ? '<div class="yv-dc-pinrow">' +
        '<input id="domiPinConfirmInput" class="yv-dc-pin" type="text" value="' + esc(ctx.prevPin) + '" placeholder="Código pedido tienda" autocomplete="off" />' +
        '<button class="yv-dc-ok" type="button" onclick="domiConfirmPickup(\'' + esc(o.orderId) + '\')">Retiro en tienda</button>' +
      '</div>'
    : '<div class="yv-dc-pinrow">' +
        '<input id="domiPinConfirmInput" class="yv-dc-pin" type="text" inputmode="numeric" maxlength="4" value="' + esc(ctx.prevPin) + '" placeholder="PIN cliente (4)" autocomplete="off" />' +
        '<button class="yv-dc-ok" type="button" onclick="domiSetStage(\'' + esc(o.orderId) + '\', \'Entregado\', this)">Confirmar entrega</button>' +
      '</div>';

  return '<div class="yv-dc ' + (slaState === "ok" ? "" : slaState) + '" data-order-id="' + esc(o.orderId) + '">' +
    '<div class="yv-dc-head">' +
      '<div><div class="yv-dc-id">Pedir en tienda: ' + esc(o.orderId) + '</div><div class="yv-dc-dest">' + esc(o.neighborhood || "Sin dirección") + '</div></div>' +
      '<span class="yv-dc-pill">' + (pickedUp ? "Despacho: " + elapsedMin + " min" : "En espera de tienda") + '</span>' +
    '</div>' +
    alertHtml +
    ((o.prepaidTransfer || o.forThirdParty || String(o.paymentMethod || "").toLowerCase().includes("transferencia") || String(o.paymentDisplay || "").toLowerCase().includes("ya pago"))
      ? '<div class="yv-paid-badge" style="padding:8px 11px;border-radius:11px;margin:6px 0;padding:10px 12px;border-radius:12px;background:#16a34a;border:1.5px solid #15803d;color:#ffffff;font-size:12.5px;font-weight:800;line-height:1.35;box-shadow:0 6px 16px rgba(22,163,74,.28);letter-spacing:.01em;">YA PAGO · No adelantes base ni cobres al cliente: la tienda te paga el domi (' + cop(ctx.pay.net + ctx.pay.tip) + ')</div>'
      : '') +
    '<div class="yv-dc-meta">' +
      '<div><span>Cliente</span><strong>' + esc(clientName) + '</strong></div>' +
      '<div><span>Tienda origen</span><strong>' + esc(o.storeName || o.storeId) + '</strong></div>' +
    '</div>' +
    '<div class="yv-dc-kpis">' +
      '<div class="yv-dc-kpi"><small>' + ((o.prepaidTransfer || o.forThirdParty) ? "YA PAGO" : (ctx.isLlave ? "Pago Llave" : "Cobrar puerta")) + '</small><strong>' + ((o.prepaidTransfer || o.forThirdParty || ctx.isLlave) ? "$0" : cop(ctx.doorCash)) + '</strong></div>' +
      '<div class="yv-dc-kpi hi"><small>Al validar PIN</small><strong>' + cop(ctx.pay.net + ctx.pay.tip) + '</strong></div>' +
      '<div class="yv-dc-kpi"><small>Valor pedido</small><strong>' + cop(o.orderTotal) + '</strong></div>' +
    '</div>' +
    waBtn +
    '<div class="yv-dc-road">' +
      '<div class="yv-dc-road-fill" style="width:' + bikePct + '%"></div>' +
      '<span class="yv-dc-bike" style="left:' + bikePct + '%;' + (pickedUp ? '' : 'animation:none;') + '">' + bikeSvg + '</span>' +
    '</div>' +
    actionRow +
    '' +
  '</div>';
};

/* === YAVOY FIX DEFINITIVO V2: PIN + AVISAR + WA.ME === */
(function () {
  if (window.__yvDomiFixV2) return;
  window.__yvDomiFixV2 = true;

  function say(msg) {
    if (typeof window.showToast === "function") window.showToast(msg);
    else alert(msg);
  }

  function cardOrderId(scope) {
    if (scope && scope.getAttribute && scope.getAttribute("data-order-id")) return scope.getAttribute("data-order-id").trim();
    const txt = (scope && scope.innerText) || document.body.innerText || "";
    const m = txt.match(/Pedir en tienda:\s*#?([A-Za-z0-9_-]{3,16})/i) || txt.match(/Chat pedido\s*#?([A-Za-z0-9_-]{3,16})/i);
    return m ? m[1].replace(/^#/, "").trim() : "";
  }

  let stageBusy = false;
  let stageTimer = null;

  window.domiSetStage = async function (orderId, status, btnEl) {
    const scope = (btnEl && btnEl.closest && btnEl.closest(".yv-dc")) || document;
    const rawOid = String(orderId || cardOrderId(scope) || "").replace(/^#/, "").trim();
    const oidMatch = rawOid.match(/(YV[A-Z]*-[A-Z0-9-]+)/i);
    const oid = oidMatch ? oidMatch[1] : rawOid;
    const pinInput = scope.querySelector("#domiPinConfirmInput") || document.getElementById("domiPinConfirmInput");
    const pin = status === "Entregado" ? String((pinInput && pinInput.value) || "").replace(/\D/g, "") : "";
    if (status === "Entregado" && pin.length !== 4) {
      say("Ingresa el PIN de 4 dígitos que te entrega el cliente.");
      if (pinInput) pinInput.focus();
      return;
    }
    if (stageBusy) return;
    stageBusy = true;
    clearTimeout(stageTimer);
    stageTimer = setTimeout(function () { stageBusy = false; }, 8000);
    try {
      const domCc = (document.getElementById("domiCedulaDisplay")?.textContent || "").replace(/\D/g, "");
      const domName = (document.getElementById("domiNameDisplay")?.textContent || "").trim();
      const courierId = domCc || localStorage.getItem("yv_domi_cc") || localStorage.getItem("domiCedula") || "";
      const courierName = domName || localStorage.getItem("yv_domi_name") || "Domiciliario";
      const res = await fetch("/api/orders/assign", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          orderId: oid,
          courierId: courierId,
          courierName: courierName,
          status: status,
          actorRole: "domiciliario",
          deliveryPin: pin
        })
      });
      const data = await res.json().catch(function () { return {}; });
      if (!res.ok || data.ok === false) {
        say(data.error || ("No se pudo confirmar (HTTP " + res.status + ")."));
        return;
      }
      if (status === "Entregado" && pinInput) pinInput.value = "";
      say(status === "Entregado" ? ("Entrega #" + oid + " confirmada.") : ("Pedido #" + oid + " actualizado a " + status + "."));
      if (typeof window.renderDomi === "function") await window.renderDomi();
    } catch (err) {
      say("Error de conexión al confirmar la entrega.");
    } finally {
      clearTimeout(stageTimer);
      stageBusy = false;
    }
  };

  window.domiSendIncident = async function (orderId, phone, btnEl) {
    const scope = (btnEl && btnEl.closest && btnEl.closest(".yv-dc")) || document;
    const oid = String(orderId || cardOrderId(scope)).replace(/^#/, "").trim();
    const sel = scope.querySelector("#domiIncidentSelect") || document.getElementById("domiIncidentSelect");
    const reason = sel ? sel.value : "";
    if (!reason) {
      say("Elige qué te pasó antes de avisar.");
      if (sel) sel.focus();
      return;
    }
    try {
      const res = await fetch("/api/orders/incident", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orderId: oid, reason: reason })
      });
      const data = await res.json().catch(function () { return {}; });
      if (!res.ok || data.ok === false) {
        say(data.error || ("No se pudo enviar el aviso (HTTP " + res.status + ")."));
        return;
      }
      say(data.telegramSent ? "Aviso automático enviado al cliente por Telegram." : "Novedad guardada y mensaje listo para el cliente.");
      const cleanPhone = String(phone || "").replace(/\D/g, "");
      if (!data.telegramSent && cleanPhone) {
        const wa = cleanPhone.startsWith("57") ? cleanPhone : "57" + cleanPhone;
        window.open("https://wa.me" + wa + "?text=" + encodeURIComponent(data.clientMessage || ""), "_blank");
      }
    } catch (err) {
      say("Error de conexión al enviar el aviso.");
    }
  };

  document.addEventListener("click", async function (e) {
    const btn = e.target && e.target.closest ? e.target.closest("button") : null;
    if (!btn) return;
    const label = (btn.textContent || "").trim();
    if (!/^(confirmar entrega|retiro en tienda)$/i.test(label)) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    const cardEl = btn.closest(".yv-dc") || document;
    const inp = cardEl.querySelector("#domiPinConfirmInput") || document.getElementById("domiPinConfirmInput");
    const rawVal = String((inp && inp.value) || "").trim();
    const digits = rawVal.replace(/\D/g, "");
    const rawOid = (cardEl.getAttribute && cardEl.getAttribute("data-order-id")) ||
      ((cardEl.textContent || "").match(/(YV[A-Z]*-[A-Z0-9-]+)/i) || [])[1] || "";
    const oid = String(rawOid).replace(/^#/, "").trim();
    if (!oid) {
      alert("No se encontró el código del pedido en la tarjeta.");
      return;
    }
    const nextStatus = (/^confirmar entrega$/i.test(label) || digits.length === 4) ? "Entregado" : "En ruta";
    if (nextStatus === "Entregado" && digits.length !== 4) {
      alert("Ingresa los 4 dígitos del PIN del cliente.");
      if (inp) inp.focus();
      return;
    }
    const domCc = (document.getElementById("domiCedulaDisplay")?.textContent || "").replace(/\D/g, "");
    const domName = (document.getElementById("domiNameDisplay")?.textContent || "").trim();
    btn.disabled = true;
    try {
      const res = await fetch("/api/orders/assign", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          orderId: oid,
          courierId: domCc || localStorage.getItem("yv_domi_cc") || localStorage.getItem("domiCedula") || "",
          courierName: domName || localStorage.getItem("yv_domi_name") || "Domiciliario",
          status: nextStatus,
          actorRole: "domiciliario",
          deliveryPin: nextStatus === "Entregado" ? digits : ""
        })
      });
      const data = await res.json().catch(function () { return {}; });
      if (!res.ok || data.ok === false) {
        alert(data.error || ("Error HTTP " + res.status));
        return;
      }
      if (inp) inp.value = "";
      alert(nextStatus === "Entregado" ? ("Entrega " + oid + " confirmada.") : ("Pedido " + oid + " actualizado a " + nextStatus + "."));
      if (typeof window.renderDomi === "function") await window.renderDomi();
    } catch (err) {
      alert("Error de red: " + (err && err.message ? err.message : err));
    } finally {
      btn.disabled = false;
    }
  }, true);
})();
