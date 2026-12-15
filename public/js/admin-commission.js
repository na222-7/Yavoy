(function () {
  if (window.__yavoyBlockCsvAnchor) return;
  window.__yavoyBlockCsvAnchor = true;
  const origClick = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function () {
    const dl = String(this.getAttribute("download") || this.download || "").toLowerCase();
    const href = String(this.getAttribute("href") || this.href || "").toLowerCase();
    if (dl.endsWith(".csv") || href.startsWith("data:text/csv") || dl.includes("liquidacion_yavoy")) {
      return;
    }
    return origClick.apply(this, arguments);
  };
})();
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
(function () {
  if (window.__yavoyAdminDispatch) return;
  window.__yavoyAdminDispatch = true;

  function findInputByPlaceholder(part) {
    return Array.from(document.querySelectorAll("input")).find((el) =>
      String(el.placeholder || "").toLowerCase().includes(part)
    ) || null;
  }

  function findFeeInput() {
    return Array.from(document.querySelectorAll("input")).find((el) => {
      const val = String(el.value || "").trim();
      const ph = String(el.placeholder || "").toLowerCase();
      return val === "5000" || ph.includes("tarifa") || ph.includes("5000");
    }) || null;
  }

  function resolveStoreId(text) {
    const clean = String(text || "").trim().toLowerCase();
    if (!clean || clean.includes("ferre")) return "tienda-ferre";
    return clean
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "");
  }

  window.addEventListener("DOMContentLoaded", () => {
    const storeInput = findInputByPlaceholder("tienda");
    const destInput = findInputByPlaceholder("centro") || findInputByPlaceholder("barrio");
    const feeInput = findFeeInput();
    const dispatchBtn = Array.from(document.querySelectorAll("button")).find(
      (b) => (b.textContent || "").trim().toLowerCase() === "despachar"
    );

    if (!destInput || !dispatchBtn) return;

    let quoteTimer = null;
    async function refreshDispatchQuote() {
      const neighborhood = destInput.value.trim();
      if (!neighborhood) return;
      const storeId = resolveStoreId(storeInput?.value);
      try {
        const res = await fetch("/api/tariff/quote", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ storeId, neighborhood })
        });
        const data = await res.json().catch(() => ({}));
        if (data.ok && data.quote && feeInput) {
          feeInput.value = String(data.quote.deliveryFee);
          feeInput.readOnly = true;
          feeInput.title = `Base $${data.quote.base} · Km $${data.quote.kmCost} · Noche $${data.quote.nightFee} · Lluvia (${data.quote.rainPoint}) $${data.quote.rainFee}`;
        }
      } catch (_) {}
    }

    destInput.addEventListener("input", () => {
      clearTimeout(quoteTimer);
      quoteTimer = setTimeout(refreshDispatchQuote, 350);
    });
    if (storeInput) {
      storeInput.addEventListener("change", refreshDispatchQuote);
    }

    const cleanBtn = dispatchBtn.cloneNode(true);
    dispatchBtn.parentNode.replaceChild(cleanBtn, dispatchBtn);
    cleanBtn.addEventListener("click", async (e) => {
      e.preventDefault();
      const storeId = resolveStoreId(storeInput?.value);
      const neighborhood = destInput.value.trim();
      if (!neighborhood) {
        alert("Escribe el barrio destino antes de despachar.");
        return;
      }

      const sendOrder = () =>
        fetch(`/api/stores/${encodeURIComponent(storeId)}/assign-delivery`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            neighborhood,
            itemsSummary: `Despacho Gerencia (${storeInput?.value?.trim() || "Tienda Ferre"})`,
            orderTotal: 0,
            dispatchStatus: "Recogiendo"
          })
        });

      cleanBtn.disabled = true;
      try {
        let res = await sendOrder();
        let data = await res.json().catch(() => ({}));
        if (!res.ok && String(data.error || "").toLowerCase().includes("jornada")) {
          await fetch(`/api/stores/${encodeURIComponent(storeId)}/open`, { method: "POST" });
          res = await sendOrder();
          data = await res.json().catch(() => ({}));
        }
        if (res.ok && data.ok) {
          destInput.value = "";
          if (feeInput) feeInput.value = String(data.delivery.deliveryFee);
          alert(`Pedido ${data.delivery.orderId} despachado · Domicilio $${Number(data.delivery.deliveryFee).toLocaleString("es-CO")} COP · PIN ${data.delivery.deliveryPin}`);
        } else {
          alert(data.error || "No se pudo despachar el pedido.");
        }
      } finally {
        cleanBtn.disabled = false;
      }
    });
  });
})();
(function () {
  if (window.__yavoyAdminDispatch) return;
  window.__yavoyAdminDispatch = true;

  function findInputByPlaceholder(part) {
    return Array.from(document.querySelectorAll("input")).find((el) =>
      String(el.placeholder || "").toLowerCase().includes(part)
    ) || null;
  }

  function findFeeInput() {
    return Array.from(document.querySelectorAll("input")).find((el) => {
      const val = String(el.value || "").trim();
      const ph = String(el.placeholder || "").toLowerCase();
      return val === "5000" || ph.includes("tarifa") || ph.includes("5000");
    }) || null;
  }

  function resolveStoreId(text) {
    const clean = String(text || "").trim().toLowerCase();
    if (!clean || clean.includes("ferre")) return "tienda-ferre";
    return clean
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "");
  }

  window.addEventListener("DOMContentLoaded", () => {
    const storeInput = findInputByPlaceholder("tienda");
    const destInput = findInputByPlaceholder("centro") || findInputByPlaceholder("barrio");
    const feeInput = findFeeInput();
    const dispatchBtn = Array.from(document.querySelectorAll("button")).find(
      (b) => (b.textContent || "").trim().toLowerCase() === "despachar"
    );

    if (!destInput || !dispatchBtn) return;

    let quoteTimer = null;
    async function refreshDispatchQuote() {
      const neighborhood = destInput.value.trim();
      if (!neighborhood) return;
      const storeId = resolveStoreId(storeInput?.value);
      try {
        const res = await fetch("/api/tariff/quote", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ storeId, neighborhood })
        });
        const data = await res.json().catch(() => ({}));
        if (data.ok && data.quote && feeInput) {
          feeInput.value = String(data.quote.deliveryFee);
          feeInput.readOnly = true;
          feeInput.title = `Base $${data.quote.base} · Km $${data.quote.kmCost} · Noche $${data.quote.nightFee} · Lluvia (${data.quote.rainPoint}) $${data.quote.rainFee}`;
        }
      } catch (_) {}
    }

    destInput.addEventListener("input", () => {
      clearTimeout(quoteTimer);
      quoteTimer = setTimeout(refreshDispatchQuote, 350);
    });
    if (storeInput) {
      storeInput.addEventListener("change", refreshDispatchQuote);
    }

    const cleanBtn = dispatchBtn.cloneNode(true);
    dispatchBtn.parentNode.replaceChild(cleanBtn, dispatchBtn);
    cleanBtn.addEventListener("click", async (e) => {
      e.preventDefault();
      const storeId = resolveStoreId(storeInput?.value);
      const neighborhood = destInput.value.trim();
      if (!neighborhood) {
        alert("Escribe el barrio destino antes de despachar.");
        return;
      }

      const sendOrder = () =>
        fetch(`/api/stores/${encodeURIComponent(storeId)}/assign-delivery`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            neighborhood,
            itemsSummary: `Despacho Gerencia (${storeInput?.value?.trim() || "Tienda Ferre"})`,
            orderTotal: 0,
            dispatchStatus: "Recogiendo"
          })
        });

      cleanBtn.disabled = true;
      try {
        let res = await sendOrder();
        let data = await res.json().catch(() => ({}));
        if (!res.ok && String(data.error || "").toLowerCase().includes("jornada")) {
          await fetch(`/api/stores/${encodeURIComponent(storeId)}/open`, { method: "POST" });
          res = await sendOrder();
          data = await res.json().catch(() => ({}));
        }
        if (res.ok && data.ok) {
          destInput.value = "";
          if (feeInput) feeInput.value = String(data.delivery.deliveryFee);
          alert(`Pedido ${data.delivery.orderId} despachado · Domicilio $${Number(data.delivery.deliveryFee).toLocaleString("es-CO")} COP · PIN ${data.delivery.deliveryPin}`);
        } else {
          alert(data.error || "No se pudo despachar el pedido.");
        }
      } finally {
        cleanBtn.disabled = false;
      }
    });
  });
})();
(function () {
  if (window.__yavoyLiqPdf) return;
  window.__yavoyLiqPdf = true;

  const cop = (n) => "$" + Number(n || 0).toLocaleString("es-CO");

  async function syncLiquidacionUi() {
    document.querySelectorAll("h1,h2,h3,h4,div,span").forEach((el) => {
      if (el.children.length === 0 && /liquidaci[oó]n de servicios \(20%\)/i.test(el.textContent || "")) {
        el.textContent = "Liquidación de Servicios";
      }
    });

    document.querySelectorAll("th").forEach((th) => {
      if (/comisi[oó]n\s*\(20%\)/i.test(th.textContent || "")) {
        th.textContent = "COMISIÓN (% equiv.)";
      }
    });

    document.querySelectorAll("button").forEach((btn) => {
      const txt = (btn.textContent || "").trim().toLowerCase();
      if (txt === "exportar csv" || (txt === "exportar pdf" && !btn.dataset.pdfBound)) {
        const clean = btn.cloneNode(true);
        clean.textContent = "Exportar PDF";
        clean.dataset.pdfBound = "1";
        btn.parentNode.replaceChild(clean, btn);
        clean.addEventListener("click", (e) => {
          e.preventDefault();
          
        });
      }
    });

    const thMatch = Array.from(document.querySelectorAll("th")).find((th) =>
      /comisi[oó]n/i.test(th.textContent || "")
    );
    const tbody = thMatch?.closest("table")?.querySelector("tbody");
    if (!tbody) return;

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

      tbody.innerHTML = orders.map((d) => {
        const fee = Math.max(0, Number(d.deliveryFee || 0));
        const comm = cfg.enabled && fee > 0 ? Math.min(fee, Number(cfg.feePerDelivery || 0)) : 0;
        const pct = fee > 0 ? ((comm / fee) * 100).toFixed(2) : "0.00";
        return `<tr>
          <td>${d.orderId || "-"}</td>
          <td>${d.storeName || d.storeId || "-"}</td>
          <td>${d.neighborhood || "-"}</td>
          <td>${d.courierName || "Por asignar"}</td>
          <td>${cop(fee)}</td>
          <td>${cop(comm)} (${pct}%)</td>
        </tr>`;
      }).join("");
    } catch (_) {}
  }

  window.addEventListener("DOMContentLoaded", () => {
    syncLiquidacionUi();
    setInterval(syncLiquidacionUi, 4000);
  });
})();


(function () {
  if (window.__yavoySinglePdfGuard) return;
  window.__yavoySinglePdfGuard = true;
  let busy = false;

  document.addEventListener("click", function (e) {
    const btn = e.target && e.target.closest ? e.target.closest("button, a") : null;
    if (!btn) return;
    const label = (btn.textContent || "").trim().toLowerCase();
    if (label !== "exportar csv" && label !== "exportar pdf") return;

    e.preventDefault();
    e.stopPropagation();
    if (e.stopImmediatePropagation) e.stopImmediatePropagation();

    btn.textContent = "Exportar PDF";
    if (busy) return;
    busy = true;
    setTimeout(() => { busy = false; }, 1500);

    const url = "/api/admin/liquidacion.pdf?t=" + Date.now();
    window.location.assign(url);
  }, true);
})();
