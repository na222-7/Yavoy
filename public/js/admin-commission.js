(function () {
  if (window.__yavoyAdminUnified) return;
  window.__yavoyAdminUnified = true;

  // Bloquear descargas .csv heredadas
  const origAnchorClick = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function () {
    const dl = String(this.getAttribute("download") || this.download || "").toLowerCase();
    const href = String(this.getAttribute("href") || this.href || "").toLowerCase();
    if (dl.endsWith(".csv") || href.startsWith("data:text/csv") || dl.includes("liquidacion_yavoy") || dl.includes("desactivado_csv")) {
      return;
    }
    return origAnchorClick.apply(this, arguments);
  };

  // Un solo clic para Exportar PDF sin clonar botones
  let pdfBusy = false;
  document.addEventListener("click", function (e) {
    const btn = e.target && e.target.closest ? e.target.closest("button, a") : null;
    if (!btn) return;
    const label = (btn.textContent || "").trim().toLowerCase();
    if (label === "exportar csv" || label === "exportar pdf") {
      e.preventDefault();
      e.stopPropagation();
      if (e.stopImmediatePropagation) e.stopImmediatePropagation();
      btn.textContent = "Exportar PDF";
      if (pdfBusy) return;
      pdfBusy = true;
      setTimeout(() => { pdfBusy = false; }, 1200);
      window.open("/api/admin/liquidacion.pdf?t=" + Date.now(), "_blank");
    }
  }, true);

  const cop = (n) => "$" + Number(n || 0).toLocaleString("es-CO") + " COP";
  const copShort = (n) => "$" + Number(n || 0).toLocaleString("es-CO");

  function repairTextNodes() {
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    let node;
    while ((node = walker.nextNode())) {
      const t = node.nodeValue;
      if (t && (t.includes("Ã") || t.includes("Â"))) {
        node.nodeValue = t
          .replace(/Ã¡/g, "á").replace(/Ã©/g, "é").replace(/Ã­/g, "í")
          .replace(/Ã³/g, "ó").replace(/Ãº/g, "ú").replace(/Ã±/g, "ñ")
          .replace(/Â·/g, "·").replace(/Â/g, "");
      }
    }
  }

  function findCard(needle) {
    return Array.from(document.querySelectorAll("div, section, article")).find((el) => {
      if (el.children.length < 2 || el.children.length > 4) return false;
      const head = (el.firstElementChild?.textContent || "").trim().toLowerCase();
      return head.includes(needle);
    }) || null;
  }

  let cfg = { enabled: true, feePerDelivery: 1000 };

  async function renderAdminState() { window.__yvAllowKpiWrite = true;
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
        return !cfg.enabled || fee <= 0 ? s : s + Math.min(fee, Number(cfg.feePerDelivery || 0));
      }, 0);
      const equivPct = totalDomi > 0 ? ((totalComm / totalDomi) * 100).toFixed(2) : "0.00";
      const inRoute = orders.filter((d) => !String(d.dispatchStatus || "").toLowerCase().includes("entregado")).length;
      const unassigned = orders.filter((d) => {
        const c = String(d.courierName || "").toLowerCase();
        return !c || c.includes("por asignar") || c.includes("asignado");
      }).length;

      const commCard = findCard("comisión gerencia") || findCard("comision gerencia");
      if (commCard) {
        const nextTitle = cfg.enabled
          ? `Comisión Gerencia (${equivPct}% · $${Number(cfg.feePerDelivery).toLocaleString("es-CO")}/domi)`
          : "Comisión Gerencia (Desactivada)";
        const nextVal = cop(totalComm);
        if (commCard.firstElementChild && commCard.firstElementChild.textContent !== nextTitle) {
          commCard.firstElementChild.textContent = nextTitle;
        }
        if (commCard.children[1] && commCard.children[1].textContent !== nextVal) {
          commCard.children[1].textContent = nextVal;
        }
        if (!commCard.dataset.cfgBound) {
          commCard.dataset.cfgBound = "1";
          commCard.style.cursor = "pointer";
          commCard.title = "Clic para cambiar el valor fijo por domicilio (0 desactiva)";
          commCard.addEventListener("click", async () => {
            const val = prompt("Comisión fija por domicilio en COP (0 para desactivar):", String(cfg.enabled ? cfg.feePerDelivery : 0));
            if (val === null) return;
            const num = Math.max(0, Number(String(val).replace(/\D/g, "") || 0));
            await fetch("/api/admin/commission", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ enabled: num > 0, feePerDelivery: num || 1000 })
            });
            renderAdminState();
          });
        }
      }

      const setCard = (needle, value) => {
        const c = findCard(needle);
        if (c && c.children[1] && c.children[1].textContent !== value) {
          c.children[1].textContent = value;
        }
      };
      setCard("total domicilios hoy", cop(totalDomi));
      setCard("pedidos registrados", String(orders.length));
      setCard("en tienda / en ruta", String(inRoute));
      setCard("por asignar", String(unassigned));

      document.querySelectorAll("button").forEach((b) => {
        if ((b.textContent || "").trim().toLowerCase() === "exportar csv") {
          b.textContent = "Exportar PDF";
        }
      });

      const thComm = Array.from(document.querySelectorAll("th")).find((th) =>
        /comisi[oó]n/i.test(th.textContent || "")
      );
      if (thComm) {
        thComm.textContent = "COMISIÓN (% equiv.)";
        const tbody = thComm.closest("table")?.querySelector("tbody");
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
      }

      repairTextNodes(); } finally { window.__yvAllowKpiWrite = false; } try {} catch (_) {}
  }

  window.addEventListener("DOMContentLoaded", () => {
    renderAdminState();
    setInterval(renderAdminState, 4000);
  });
})();


(function () {
  if (window.__yavoyLockKpis) return;
  window.__yavoyLockKpis = true;

  const lockedValues = new WeakMap();
  const desc = Object.getOwnPropertyDescriptor(Node.prototype, 'textContent');

  if (desc && desc.set && desc.get) {
    Object.defineProperty(Node.prototype, 'textContent', {
      configurable: true,
      get: function () {
        return desc.get.call(this);
      },
      set: function (val) {
        if (this.nodeType === 1 && this.dataset && this.dataset.yvLock === '1' && !window.__yvAllowKpiWrite) {
          return;
        }
        let cleanVal = val;
        if (typeof cleanVal === 'string' && (cleanVal.includes('Ã') || cleanVal.includes('Â'))) {
          cleanVal = cleanVal
            .replace(/Ã¡/g, 'á').replace(/Ã©/g, 'é').replace(/Ã­/g, 'í')
            .replace(/Ã³/g, 'ó').replace(/Ãº/g, 'ú').replace(/Ã±/g, 'ñ')
            .replace(/Â·/g, '·').replace(/Â/g, '');
        }
        lockedValues.set(this, cleanVal);
        return desc.set.call(this, cleanVal);
      }
    });
  }

  function tagCards() {
    const needles = ['comisión gerencia', 'comision gerencia', 'total domicilios hoy', 'pedidos registrados', 'en tienda / en ruta', 'por asignar'];
    document.querySelectorAll('div, section, article').forEach((el) => {
      if (el.children.length < 2 || el.children.length > 4) return;
      const head = (el.firstElementChild?.textContent || '').trim().toLowerCase();
      if (needles.some((n) => head.includes(n))) {
        el.firstElementChild.dataset.yvLock = '1';
        el.children[1].dataset.yvLock = '1';
      }
    });
  }

  const origFetch = window.fetch;
  window.fetch = function () {
    return origFetch.apply(this, arguments).then((res) => {
      setTimeout(() => {
        window.__yvAllowKpiWrite = true;
        tagCards();
        window.__yvAllowKpiWrite = false;
      }, 0);
      return res;
    });
  };

  setInterval(() => {
    window.__yvAllowKpiWrite = true;
    tagCards();
    window.__yvAllowKpiWrite = false;
  }, 500);
})();
