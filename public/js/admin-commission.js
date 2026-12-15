(function () {
  if (window.__yavoyAdminCleanV2) return;
  window.__yavoyAdminCleanV2 = true;

  const origClick = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function () {
    const dl = String(this.getAttribute("download") || this.download || "").toLowerCase();
    const href = String(this.getAttribute("href") || this.href || "").toLowerCase();
    if (dl.endsWith(".csv") || href.startsWith("data:text/csv") || dl.includes("desactivado_csv") || dl.includes("liquidacion_yavoy")) {
      return;
    }
    return origClick.apply(this, arguments);
  };

  let pdfBusy = false;
  document.addEventListener("click", function (e) {
    const target = e.target && e.target.closest ? e.target.closest("button, a") : null;
    if (!target) return;
    const label = (target.textContent || "").trim().toLowerCase();
    if (label === "exportar csv" || label === "exportar pdf") {
      e.preventDefault();
      e.stopPropagation();
      if (e.stopImmediatePropagation) e.stopImmediatePropagation();
      target.textContent = "Exportar PDF";
      if (pdfBusy) return;
      pdfBusy = true;
      setTimeout(() => { pdfBusy = false; }, 1200);
      window.open("/api/admin/liquidacion.pdf?t=" + Date.now(), "_blank");
    }
  }, true);

  const cop = (n) => "$" + Number(n || 0).toLocaleString("es-CO") + " COP";
  const copShort = (n) => "$" + Number(n || 0).toLocaleString("es-CO");

  function getCardByLabel(text) {
    return Array.from(document.querySelectorAll("div, section, article")).find((el) => {
      if (el.children.length < 2 || el.children.length > 4) return false;
      const first = (el.firstElementChild?.textContent || "").trim().toLowerCase();
      return first.includes(text);
    }) || null;
  }

  async function refreshAll() {
    try {
      const [resCfg, resDom] = await Promise.all([
        fetch("/api/admin/commission", { cache: "no-store" }),
        fetch("/api/domicilios", { cache: "no-store" })
      ]);
      const cfg = (await resCfg.json().catch(() => ({}))).config || { enabled: true, feePerDelivery: 1000 };
      const raw = await resDom.json().catch(() => []);
      const orders = (Array.isArray(raw) ? raw : []).filter(
        (d) => !d.cancelled && String(d.dispatchStatus || "").toLowerCase() !== "cancelled"
      );

      const totalDomi = orders.reduce((s, d) => s + Number(d.deliveryFee || 0), 0);
      const totalComm = orders.reduce((s, d) => {
        const fee = Math.max(0, Number(d.deliveryFee || 0));
        return !cfg.enabled || fee <= 0 ? s : s + Math.min(fee, Number(cfg.feePerDelivery || 0));
      }, 0);
      const equivPct = totalDomi > 0 ? ((totalComm / totalDomi) * 100).toFixed(2) : "0.00";
      const inRoute = orders.filter((d) => !String(d.dispatchStatus || "").toLowerCase().includes("entregado")).length;
      const unassigned = orders.filter((d) => {
        const c = String(d.courierName || "").toLowerCase();
        return !c || c.includes("por asignar") || c.includes("asignado");
      }).length;

      const commCard = getCardByLabel("comisión gerencia") || getCardByLabel("comision gerencia");
      if (commCard) {
        if (commCard.firstElementChild) {
          commCard.firstElementChild.textContent = cfg.enabled
            ? `Comisión Gerencia (${equivPct}% · $${Number(cfg.feePerDelivery).toLocaleString("es-CO")}/domi)`
            : "Comisión Gerencia (Desactivada)";
        }
        if (commCard.children[1]) commCard.children[1].textContent = cop(totalComm);
      }

      const domCard = getCardByLabel("total domicilios hoy");
      if (domCard && domCard.children[1]) domCard.children[1].textContent = cop(totalDomi);
      const regCard = getCardByLabel("pedidos registrados");
      if (regCard && regCard.children[1]) regCard.children[1].textContent = String(orders.length);
      const routeCard = getCardByLabel("en tienda / en ruta");
      if (routeCard && routeCard.children[1]) routeCard.children[1].textContent = String(inRoute);
      const freeCard = getCardByLabel("por asignar");
      if (freeCard && freeCard.children[1]) freeCard.children[1].textContent = String(unassigned);

      document.querySelectorAll("button").forEach((b) => {
        if ((b.textContent || "").trim().toLowerCase() === "exportar csv") {
          b.textContent = "Exportar PDF";
        }
      });

      const thMatch = Array.from(document.querySelectorAll("th")).find((th) =>
        /comisi[oó]n/i.test(th.textContent || "")
      );
      if (thMatch) thMatch.textContent = "COMISIÓN (% equiv.)";
      const tbody = thMatch?.closest("table")?.querySelector("tbody");
      if (tbody) {
        tbody.innerHTML = orders.map((d) => {
          const fee = Math.max(0, Number(d.deliveryFee || 0));
          const comm = cfg.enabled && fee > 0 ? Math.min(fee, Number(cfg.feePerDelivery || 0)) : 0;
          const pct = fee > 0 ? ((comm / fee) * 100).toFixed(2) : "0.00";
          return `<tr>
            <td>${d.orderId || "-"}</td>
            <td>${d.storeName || d.storeId || "-"}</td>
            <td>${d.neighborhood || "-"}</td>
            <td>${d.courierName || "Por asignar"}</td>
            <td>${copShort(fee)}</td>
            <td>${copShort(comm)} (${pct}%)</td>
          </tr>`;
        }).join("");
      }
    } catch (_) {}
  }

  window.addEventListener("DOMContentLoaded", () => {
    refreshAll();
    setInterval(refreshAll, 5000);
  });
})();
