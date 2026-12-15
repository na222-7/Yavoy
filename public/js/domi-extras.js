(function () {
  if (window.__yavoyDomiExtras) return;
  window.__yavoyDomiExtras = true;

  const cop = (n) => "$" + Number(n || 0).toLocaleString("es-CO");
  const getCc = () => (document.getElementById("domiCedulaDisplay")?.textContent || "").replace(/\D/g, "");
  const getName = () => (document.getElementById("domiNameDisplay")?.textContent || "").trim().toLowerCase();
  const notify = (t) => (typeof showToast === "function" ? showToast(t) : alert(t));

  let waitKey = "";
  let waitStartMs = 0;

  function ensureRainButton() {
    const actions = document.querySelector("#domiWrap .action-group");
    if (!actions || document.getElementById("domiRainReportBtn")) return;
    const btn = document.createElement("button");
    btn.id = "domiRainReportBtn";
    btn.type = "button";
    btn.className = "act-btn";
    btn.textContent = "Llueve aquí";
    btn.addEventListener("click", () => {
      if (!navigator.geolocation) {
        notify("Tu navegador no soporta GPS.");
        return;
      }
      btn.disabled = true;
      navigator.geolocation.getCurrentPosition(
        async (pos) => {
          try {
            const res = await fetch("/api/domi/rain-report", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                cedula: getCc(),
                lat: pos.coords.latitude,
                lng: pos.coords.longitude
              })
            });
            const data = await res.json().catch(() => ({}));
            if (res.ok && data.ok) {
              notify(
                data.active
                  ? "Lluvia confirmada en tu zona (+$1.500 activo por 45 min)."
                  : "Reporte guardado (" + data.confirmations + "/2 para activar recargo)."
              );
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

  async function renderExtras() {
    const panel = document.getElementById("domiWrap");
    if (!panel || getComputedStyle(panel).display === "none") return;
    ensureRainButton();

    try {
      const [resCfg, resList] = await Promise.all([
        fetch("/api/admin/commission", { cache: "no-store" }),
        fetch("/api/domicilios", { cache: "no-store" })
      ]);
      const cfg = (await resCfg.json().catch(() => ({}))).config || { enabled: true, feePerDelivery: 1000 };
      const raw = await resList.json().catch(() => []);
      const orders = (Array.isArray(raw) ? raw : []).filter(
        (d) => !d.cancelled && String(d.dispatchStatus || "").toLowerCase() !== "cancelled"
      );

      const cc = getCc();
      const myName = getName();
      const isMine = (d) =>
        (cc && String(d.courierId || "").replace(/\D/g, "") === cc) ||
        (myName && String(d.courierName || "").toLowerCase() === myName);

      const active = orders.find(
        (d) => isMine(d) && !String(d.dispatchStatus || "").toLowerCase().includes("entregado")
      );

      const routeCard = document.querySelector("#domiActiveCard .route-card");
      if (routeCard && active) {
        let info = document.getElementById("domiDoorBox");
        if (!info) {
          info = document.createElement("div");
          info.id = "domiDoorBox";
          info.style.cssText = "margin:8px 0;padding:8px 10px;border-radius:10px;background:#f8fafc;border:1px solid #e2e8f0;font-size:12.5px;line-height:1.45;";
          routeCard.insertBefore(info, routeCard.children[2] || null);
        }

        const isLlave = String(active.paymentMethod || active.paymentDisplay || "").toLowerCase().includes("llave");
        const doorCash = isLlave ? 0 : Number(active.orderTotal || 0) + Number(active.deliveryFee || 0);
        const stLow = String(active.dispatchStatus || "").toLowerCase();
        const isWaiting = stLow.includes("recog") || stLow.includes("llegando");
        const currentKey = active.orderId + ":" + (stLow.includes("llegando") ? "llegando" : "recogiendo");

        if (isWaiting) {
          if (waitKey !== currentKey) {
            waitKey = currentKey;
            waitStartMs = Date.now();
          }
        } else {
          waitKey = "";
          waitStartMs = 0;
        }

        const waitMins = waitStartMs ? Math.floor((Date.now() - waitStartMs) / 60000) : 0;
        const extraMins = Math.max(0, waitMins - 10);
        const waitFee = extraMins * 250;
        const phone = String(active.clientPhone || "").replace(/\D/g, "");
        const waPhone = phone ? (phone.startsWith("57") ? phone : "57" + phone) : "";

        info.innerHTML =
          "<strong>" + (isLlave ? "Cobrar en puerta: $0 (pagado por Llave)" : "Cobrar en puerta (efectivo): " + cop(doorCash)) + "</strong>" +
          (isWaiting ? "<br>Espera actual: <strong>" + waitMins + " min</strong>" + (extraMins > 0 ? " (+" + cop(waitFee) + " por " + extraMins + " min extra)" : " (tolerancia 10 min)") : "") +
          (phone
            ? '<div style="display:flex;gap:8px;margin-top:6px;">' +
                '<a class="mini-btn" href="tel:' + phone + '">Llamar cliente</a>' +
                '<a class="mini-btn ok" target="_blank" rel="noopener" href="https://wa.me' + waPhone + '?text=' + encodeURIComponent("Hola, soy tu domiciliario de ¡Ya voy! con el pedido " + active.orderId + ". Ya estoy en el punto.") + '">WhatsApp</a>' +
              '</div>'
            : "");
      } else {
        waitKey = "";
        waitStartMs = 0;
      }

      const delivered = orders.filter(
        (d) => isMine(d) && String(d.dispatchStatus || "").toLowerCase().includes("entregado")
      );
      let summary = document.getElementById("domiShiftSummary");
      if (!summary) {
        summary = document.createElement("details");
        summary.id = "domiShiftSummary";
        summary.style.cssText = "margin-top:12px;padding:10px 14px;border-radius:14px;background:#fff;border:1px solid #e2e8f0;font-size:13px;";
        panel.appendChild(summary);
      }

      let cashCollected = 0;
      let netRuns = 0;
      let tipsTotal = 0;
      delivered.forEach((d) => {
        const fee = Math.max(0, Number(d.deliveryFee || 0));
        const comm = cfg.enabled && fee > 0 ? Math.min(fee, Number(cfg.feePerDelivery || 0)) : 0;
        const tip = Math.max(0, Number(d.tip || 0));
        const isLlave = String(d.paymentMethod || d.paymentDisplay || "").toLowerCase().includes("llave");
        if (!isLlave) cashCollected += Number(d.orderTotal || 0) + fee;
        netRuns += fee - comm;
        tipsTotal += tip;
      });

      summary.innerHTML =
        "<summary style=\"cursor:pointer;font-weight:700;\">Resumen del turno (" + delivered.length + " entregas) · Neto: " + cop(netRuns + tipsTotal) + "</summary>" +
        '<div style="margin-top:8px;display:grid;gap:4px;">' +
          "<div>Efectivo recaudado en puerta: <strong>" + cop(cashCollected) + "</strong></div>" +
          "<div>Neto carreras (descontando comisión Yavoy): <strong>" + cop(netRuns) + "</strong></div>" +
          "<div>Propinas voluntarias (100% tuyas): <strong>" + cop(tipsTotal) + "</strong></div>" +
        "</div>";
    } catch (_) {}
  }

  window.addEventListener("DOMContentLoaded", () => {
    renderExtras();
    setInterval(renderExtras, 4000);
  });
})();
