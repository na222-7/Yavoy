(function () {
  if (window.__yavoyDomiPro) return;
  window.__yavoyDomiPro = true;

  const cop = (n) => "$" + Number(n || 0).toLocaleString("es-CO");
  const getCc = () => (document.getElementById("domiCedulaDisplay")?.textContent || "").replace(/\D/g, "");
  const getName = () => (document.getElementById("domiNameDisplay")?.textContent || "").trim();
  const msg = (t) => (typeof showToast === "function" ? showToast(t) : alert(t));

  let activeOrder = null;

  window.domiSetStage = async function (orderId, status) {
    const pin = status === "Entregado" ? (document.getElementById("domiPinConfirmInput")?.value || "").trim() : "";
    if (status === "Entregado" && pin.length !== 4) {
      msg("Escribe el PIN de 4 dígitos que te da el cliente.");
      return;
    }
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
      msg(data.error || "No se pudo actualizar el pedido");
      return;
    }
    msg(status === "Entregado" ? `Entrega ${orderId} confirmada` : `Pedido ${orderId} -> ${status}`);
    if (status === "Entregado") activeOrder = null;
    syncDomiPro();
  };

  window.selectDomiOrder = function (orderId) {
    fetch("/api/domicilios", { cache: "no-store" })
      .then((r) => r.json())
      .then((list) => {
        const found = (Array.isArray(list) ? list : []).find((o) => String(o.orderId) === String(orderId));
        if (!found) return;
        activeOrder = found;
        window.domiSetStage(found.orderId, "Recogiendo");
      })
      .catch(() => {});
  };

  async function syncDomiPro() {
    const panel = document.getElementById("domiWrap");
    if (!panel || panel.style.display === "none") return;
    const cc = getCc();
    const myName = getName().toLowerCase();

    const res = await fetch("/api/domicilios", { cache: "no-store" });
    const list = (await res.json().catch(() => [])).filter((d) => !d.cancelled);

    const isMine = (d) =>
      (cc && String(d.courierId || "").replace(/\D/g, "") === cc) ||
      (myName && String(d.courierName || "").toLowerCase() === myName);

    const delivered = list.filter((d) => isMine(d) && String(d.dispatchStatus || "").toLowerCase() === "entregado");
    const earn = delivered.reduce((sum, d) => sum + Number(d.deliveryFee || 0), 0);
    const pending = list.filter((d) => String(d.dispatchStatus || "").toLowerCase() !== "entregado");

    if (!activeOrder) {
      activeOrder = pending.find((d) => isMine(d)) || null;
    } else {
      activeOrder = pending.find((d) => String(d.orderId) === String(activeOrder.orderId)) || null;
    }

    if (document.getElementById("domiDoneKpi")) document.getElementById("domiDoneKpi").textContent = String(delivered.length);
    if (document.getElementById("domiEarnKpi")) document.getElementById("domiEarnKpi").textContent = cop(earn);
    if (document.getElementById("domiActiveKpi")) document.getElementById("domiActiveKpi").textContent = activeOrder ? "1" : "0";
    if (document.getElementById("domiAvailKpi")) document.getElementById("domiAvailKpi").textContent = String(pending.length);
    if (document.getElementById("domiAvailCount")) document.getElementById("domiAvailCount").textContent = String(pending.length);

    const card = document.getElementById("domiActiveCard");
    if (card && activeOrder) {
      document.getElementById("domiStepTag").textContent = `Pedido ${activeOrder.orderId}`;
      card.innerHTML = `
        <div class="route-card">
          <div class="order-top"><span class="order-client">${activeOrder.orderId} · ${activeOrder.neighborhood}</span><span class="status-pill st-llegando">${activeOrder.dispatchStatus}</span></div>
          <p style="font-size:13px;margin:6px 0 2px;"><strong>Tienda:</strong> ${activeOrder.storeName}</p>
          <p style="font-size:13px;margin:2px 0;"><strong>Ganancia domicilio:</strong> ${cop(activeOrder.deliveryFee)} · <strong>Pedido:</strong> ${cop(activeOrder.orderTotal)}</p>
          <div style="display:flex;gap:6px;flex-wrap:wrap;margin:10px 0;">
            <button class="mini-btn" type="button" onclick="domiSetStage('${activeOrder.orderId}', 'Recogiendo')">Recogiendo</button>
            <button class="mini-btn" type="button" onclick="domiSetStage('${activeOrder.orderId}', 'En ruta')">En ruta</button>
            <button class="mini-btn" type="button" onclick="domiSetStage('${activeOrder.orderId}', 'Llegando')">Llegando</button>
          </div>
          <div style="display:flex;gap:8px;align-items:center;margin-top:8px;">
            <input id="domiPinConfirmInput" type="text" inputmode="numeric" maxlength="4" placeholder="PIN 4 dígitos" style="flex:1;padding:8px 10px;border:1px solid #cbd5e1;border-radius:10px;font-size:14px;" />
            <button class="act-btn green" type="button" onclick="domiSetStage('${activeOrder.orderId}', 'Entregado')">Confirmar entrega</button>
          </div>
        </div>
      `;
    }
  }

  window.addEventListener("DOMContentLoaded", () => {
    const gpsBtn = document.getElementById("domiOpenMapsBtn");
    if (gpsBtn) {
      const cleanGps = gpsBtn.cloneNode(true);
      gpsBtn.parentNode.replaceChild(cleanGps, gpsBtn);
      cleanGps.addEventListener("click", () => {
        const dest = encodeURIComponent((activeOrder && activeOrder.neighborhood) || "Dosquebradas, Risaralda");
        window.open("https://" + "https://google.com" + dest, "_blank");
      });
    }
    setInterval(syncDomiPro, 4000);
  });
})();

