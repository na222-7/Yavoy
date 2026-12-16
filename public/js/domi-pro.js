(function () {
  if (window.__yavoyDomiSingleV4) return;
  window.__yavoyDomiSingleV4 = true;

  const cop = (n) => "$" + Number(n || 0).toLocaleString("es-CO");
  const getCc = () => (document.getElementById("domiCedulaDisplay")?.textContent || "").replace(/\D/g, "");
  const getName = () => (document.getElementById("domiNameDisplay")?.textContent || "").trim();
  const notify = (t) => (typeof showToast === "function" ? showToast(t) : alert(t));
  const esc = (s) => String(s || "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  let activeOrder = null;
  let commCfg = { enabled: true, feePerDelivery: 1000 };
  let busy = false;
  let waitKey = "";
  let waitStartMs = 0;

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

  window.domiSetStage = async function (orderId, status) {
    if (busy) return;
    const pinInput = document.getElementById("domiPinConfirmInput");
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
          deliveryPin: pin
        })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) return notify(data.error || "No se pudo actualizar el pedido.");
      if (status === "Entregado") {
        activeOrder = null;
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
    if (activeOrder && String(activeOrder.orderId) !== String(orderId)) {
      return notify("Primero finaliza tu entrega en curso (" + activeOrder.orderId + ").");
    }
    await window.domiSetStage(orderId, "Recogiendo");
  };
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
        (d) => isMine(d) && String(d.dispatchStatus || "").toLowerCase().includes("entregado")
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
      activeOrder = openOrders.find((d) => isMine(d)) || null;
      const available = openOrders.filter(
        (d) => (!activeOrder || String(d.orderId) !== String(activeOrder.orderId)) && (isUnassigned(d) || !isMine(d))
      );

      if (document.getElementById("domiDoneKpi")) document.getElementById("domiDoneKpi").textContent = String(delivered.length);
      if (document.getElementById("domiEarnKpi")) document.getElementById("domiEarnKpi").textContent = cop(netRuns + tipsTotal);
      if (document.getElementById("domiActiveKpi")) document.getElementById("domiActiveKpi").textContent = activeOrder ? "1" : "0";
      if (document.getElementById("domiAvailKpi")) document.getElementById("domiAvailKpi").textContent = String(available.length);
      if (document.getElementById("domiAvailCount")) document.getElementById("domiAvailCount").textContent = String(available.length);

      const availBox = document.getElementById("domiAvailList");
      if (availBox) {
        availBox.innerHTML = !available.length
          ? '<p style="font-size:13px;color:var(--muted);padding:6px 0;">No hay otros pedidos libres en este momento.</p>'
          : available.map((o) => {
              const pay = netForCourier(o);
              return '<div class="order-item">' +
                '<div class="order-top"><span class="order-client">' + esc(o.orderId) + ' · ' + esc(o.neighborhood || "Sin dirección") + '</span><span class="status-pill st-ruta">Neto ' + cop(pay.totalEarn) + '</span></div>' +
                '<div class="order-meta"><span>Tienda: ' + esc(o.storeName || o.storeId) + '</span><strong>Pedido: ' + cop(o.orderTotal) + '</strong></div>' +
                '<div class="order-actions"><button class="mini-btn ok" type="button" onclick="selectDomiOrder(\'' + esc(o.orderId) + '\')">' + (activeOrder ? "Entrega en curso" : "Tomar ruta") + '</button></div>' +
              '</div>';
            }).join("");
      }
      const card = document.getElementById("domiActiveCard");
      const elStep = document.getElementById("domiStepTag");
      if (card) {
        if (!activeOrder) {
          waitKey = "";
          waitStartMs = 0;
          if (elStep) elStep.textContent = "Sin entrega";
          card.innerHTML = '<p style="font-size:13px;color:var(--muted);padding:6px 0;">No tienes una entrega activa. Toma un pedido disponible para iniciar ruta.</p>';
        } else {
          const pay = netForCourier(activeOrder);
          const pct = stageProgress(activeOrder.dispatchStatus);
          const curSt = String(activeOrder.dispatchStatus || "").toLowerCase();
          const isLlave = String(activeOrder.paymentMethod || activeOrder.paymentDisplay || "").toLowerCase().includes("llave");
          const doorCash = isLlave ? 0 : Number(activeOrder.orderTotal || 0) + pay.gross;
          const isWaiting = curSt.includes("recog") || curSt.includes("llegando");
          const nextKey = activeOrder.orderId + ":" + (curSt.includes("llegando") ? "llegando" : "recogiendo");
          if (isWaiting) {
            if (waitKey !== nextKey) { waitKey = nextKey; waitStartMs = Date.now(); }
          } else {
            waitKey = "";
            waitStartMs = 0;
          }
          const waitMins = waitStartMs ? Math.floor((Date.now() - waitStartMs) / 60000) : 0;
          const extraMins = Math.max(0, waitMins - 10);
          const phone = String(activeOrder.clientPhone || "").replace(/\D/g, "");
          const waPhone = phone ? (phone.startsWith("57") ? phone : "57" + phone) : "";
          const waHref = "https://" + "wa.me/" + waPhone + "?text=" + encodeURIComponent("Hola, soy tu domiciliario de ¡Ya voy! con el pedido " + activeOrder.orderId + ".");
          const prevPin = document.getElementById("domiPinConfirmInput")?.value || "";
          if (elStep) elStep.textContent = "Pedido " + activeOrder.orderId;

          card.innerHTML = window.renderYavoyDomiActiveCard(activeOrder, { esc, cop, pay, pct, curSt, isLlave, doorCash, phone, waHref, prevPin });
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
        "<div>Neto carreras (descontando comisión Yavoy): <strong>" + cop(netRuns) + "</strong></div>" +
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
        const dest = (activeOrder && activeOrder.neighborhood) ? activeOrder.neighborhood + ", Risaralda, Colombia" : "Dosquebradas, Risaralda, Colombia";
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
        (d) => isMine(d) && String(d.dispatchStatus || "").toLowerCase().includes("entregado")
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
      activeOrder = openOrders.find((d) => isMine(d)) || null;
      const available = openOrders.filter(
        (d) => (!activeOrder || String(d.orderId) !== String(activeOrder.orderId)) && (isUnassigned(d) || !isMine(d))
      );

      if (document.getElementById("domiDoneKpi")) document.getElementById("domiDoneKpi").textContent = String(delivered.length);
      if (document.getElementById("domiEarnKpi")) document.getElementById("domiEarnKpi").textContent = cop(netRuns + tipsTotal);
      if (document.getElementById("domiActiveKpi")) document.getElementById("domiActiveKpi").textContent = activeOrder ? "1" : "0";
      if (document.getElementById("domiAvailKpi")) document.getElementById("domiAvailKpi").textContent = String(available.length);
      if (document.getElementById("domiAvailCount")) document.getElementById("domiAvailCount").textContent = String(available.length);

      const availBox = document.getElementById("domiAvailList");
      if (availBox) {
        availBox.innerHTML = !available.length
          ? '<p style="font-size:13px;color:var(--muted);padding:6px 0;">No hay otros pedidos libres en este momento.</p>'
          : available.map((o) => {
              const pay = netForCourier(o);
              return '<div class="order-item">' +
                '<div class="order-top"><span class="order-client">' + esc(o.orderId) + ' · ' + esc(o.neighborhood || "Sin dirección") + '</span><span class="status-pill st-ruta">Neto ' + cop(pay.totalEarn) + '</span></div>' +
                '<div class="order-meta"><span>Tienda: ' + esc(o.storeName || o.storeId) + '</span><strong>Pedido: ' + cop(o.orderTotal) + '</strong></div>' +
                '<div class="order-actions"><button class="mini-btn ok" type="button" onclick="selectDomiOrder(\'' + esc(o.orderId) + '\')">' + (activeOrder ? "Entrega en curso" : "Tomar ruta") + '</button></div>' +
              '</div>';
            }).join("");
      }
