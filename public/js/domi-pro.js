(function () {
  if (window.__yavoyDomiSingleV5) return;
  window.__yavoyDomiSingleV5 = true;

  const cop = (n) => "$" + Number(n || 0).toLocaleString("es-CO");
  const getCc = () => (document.getElementById("domiCedulaDisplay")?.textContent || ((document.getElementById("domiWrap")?.textContent || "").match(/CC:\s*([0-9.\-]+)/i) || [])[1] || localStorage.getItem("yv_domi_cc") || "").replace(/\D/g, "");
  const getName = () => (document.getElementById("domiNameDisplay")?.textContent || localStorage.getItem("yv_domi_name") || "Jackson Orozco").trim();
  const notify = (t) => (typeof showToast === "function" ? showToast(t) : alert(t));
  const esc = (s) => String(s || "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  let activeOrders = [];
  const MAX_ACTIVE_ROUTES = 3;
  let commCfg = { enabled: true, feePerDelivery: 1000 };
  let busy = false;

  window.renderDomi = () => syncDomiUnified();

  function netForCourier(order) {
    const gross = Math.max(0, Number(order.deliveryFee || 0));
    const comm = commCfg.enabled && gross > 0 ? Math.min(gross, Number(commCfg.feePerDelivery || 0)) : 0;
    const tip = Math.max(0, Number(order.tip || 0));
    return { gross, comm, tip, net: gross - comm, totalEarn: (gross - comm) + tip };
  }

  function stageProgress(statusText) {
    const s = String(statusText || "").toLowerCase();
    if (s.includes("entregado")) return 100;
    if (s.includes("llegando") || s.includes("cerca")) return 85;
    if (s.includes("ruta") || s.includes("camino")) return 55;
    return 20;
  }

  window.domiConfirmPickup = async function (orderId, btnEl) {
    const scope = btnEl && btnEl.closest ? (btnEl.closest(".yv-dc") || document) : document;
    const inp = scope.querySelector("#domiPinConfirmInput") || document.getElementById("domiPinConfirmInput");
    const raw = String(inp?.value || "").trim();
    const digits = raw.replace(/\D/g, "");
    if (digits.length === 4 && /^[0-9\s-]+$/.test(raw)) {
      if (inp) inp.value = digits;
      await window.domiSetStage(orderId, "Entregado", btnEl);
      return;
    }
    const typed = raw.toLowerCase();
    const expected = String(orderId || "").trim().toLowerCase();
    if (typed && typed !== expected && !expected.endsWith(typed)) {
      return notify("Ingresa el PIN de 4 dígitos del cliente o el código del pedido " + orderId + ".");
    }
    if (inp) inp.value = "";
    await window.domiSetStage(orderId, "En ruta", btnEl);
  };

  window.domiSetStage = async function (orderId, status, btnEl) {
    if (busy) return;
    const scope = btnEl && btnEl.closest ? (btnEl.closest(".yv-dc") || document) : document; const pinInput = scope.querySelector("#domiPinConfirmInput") || document.getElementById("domiPinConfirmInput");
    const pin = status === "Entregado" ? String(pinInput?.value || "").replace(/\D/g, "") : "";
    if (status === "Entregado" && pin.length !== 4) {
      notify("Ingresa el PIN de 4 dígitos que te entrega el cliente.");
      pinInput?.focus();
      return;
    }
    busy = true;
    try {
      const res = await fetch("/api/orders/assign", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          orderId,
          courierId: getCc(),
          courierName: getName(),
          status,
          actorRole: "domiciliario",
          deliveryPin: String(pin || "").replace(/\D/g, "")
        })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) return notify(data.error || "No se pudo actualizar el pedido.");
      if (status === "Entregado") {
        activeOrders = activeOrders.filter((x) => String(x.orderId) !== String(orderId));
        notify("Entrega " + orderId + " confirmada y sumada a tu turno.");
      } else {
        notify("Pedido " + orderId + " actualizado a: " + status);
      }
      await syncDomiUnified();
    } finally {
      busy = false;
    }
  };

  window.selectDomiOrder = async function (orderId) {
    if (window.__yvDomiOnline === false) return notify("Activa primero tu estado En línea para tomar pedidos.");
    const alreadyMine = activeOrders.some((x) => String(x.orderId) === String(orderId));
    if (!alreadyMine && activeOrders.length >= MAX_ACTIVE_ROUTES) {
      return notify("Ya tienes el máximo de " + MAX_ACTIVE_ROUTES + " entregas activas. Finaliza una para tomar otra.");
    }
    await window.domiSetStage(orderId, "Recogiendo");
  };
  
  let domiOnline = false;

  async function syncPresenceButton() { document.getElementById("domiPresenceToggleBtn")?.remove(); return;
    const actions = document.querySelector("#domiWrap .action-group");
    if (!actions) return;
    let btn = document.getElementById("domiPresenceToggleBtn");
    if (!btn) {
      btn = document.createElement("button");
      btn.id = "domiPresenceToggleBtn";
      btn.type = "button";
      btn.className = "act-btn";
      btn.addEventListener("click", async () => {
        const next = !domiOnline;
        btn.disabled = true;
        try {
          const res = await fetch("/api/domi/presence", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ cedula: getCc(), name: getName(), online: next })
          });
          const data = await res.json().catch(() => ({}));
          if (res.ok && data.ok) {
            domiOnline = Boolean(data.courier.online);
            paintPresenceBtn(btn);
            notify(domiOnline ? "Ahora estás En línea y visible en Gerencia." : "Te pusiste en OFF (desconectado).");
          }
        } finally {
          btn.disabled = false;
        }
      });
      actions.prepend(btn);
    }
    try {
      const data = await fetch("/api/domi/presence", { cache: "no-store" }).then((r) => r.json()).catch(() => ({}));
      const cc = getCc();
      const myName = getName().toLowerCase();
      const firstW = id.name.toLowerCase().split(/\s+/)[0] || "";
      const me = (data.couriers || []).find(
        (c) => (cc && String(c.cedula).replace(/\D/g, "") === cc) ||
               (myName && String(c.name || "").toLowerCase() === myName)
      );
      if (me) domiOnline = Boolean(me.online);
    } catch (_) {}
    paintPresenceBtn(btn);
  }

  function paintPresenceBtn(btn) { btn?.remove(); return;
    if (!btn) return;
    btn.textContent = domiOnline ? "En línea (pasar a OFF)" : "OFF (ponerme En línea)";
    btn.style.background = domiOnline ? "#16a34a" : "#334155";
    btn.style.color = "#ffffff";
    btn.style.borderColor = domiOnline ? "#15803d" : "#475569";
  }

  function ensureRainButton() {
    const actions = document.querySelector("#domiWrap .action-group");
    if (!actions || document.getElementById("domiRainReportBtn")) return;
    const btn = document.createElement("button");
    btn.id = "domiRainReportBtn";
    btn.type = "button";
    btn.className = "act-btn";
    btn.textContent = "Llueve aquí";
    btn.addEventListener("click", () => {
      if (!navigator.geolocation) return notify("Tu navegador no soporta GPS.");
      btn.disabled = true;
      navigator.geolocation.getCurrentPosition(
        async (pos) => {
          try {
            const res = await fetch("/api/domi/rain-report", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ cedula: getCc(), lat: pos.coords.latitude, lng: pos.coords.longitude })
            });
            const data = await res.json().catch(() => ({}));
            if (res.ok && data.ok) {
              notify(data.active ? "Lluvia confirmada en tu zona (+$1.500 por 45 min)." : "Reporte guardado (" + data.confirmations + "/2 para activar recargo).");
            } else {
              notify(data.error || "No se pudo registrar el reporte.");
            }
          } finally {
            btn.disabled = false;
          }
        },
        () => {
          btn.disabled = false;
          notify("Permite el acceso a ubicación para reportar lluvia.");
        },
        { enableHighAccuracy: true, timeout: 8000 }
      );
    });
    actions.prepend(btn);
  }

  async function syncDomiUnified() {
    const panel = document.getElementById("domiWrap");
    if (!panel || getComputedStyle(panel).display === "none") return;
    syncPresenceButton();
    ensureRainButton();

    const cc = getCc();
    const myName = getName().toLowerCase();

    try {
      const [resCfg, resList] = await Promise.all([
        fetch("/api/admin/commission", { cache: "no-store" }),
        fetch("/api/domicilios", { cache: "no-store" })
      ]);
      const cfgJson = await resCfg.json().catch(() => ({}));
      if (cfgJson.ok && cfgJson.config) commCfg = cfgJson.config;

      const raw = await resList.json().catch(() => []);
      const orders = (Array.isArray(raw) ? raw : []).filter(
        (d) => !d.cancelled && String(d.dispatchStatus || "").toLowerCase() !== "cancelled"
      );

      const isMine = (d) =>
        (cc && String(d.courierId || "").replace(/\D/g, "") === cc) ||
        (myName && String(d.courierName || "").toLowerCase() === myName);

      const isUnassigned = (d) => {
        const c = String(d.courierName || "").trim().toLowerCase();
        return !c || c.includes("por asignar") || c === "domiciliario asignado" || c === "sin rt";
      };

      const delivered = orders.filter(
        (d) => isMine(d) && (String(d.dispatchStatus || "").toLowerCase().includes("entregado") && Boolean(d.pinVerifiedAtMs || d.deliveryPin))
      );
      let cashCollected = 0;
      let netRuns = 0;
      let tipsTotal = 0;
      delivered.forEach((d) => {
        const pay = netForCourier(d);
        const isLlave = String(d.paymentMethod || d.paymentDisplay || "").toLowerCase().includes("llave");
        if (!isLlave) cashCollected += Number(d.orderTotal || 0) + pay.gross;
        netRuns += pay.net;
        tipsTotal += pay.tip;
      });

      const openOrders = orders.filter(
        (d) => !String(d.dispatchStatus || "").toLowerCase().includes("entregado")
      );
      activeOrders = openOrders.filter((d) => isMine(d)).slice(0, MAX_ACTIVE_ROUTES);
      const myIds = new Set(activeOrders.map((d) => String(d.orderId)));
      const available = openOrders.filter((d) => !myIds.has(String(d.orderId)) && isUnassigned(d));

      if (document.getElementById("domiDoneKpi")) document.getElementById("domiDoneKpi").textContent = String(delivered.length);
      if (document.getElementById("domiEarnKpi")) document.getElementById("domiEarnKpi").textContent = cop(netRuns + tipsTotal);
      if (document.getElementById("domiActiveKpi")) document.getElementById("domiActiveKpi").textContent = activeOrders.length + "/" + MAX_ACTIVE_ROUTES;
      if (document.getElementById("domiAvailKpi")) document.getElementById("domiAvailKpi").textContent = String(available.length);
      if (document.getElementById("domiAvailCount")) document.getElementById("domiAvailCount").textContent = String(available.length);

      const availBox = document.getElementById("domiAvailList");
      if (availBox) {
        const isFull = activeOrders.length >= MAX_ACTIVE_ROUTES;
        availBox.innerHTML = !available.length
          ? '<p style="font-size:13px;color:var(--muted);padding:6px 0;">No hay otros pedidos libres en este momento.</p>'
          : available.map((o) => {
              const pay = netForCourier(o);
              const btnLabel = isFull ? "Cupo lleno (3/3)" : (activeOrders.length > 0 ? "+ Agregar ruta (" + (activeOrders.length + 1) + "/3)" : "Tomar ruta");
              const btnStyle = isFull ? ' style="opacity:0.55;cursor:not-allowed;" disabled' : '';
              return '<div class="order-item">' +
                '<div class="order-top"><span class="order-client">' + esc(o.orderId) + ' · ' + esc(o.neighborhood || "Sin dirección") + '</span><span class="status-pill st-ruta">Neto ' + cop(pay.totalEarn) + '</span></div>' +
                '<div class="order-meta"><span>Tienda: ' + esc(o.storeName || o.storeId) + '</span><strong>Pedido: ' + cop(o.orderTotal) + '</strong></div>' +
                '<div class="order-actions"><button class="mini-btn ok" type="button"' + btnStyle + ' onclick="selectDomiOrder(\'' + esc(o.orderId) + '\')">' + btnLabel + '</button></div>' +
              '</div>';
            }).join("");
      }

      const card = document.getElementById("domiActiveCard");
      const elStep = document.getElementById("domiStepTag");
      if (card) {
        if (!activeOrders.length) {
          if (elStep) elStep.textContent = "Sin entrega (0/3)";
          card.innerHTML = '<p style="font-size:13px;color:var(--muted);padding:6px 0;">No tienes entregas activas. Toma hasta 3 pedidos disponibles para agrupar tu ruta.</p>';
        } else {
          if (elStep) elStep.textContent = activeOrders.length + " / " + MAX_ACTIVE_ROUTES + " en ruta";
          const isTypingPin = document.activeElement && document.activeElement.id === "domiPinConfirmInput";
          if (!isTypingPin && typeof window.renderYavoyDomiActiveCard === "function") {
            const totalRouteEarn = activeOrders.reduce((acc, ord) => acc + Number(netForCourier(ord).totalEarn || 0), 0);
            const headerBar = activeOrders.length > 1
              ? '<div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px;padding:10px 14px;margin-bottom:12px;border-radius:14px;background:linear-gradient(135deg,#0f172a,#1e293b);color:#fff;">' +
                  '<div style="font-size:13px;font-weight:800;">🛵 Ruta agrupada: ' + activeOrders.length + ' de 3 pedidos activos</div>' +
                  '<div style="font-size:12px;font-weight:700;color:#86efac;">Ganancia neta ruta: ' + cop(totalRouteEarn) + '</div>' +
                '</div>'
              : '';

            const cardsHtml = activeOrders.map((ord, idx) => {
              const pay = netForCourier(ord);
              const pct = stageProgress(ord.dispatchStatus);
              const curSt = String(ord.dispatchStatus || "").toLowerCase();
              const isLlave = /llave|transferencia|ya pago/i.test(String(ord.paymentMethod || ord.paymentDisplay || "")) || Boolean(ord.prepaidTransfer || ord.forThirdParty);
              const doorCash = isLlave ? 0 : Number(ord.orderTotal || 0) + pay.gross;
              const phone = String(ord.clientPhone || "").replace(/\D/g, "");
              const waPhone = phone ? (phone.startsWith("57") ? phone : "57" + phone) : "";
              const waHref = "https://wa.me" + waPhone + "?text=" + encodeURIComponent("Hola, soy tu domiciliario de ¡Ya voy! con el pedido " + ord.orderId + ".");
              const existingBox = card.querySelector('[data-order-slot="' + ord.orderId + '"]');
              const prevPin = existingBox?.querySelector("#domiPinConfirmInput")?.value || "";
              const stopBadge = activeOrders.length > 1
                ? '<div style="display:flex;align-items:center;justify-content:space-between;padding:6px 10px;margin-bottom:8px;border-radius:10px;background:#f1f5f9;border:1px solid #cbd5e1;font-size:12px;font-weight:800;color:#0f172a;">' +
                    '<span>📍 Parada #' + (idx + 1) + ' de ' + activeOrders.length + '</span>' +
                    '<a href="https://google.com' + encodeURIComponent((ord.neighborhood || "") + ", Dosquebradas, Risaralda") + '" target="_blank" style="color:#15803d;text-decoration:none;font-weight:800;">🧭 Abrir GPS</a>' +
                  '</div>'
                : '';

              const innerCard = window.renderYavoyDomiActiveCard(ord, { esc, cop, pay, pct, curSt, isLlave, doorCash, phone, waHref, prevPin });
              return '<div data-order-slot="' + esc(ord.orderId) + '" style="border:1.5px solid #e2e8f0;border-radius:16px;padding:10px;background:#ffffff;box-shadow:0 4px 14px rgba(15,23,42,0.05);display:flex;flex-direction:column;justify-content:space-between;">' + stopBadge + innerCard + '</div>';
            }).join("");

            const gridStyle = activeOrders.length > 1 ? 'display:grid;grid-template-columns:repeat(auto-fit,minmax(285px,1fr));gap:14px;align-items:stretch;' : 'display:block;';
            card.innerHTML = headerBar + '<div style="' + gridStyle + '">' + cardsHtml + '</div>';
          }
        }
      }

      let summary = document.getElementById("domiShiftSummary");
      if (!summary) {
        summary = document.createElement("details");
        summary.id = "domiShiftSummary";
        summary.style.cssText = "margin-top:12px;padding:10px 14px;border-radius:14px;background:#fff;border:1px solid #e2e8f0;font-size:13px;";
        panel.appendChild(summary);
      }
      const titleText = "Resumen del turno (" + delivered.length + " entregas) · Neto: " + cop(netRuns + tipsTotal);
      const bodyHtml =
        "<div>Efectivo recaudado en puerta: <strong>" + cop(cashCollected) + "</strong></div>" +
        "<div>Valor carreras por kilometraje: <strong>" + cop(netRuns) + "</strong></div>" +
        "<div>Propinas voluntarias (100% tuyas): <strong>" + cop(tipsTotal) + "</strong></div>";
      const sumEl = summary.querySelector("summary");
      if (!sumEl) {
        summary.innerHTML = '<summary style="cursor:pointer;font-weight:700;">' + titleText + '</summary><div id="domiShiftBody" style="margin-top:8px;display:grid;gap:4px;">' + bodyHtml + '</div>';
      } else {
        sumEl.textContent = titleText;
        const body = document.getElementById("domiShiftBody");
        if (body) body.innerHTML = bodyHtml;
      }
    } catch (_) {}
  }

  function bindToolbar() {
    const refBtn = document.getElementById("domiRefreshBtn");
    if (refBtn && !refBtn.dataset.cleanBound) {
      refBtn.dataset.cleanBound = "1";
      refBtn.addEventListener("click", (e) => {
        e.preventDefault();
        e.stopImmediatePropagation();
        syncDomiUnified();
        notify("Pedidos y ganancias actualizados.");
      }, true);
    }
    const gpsBtn = document.getElementById("domiOpenMapsBtn");
    if (gpsBtn && !gpsBtn.dataset.cleanBound) {
      gpsBtn.dataset.cleanBound = "1";
      gpsBtn.addEventListener("click", (e) => {
        e.preventDefault();
        e.stopImmediatePropagation();
        const firstOrd = activeOrders[0];
        const dest = (firstOrd && firstOrd.neighborhood) ? firstOrd.neighborhood + ", Risaralda, Colombia" : "Dosquebradas, Risaralda, Colombia";
        window.open("https://google.com" + encodeURIComponent(dest), "_blank");
      }, true);
    }
  }

  window.addEventListener("DOMContentLoaded", () => {
    bindToolbar();
    syncDomiUnified();
    setInterval(() => {
      bindToolbar();
      syncDomiUnified();
    }, 4000);
  });
})();
(function () {
  if (window.__yavoyDomiOnlineOffBarV1) return;
  window.__yavoyDomiOnlineOffBarV1 = true;

  let currentOnline = localStorage.getItem("yv_domi_manual_online") !== "false";

  function readDomiIdentity() {
    const wrap = document.getElementById("domiWrap");
    const txt = wrap ? (wrap.textContent || "") : "";
    const ccMatch = txt.match(/CC:\s*([0-9.\-]+)/i);
    const cedula = ccMatch ? ccMatch[1].replace(/\D/g, "") : "1236439307";
    const nameEl = wrap ? wrap.querySelector("h2, h3, strong") : null;
    const name = (nameEl && !/panel domiciliario|entregas hoy/i.test(nameEl.textContent || ""))
      ? (nameEl.textContent || "").trim()
      : "jackson";
    return { cedula, name };
  }

  function paintBar() { domiOnline = Boolean(currentOnline); window.__yvDomiOnline = Boolean(currentOnline);
    document.getElementById("domiPresenceToggleBtn")?.remove();
    const bar = document.getElementById("yvDomiPresenceBar");
    if (!bar) return;
    const onBtn = bar.querySelector("#yvDomiGoOnlineBtn");
    const offBtn = bar.querySelector("#yvDomiGoOfflineBtn");
    const badge = bar.querySelector("#yvDomiStateBadge");

    if (badge) {
      badge.textContent = currentOnline ? "En línea" : "Fuera de línea (OFF)";
      badge.style.background = currentOnline ? "#dcfce7" : "#fee2e2";
      badge.style.color = currentOnline ? "#166534" : "#991b1b";
    }
    if (onBtn) {
      onBtn.disabled = false; onBtn.style.cursor = "pointer";
      onBtn.style.opacity = "1";
    }
    if (offBtn) {
      offBtn.disabled = false; offBtn.style.cursor = "pointer";
      offBtn.style.opacity = "1";
    }

    const wrap = document.getElementById("domiWrap");
    if (wrap) {
      wrap.querySelectorAll("span, div, p").forEach((el) => {
        if (el.id === "yvDomiStateBadge" || el.children.length > 0) return;
        const t = (el.textContent || "").trim();
        if (/^(en l[ií]nea|desconectado|fuera de l[ií]nea.*)$/i.test(t)) {
          el.textContent = currentOnline ? "En línea" : "Desconectado";
        }
      });
    }
  }

  function hasActiveDeliveryNow() {
    const wrap = document.getElementById("domiWrap");
    if (!wrap) return false;
    const txt = (wrap.textContent || "").toLowerCase();
    return txt.includes("entrega en curso") && !txt.includes("sin entrega");
  }

  async function setPresence(online) {
    const goingOff = !online;
    const inRoute = goingOff && hasActiveDeliveryNow();

    if (goingOff) {
      const msg = inRoute
        ? "Si sales de línea ahora, pausas tu racha de envíos del turno. Puedes terminar tu entrega actual sin problema y después quedas en OFF. ¿Deseas salir?"
        : "Si sales de línea ahora, pausas tu racha de envíos del turno. Cuando quieras vuelves a conectarte. ¿Deseas salir?";
      if (!confirm(msg)) return;
    }

    const id = readDomiIdentity();
    const res = await fetch("/api/domi/presence", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        cedula: id.cedula,
        name: id.name,
        online: Boolean(online),
        keepCurrentDelivery: inRoute
      })
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok && data.ok) {
      currentOnline = (typeof data.courier?.online === "boolean" && !inRoute) ? data.courier.online : Boolean(online); localStorage.setItem("yv_domi_manual_online", String(currentOnline));
      window.__yvDomiOnline = currentOnline;
      paintBar();
      if (typeof showToast === "function") {
        if (currentOnline) {
          showToast("Ahora estás En línea.");
        } else if (inRoute) {
          showToast("Modo OFF programado: termina tu entrega actual y quedas fuera de línea.");
        } else {
          showToast("Saliste de línea (OFF).");
        }
      }
    }
  }

  async function syncPresence() {
    const wrap = document.getElementById("domiWrap");
    if (!wrap || getComputedStyle(wrap).display === "none") return;

    if (!document.getElementById("yvDomiPresenceBar")) {
      const bar = document.createElement("div");
      bar.id = "yvDomiPresenceBar";
      bar.style.cssText = "display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin:10px 0 12px;padding:10px 12px;border-radius:12px;background:#f8fafc;border:1px solid #cbd5e1;";
      bar.innerHTML =
        '<span id="yvDomiStateBadge" style="padding:4px 10px;border-radius:999px;font-size:12px;font-weight:800;">Fuera de línea (OFF)</span>' +
        '<button id="yvDomiGoOnlineBtn" type="button" style="padding:7px 12px;border:none;border-radius:10px;background:#16a34a;color:#fff;font-size:12px;font-weight:700;cursor:pointer;">Ponerse En línea</button>' +
        '<button id="yvDomiGoOfflineBtn" type="button" style="padding:7px 12px;border:none;border-radius:10px;background:#dc2626;color:#fff;font-size:12px;font-weight:700;cursor:pointer;">Salir de línea (OFF)</button>';
      wrap.insertBefore(bar, wrap.children[1] || wrap.firstChild);

      bar.querySelector("#yvDomiGoOnlineBtn").addEventListener("click", () => setPresence(true));
      bar.querySelector("#yvDomiGoOfflineBtn").addEventListener("click", () => setPresence(false));
    }

    try {
      const res = await fetch("/api/domi/presence", { cache: "no-store" });
      const data = await res.json().catch(() => ({}));
      const id = readDomiIdentity();
      const me = (data.couriers || []).find(
        (c) => (id.cedula && String(c.cedula || "").replace(/\D/g, "") === id.cedula) ||
               (firstW && String(c.name || "").toLowerCase().includes(firstW))
      );
      if (me) {
        const _man = localStorage.getItem("yv_domi_manual_online"); currentOnline = (_man === "true" || _man === "false") ? (_man === "true") : (me.online === true);
        window.__yvDomiOnline = currentOnline;
      }
    } catch (_) {}
    paintBar();
  }

  window.addEventListener("DOMContentLoaded", () => {
    syncPresence();
    setInterval(syncPresence, 4000);
  });
})();

(function () {
  if (window.__yvTakeAtStoreClick) return;
  window.__yvTakeAtStoreClick = true;
  document.addEventListener("click", (e) => {
    const el = e.target && e.target.closest ? e.target.closest("#domiWrap button, #domiWrap span") : null;
    if (!el) return;
    const card = el.closest("div")?.parentElement;
    const txt = card ? (card.textContent || "") : "";
    const m = txt.match(/YV-[A-Za-z0-9-]+/);
    if (m && /entrega en curso|estoy en tienda|tomar pedido/i.test(el.textContent || "") && typeof window.selectDomiOrder === "function") {
      window.selectDomiOrder(m[0]);
    }
  });
})();


(function () {
  if (window.__yvForceTakeOrderV2) return;
  window.__yvForceTakeOrderV2 = true;

  function unlockAvailableButtons() {
    const wrap = document.getElementById("domiWrap");
    if (!wrap) return;
    wrap.querySelectorAll("button").forEach((b) => {
      const txt = (b.textContent || "").trim();
      if (/^(entrega en curso|estoy en tienda.*|tomar pedido)$/i.test(txt)) {
        b.disabled = false;
        b.style.pointerEvents = "auto";
        b.style.cursor = "pointer";
        b.textContent = "Estoy en tienda · Tomar pedido";
      }
    });
  }

  document.addEventListener("click", async (e) => {
    const btn = e.target && e.target.closest ? e.target.closest("#domiWrap button") : null;
    if (!btn) return;
    if (!/estoy en tienda|tomar pedido/i.test(btn.textContent || "")) return;

    e.preventDefault();
    e.stopPropagation();
    if (e.stopImmediatePropagation) e.stopImmediatePropagation();

    const card = btn.closest("div")?.parentElement;
    const match = (card ? card.textContent : "").match(/YV-[A-Za-z0-9-]+/);
    if (!match) return;
    const orderId = match[0];

    const wrapTxt = (document.getElementById("domiWrap")?.textContent || "");
    const ccMatch = wrapTxt.match(/CC:s*([0-9.-]+)/i);
    const cedula = ccMatch ? ccMatch[1].replace(/D/g, "") : "1236439307";

    btn.disabled = true;
    btn.textContent = "Asignando...";
    try {
      let ok = false;
      let errMsg = "";
      for (const ep of ["/api/domi/select", "/api/domi/take", "/api/domicilios/assign"]) {
        const res = await fetch(ep, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ orderId, cedula, courierName: "Jackson Orozco", atStore: true })
        });
        if (res.status === 404) continue;
        const data = await res.json().catch(() => ({}));
        if (res.ok && data.ok !== false) {
          ok = true;
          break;
        }
        errMsg = data.error || ("HTTP " + res.status);
      }
      if (typeof showToast === "function") {
        showToast(ok ? ("Pedido " + orderId + " asignado en tienda.") : (errMsg || "No se pudo asignar el pedido."));
      } else {
        alert(ok ? ("Pedido " + orderId + " asignado en tienda.") : (errMsg || "No se pudo asignar el pedido."));
      }
    } finally {
      btn.disabled = false;
      unlockAvailableButtons();
    }
  }, true);

  window.addEventListener("DOMContentLoaded", () => {
    unlockAvailableButtons();
    
  });
})();
