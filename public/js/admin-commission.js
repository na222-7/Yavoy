(function () {
  if (window.__yavoyAdminComm) return;
  window.__yavoyAdminComm = true;

  const cop = (n) => "$" + Number(n || 0).toLocaleString("es-CO") + " COP";
  let cfg = { enabled: true, feePerDelivery: 1000 };

  function getCardByLabel(text) {
    const all = Array.from(document.querySelectorAll("div, section, article"));
    return all.find((el) => {
      if (el.children.length < 2 || el.children.length > 4) return false;
      const first = (el.firstElementChild?.textContent || "").trim().toLowerCase();
      return first.includes(text);
    }) || null;
  }

  async function refreshAdminKpis() {
    try {
      const [resCfg, resDom] = await Promise.all([
        fetch("/api/admin/commission", { cache: "no-store" }),
        fetch("/api/domicilios", { cache: "no-store" })
      ]);
      const cfgJson = await resCfg.json().catch(() => ({}));
      if (cfgJson.ok && cfgJson.config) cfg = cfgJson.config;

      const raw = await resDom.json().catch(() => []);
      const orders = (Array.isArray(raw) ? raw : []).filter(
        (d) => !d.cancelled && String(d.dispatchStatus || "").toLowerCase() !== "cancelled"
      );

      const totalDomi = orders.reduce((s, d) => s + Number(d.deliveryFee || 0), 0);
      const totalComm = orders.reduce((s, d) => {
        const fee = Math.max(0, Number(d.deliveryFee || 0));
        if (!cfg.enabled || fee <= 0) return s;
        return s + Math.min(fee, Number(cfg.feePerDelivery || 0));
      }, 0);
      const equivPct = totalDomi > 0 ? ((totalComm / totalDomi) * 100).toFixed(2) : "0.00";

      const inRoute = orders.filter((d) => {
        const st = String(d.dispatchStatus || "").toLowerCase();
        return !st.includes("entregado");
      }).length;

      const unassigned = orders.filter((d) => {
        const c = String(d.courierName || "").toLowerCase();
        return !c || c.includes("por asignar") || c.includes("asignado");
      }).length;

      const commCard = getCardByLabel("comisión gerencia") || getCardByLabel("comision gerencia");
      if (commCard) {
        const label = commCard.firstElementChild;
        const val = commCard.children[1];
        if (label) {
          label.textContent = cfg.enabled
            ? `Comisión Gerencia (${equivPct}% · $${Number(cfg.feePerDelivery).toLocaleString("es-CO")}/domi)`
            : "Comisión Gerencia (Desactivada)";
        }
        if (val) val.textContent = cop(totalComm);
        if (!commCard.dataset.boundComm) {
          commCard.dataset.boundComm = "1";
          commCard.style.cursor = "pointer";
          commCard.title = "Clic para activar/desactivar o cambiar el valor fijo por domicilio";
          commCard.addEventListener("click", async () => {
            const input = prompt(
              "Valor fijo por domicilio en COP (escribe 0 para desactivar):",
              String(cfg.enabled ? cfg.feePerDelivery : 0)
            );
            if (input === null) return;
            const amount = Math.max(0, Number(String(input).replace(/\D/g, "") || 0));
            await fetch("/api/admin/commission", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ enabled: amount > 0, feePerDelivery: amount || 1000 })
            });
            refreshAdminKpis();
          });
        }
      }

      const domCard = getCardByLabel("total domicilios hoy");
      if (domCard && domCard.children[1]) domCard.children[1].textContent = cop(totalDomi);

      const regCard = getCardByLabel("pedidos registrados");
      if (regCard && regCard.children[1]) regCard.children[1].textContent = String(orders.length);

      const routeCard = getCardByLabel("en tienda / en ruta");
      if (routeCard && routeCard.children[1]) routeCard.children[1].textContent = String(inRoute);

      const freeCard = getCardByLabel("por asignar");
      if (freeCard && freeCard.children[1]) freeCard.children[1].textContent = String(unassigned);
    } catch (_) {}
  }

  window.addEventListener("DOMContentLoaded", () => {
    refreshAdminKpis();
    setInterval(refreshAdminKpis, 4000);
    document.querySelectorAll("button").forEach((b) => {
      if ((b.textContent || "").trim().toLowerCase() === "sincronizar") {
        b.addEventListener("click", refreshAdminKpis);
      }
    });
  });
})();
