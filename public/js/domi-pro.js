(function () {
  if (window.__yavoyDomiCleanV3) return;
  window.__yavoyDomiCleanV3 = true;

  const cop = (n) => "$" + Number(n || 0).toLocaleString("es-CO");
  const getCc = () => (document.getElementById("domiCedulaDisplay")?.textContent || "").replace(/\D/g, "");
  const getName = () => (document.getElementById("domiNameDisplay")?.textContent || "").trim();
  const notify = (t) => (typeof showToast === "function" ? showToast(t) : alert(t));
  const esc = (s) => String(s || "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  let activeOrder = null;
  let commCfg = { enabled: true, feePerDelivery: 1000 };
  let busy = false;

  window.renderDomi = function () {
    return syncDomiPanel();
  };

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
      if (!res.ok || !data.ok) {
        notify(data.error || "No se pudo actualizar el pedido.");
        return;
      }
      if (status === "Entregado") {
        activeOrder = null;
        notify("Entrega " + orderId + " confirmada y sumada a tu turno.");
      } else {
        notify("Pedido " + orderId + " actualizado a: " + status);
      }
      await syncDomiPanel();
    } finally {
      busy = false;
    }
  };

  window.selectDomiOrder = async function (orderId) {
    if (activeOrder && String(activeOrder.orderId) !== String(orderId)) {
      notify("Primero finaliza tu entrega en curso (" + activeOrder.orderId + ").");
      return;
    }
    await window.domiSetStage(orderId, "Recogiendo");
  };
  async function syncDomiPanel() {
    const panel = document.getElementById("domiWrap");
    if (!panel || getComputedStyle(panel).display === "none") return;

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

      const deliveredMine = orders.filter(
        (d) => isMine(d) && String(d.dispatchStatus || "").toLowerCase().includes("entregado")
      );
      const netTurnEarn = deliveredMine.reduce((sum, d) => sum + netForCourier(d).totalEarn, 0);
      const openOrders = orders.filter(
        (d) => !String(d.dispatchStatus || "").toLowerCase().includes("entregado")
      );

      activeOrder = openOrders.find((d) => isMine(d)) || null;
      const availableOrders = openOrders.filter(
        (d) => (!activeOrder || String(d.orderId) !== String(activeOrder.orderId)) && (isUnassigned(d) || !isMine(d))
      );

      if (document.getElementById("domiDoneKpi")) document.getElementById("domiDoneKpi").textContent = String(deliveredMine.length);
      if (document.getElementById("domiEarnKpi")) document.getElementById("domiEarnKpi").textContent = cop(netTurnEarn);
      if (document.getElementById("domiActiveKpi")) document.getElementById("domiActiveKpi").textContent = activeOrder ? "1" : "0";
      if (document.getElementById("domiAvailKpi")) document.getElementById("domiAvailKpi").textContent = String(availableOrders.length);
      if (document.getElementById("domiAvailCount")) document.getElementById("domiAvailCount").textContent = String(availableOrders.length);

      const availBox = document.getElementById("domiAvailList");
      if (availBox) {
        availBox.innerHTML = !availableOrders.length
          ? '<p style="font-size:13px;color:var(--muted);padding:6px 0;">No hay otros pedidos libres en este momento.</p>'
          : availableOrders.map((o) => {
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
          if (elStep) elStep.textContent = "Sin entrega";
          card.innerHTML = '<p style="font-size:13px;color:var(--muted);padding:6px 0;">No tienes una entrega activa. Toma un pedido disponible para iniciar ruta.</p>';
        } else {
          const pay = netForCourier(activeOrder);
          const pct = stageProgress(activeOrder.dispatchStatus);
          const curSt = String(activeOrder.dispatchStatus || "").toLowerCase();
          const prevPin = document.getElementById("domiPinConfirmInput")?.value || "";
          if (elStep) elStep.textContent = "Pedido " + activeOrder.orderId;

          card.innerHTML =
            '<div class="route-card">' +
              '<div class="order-top"><span class="order-client">' + esc(activeOrder.orderId) + ' · ' + esc(activeOrder.neighborhood || "Sin dirección") + '</span><span class="status-pill st-llegando">' + esc(activeOrder.dispatchStatus) + '</span></div>' +
              '<p style="font-size:13px;margin:6px 0 2px;"><strong>Tienda:</strong> ' + esc(activeOrder.storeName || activeOrder.storeId) + '</p>' +
              (activeOrder.itemsSummary ? '<p style="font-size:12.5px;margin:2px 0;color:#334155;"><strong>Detalle:</strong> ' + esc(activeOrder.itemsSummary) + '</p>' : '') +
              '<p style="font-size:13px;margin:2px 0;"><strong>Tu ganancia neta:</strong> ' + cop(pay.net) + (pay.tip > 0 ? ' + Propina ' + cop(pay.tip) : '') + ' · <strong>Pedido:</strong> ' + cop(activeOrder.orderTotal) + '</p>' +
              '<div style="height:6px;border-radius:999px;background:#e2e8f0;margin:10px 0 8px;overflow:hidden;"><div style="height:100%;width:' + pct + '%;background:#16a34a;border-radius:999px;transition:width .4s ease;"></div></div>' +
              '<div style="display:flex;gap:6px;flex-wrap:wrap;margin:8px 0;">' +
                '<button class="mini-btn' + (curSt.includes("recog") ? " ok" : "") + '" type="button" onclick="domiSetStage(\'' + esc(activeOrder.orderId) + '\', \'Recogiendo\')">Recogiendo</button>' +
                '<button class="mini-btn' + (curSt.includes("ruta") ? " ok" : "") + '" type="button" onclick="domiSetStage(\'' + esc(activeOrder.orderId) + '\', \'En ruta\')">En ruta</button>' +
                '<button class="mini-btn' + (curSt.includes("llegando") ? " ok" : "") + '" type="button" onclick="domiSetStage(\'' + esc(activeOrder.orderId) + '\', \'Llegando\')">Llegando</button>' +
              '</div>' +
              '<div style="display:flex;gap:8px;align-items:center;margin-top:8px;">' +
                '<input id="domiPinConfirmInput" type="text" inputmode="numeric" maxlength="4" value="' + esc(prevPin) + '" placeholder="PIN 4 dígitos del cliente" style="flex:1;padding:8px 10px;border:1px solid #cbd5e1;border-radius:10px;font-size:14px;" />' +
                '<button class="act-btn green" type="button" onclick="domiSetStage(\'' + esc(activeOrder.orderId) + '\', \'Entregado\')">Confirmar entrega</button>' +
              '</div>' +
            '</div>';
        }
      }
    } catch (_) {}
  }

  function bindDomiToolbar() {
    const refBtn = document.getElementById("domiRefreshBtn");
    if (refBtn && !refBtn.dataset.cleanBound) {
      refBtn.dataset.cleanBound = "1";
      refBtn.addEventListener("click", (e) => {
        e.preventDefault();
        e.stopImmediatePropagation();
        syncDomiPanel();
        notify("Pedidos y ganancias actualizados.");
      }, true);
    }

    const gpsBtn = document.getElementById("domiOpenMapsBtn");
    if (gpsBtn && !gpsBtn.dataset.cleanBound) {
      gpsBtn.dataset.cleanBound = "1";
      gpsBtn.addEventListener("click", (e) => {
        e.preventDefault();
        e.stopImmediatePropagation();
        const rawDest = (activeOrder && activeOrder.neighborhood) ? activeOrder.neighborhood + ", Risaralda, Colombia" : "Dosquebradas, Risaralda, Colombia";
        window.open("https://google.com" + encodeURIComponent(rawDest), "_blank");
      }, true);
    }
  }

  window.addEventListener("DOMContentLoaded", () => {
    bindDomiToolbar();
    syncDomiPanel();
    setInterval(() => {
      bindDomiToolbar();
      syncDomiPanel();
    }, 4000);
  });
})();
