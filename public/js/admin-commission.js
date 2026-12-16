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
(function () {
  if (window.__yavoyAdminRightPanelV1) return;
  window.__yavoyAdminRightPanelV1 = true;

  function findBoxByTitle(title) {
    const low = title.toLowerCase();
    return Array.from(document.querySelectorAll("div, section, article")).find((el) => {
      if (el.children.length < 2 || el.children.length > 5) return false;
      const head = (el.firstElementChild?.textContent || "").trim().toLowerCase();
      return head.includes(low);
    }) || null;
  }

  async function syncRightCards() {
    try {
      const raw = await fetch("/api/domicilios", { cache: "no-store" })
        .then((r) => r.json())
        .catch(() => []);
      const open = (Array.isArray(raw) ? raw : []).filter((d) => {
        if (d.cancelled) return false;
        const st = String(d.dispatchStatus || "").toLowerCase();
        return st !== "cancelled" && !st.includes("entregado");
      });

      const active = open[0] || null;
      const unassignedCount = open.filter((d) => {
        const c = String(d.courierName || "").trim().toLowerCase();
        return !c || c.includes("por asignar") || c === "domiciliario asignado" || c === "sin rt";
      }).length;

      // 1. Cobertura de Ruta
      const routeBox = findBoxByTitle("cobertura de ruta");
      if (routeBox) {
        const headerBadge = routeBox.firstElementChild?.querySelector("span:last-child, button:last-child");
        if (headerBadge) {
          headerBadge.textContent = active ? "En ruta (" + open.length + ")" : "En espera";
        }
        const leaves = Array.from(routeBox.querySelectorAll("span, div, button")).filter(
          (el) => el.children.length === 0
        );
        leaves.forEach((el) => {
          const t = (el.textContent || "").trim();
          if (el.dataset.yvSlot === "origin" || t === "Tienda Origen") {
            el.dataset.yvSlot = "origin";
            el.textContent = active ? (active.storeName || active.storeId || "Tienda Ferre") : "Sin tienda activa";
          } else if (el.dataset.yvSlot === "dest" || t === "Barrio Destino") {
            el.dataset.yvSlot = "dest";
            el.textContent = active ? (active.neighborhood || "Destino pendiente") : "Sin destino";
          } else if (el.dataset.yvSlot === "courier" || t === "Domiciliario") {
            el.dataset.yvSlot = "courier";
            el.textContent = active ? (active.courierName || "Por asignar") : "Disponible";
          }
        });
      }

      // 2. Estado de Flota gestionado unicamente por updateFleetPresence
      // 3. Aviso inferior con cierre en "x"
      const alertEl = Array.from(document.querySelectorAll("div, p, span")).find(
        (el) => el.children.length === 0 && /revisa [oó]rdenes pendientes|sin asignar en este momento|todas las [oó]rdenes tienen/i.test(el.textContent || "")
      );
      if (alertEl && alertEl.parentElement && alertEl.parentElement.dataset.yvDismissed !== "1") {
        alertEl.textContent = unassignedCount > 0
          ? "Tienes " + unassignedCount + (unassignedCount === 1 ? " orden sin asignar." : " órdenes sin asignar.")
          : "Todas las órdenes activas tienen domiciliario.";
        const closeBtn = Array.from(alertEl.parentElement.querySelectorAll("button, span")).find(
          (b) => (b.textContent || "").trim().toLowerCase() === "x"
        );
        if (closeBtn && !closeBtn.dataset.yvCloseBound) {
          closeBtn.dataset.yvCloseBound = "1";
          closeBtn.style.cursor = "pointer";
          closeBtn.addEventListener("click", () => {
            alertEl.parentElement.dataset.yvDismissed = "1";
            alertEl.parentElement.style.display = "none";
          });
        }
      }
    } catch (_) {}
  }

  window.addEventListener("DOMContentLoaded", () => {
    syncRightCards();
    setInterval(syncRightCards, 4000);
  });
})();
(function () {
  if (window.__yavoyAdminRouteMapsV1) return;
  window.__yavoyAdminRouteMapsV1 = true;

  function openMapsForSlot(slot, text) {
    const clean = String(text || "").trim();
    if (!clean || /^(sin tienda activa|sin destino|disponible|destino pendiente)$/i.test(clean)) return;

    const base = "https://" + "https://google.com" + "/maps/";
    let url = base + "search/?api=1&query=" + encodeURIComponent(clean + ", Risaralda, Colombia");

    if (slot === "courier") {
      const origin = (document.querySelector('[data-yv-slot="origin"]')?.textContent || "").trim();
      const dest = (document.querySelector('[data-yv-slot="dest"]')?.textContent || "").trim();
      if (origin && dest && !/^sin /i.test(origin) && !/^sin /i.test(dest)) {
        url = base + "dir/?api=1&origin=" + encodeURIComponent(origin + ", Dosquebradas, Risaralda") +
          "&destination=" + encodeURIComponent(dest + ", Risaralda, Colombia");
      }
    }
    window.open(url, "_blank", "noopener");
  }

  document.addEventListener("click", (e) => {
    const el = e.target && e.target.closest ? e.target.closest("[data-yv-slot]") : null;
    if (!el) return;
    openMapsForSlot(el.dataset.yvSlot, el.textContent);
  });

  setInterval(() => {
    document.querySelectorAll("[data-yv-slot]").forEach((el) => {
      el.style.cursor = "pointer";
      el.title = el.dataset.yvSlot === "courier"
        ? "Abrir ruta en Google Maps"
        : "Ver ubicación en Google Maps";
    });
  }, 1500);
})();
(function () {
  if (window.__yavoyAdminClientsList) return;
  window.__yavoyAdminClientsList = true;

  const esc = (s) => String(s || "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  async function renderAdminClients() {
    let box = document.getElementById("yvAdminClientsCard");
    if (!box) {
      box = document.createElement("section");
      box.id = "yvAdminClientsCard";
      box.style.cssText = "margin:16px auto;max-width:1280px;padding:16px 18px;border-radius:14px;background:#0f172a;border:1px solid #1e293b;color:#f8fafc;font-size:13px;";
      document.body.appendChild(box);
    }

    try {
      const data = await fetch("/api/admin/clients", { cache: "no-store" }).then((r) => r.json()).catch(() => ({}));
      const clients = Array.isArray(data.clients) ? data.clients : [];
      if (!clients.length) {
        box.innerHTML = "<strong>Clientes registrados (0)</strong><div style='color:#94a3b8;margin-top:6px;'>Aún no hay cuentas de cliente registradas.</div>";
        return;
      }
      box.innerHTML =
        "<div style='display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;'>" +
          "<strong>Clientes registrados (" + clients.length + ")</strong>" +
          "<span style='font-size:11px;color:#86efac;'>Claves protegidas con hash scrypt (Ley 1581)</span>" +
        "</div>" +
        "<div style='overflow-x:auto;'>" +
          "<table style='width:100%;border-collapse:collapse;font-size:12px;'>" +
            "<thead><tr style='text-align:left;color:#94a3b8;border-bottom:1px solid #334155;'>" +
              "<th style='padding:6px 8px;'>Nombre</th>" +
              "<th style='padding:6px 8px;'>Correo</th>" +
              "<th style='padding:6px 8px;'>Celular</th>" +
              "<th style='padding:6px 8px;'>Dirección</th>" +
              "<th style='padding:6px 8px;'>Autorización datos</th>" +
            "</tr></thead><tbody>" +
            clients.map((c) => {
              const dt = c.dataConsentAt ? new Date(c.dataConsentAt).toLocaleDateString("es-CO") : "Registrado";
              return "<tr style='border-bottom:1px solid #1e293b;'>" +
                "<td style='padding:6px 8px;font-weight:700;'>" + esc(c.name) + "</td>" +
                "<td style='padding:6px 8px;'>" + esc(c.email) + "</td>" +
                "<td style='padding:6px 8px;'>" + esc(c.phone || "-") + "</td>" +
                "<td style='padding:6px 8px;'>" + esc(c.addr || "-") + "</td>" +
                "<td style='padding:6px 8px;color:#86efac;'>" + esc(dt) + "</td>" +
              "</tr>";
            }).join("") +
          "</tbody></table>" +
        "</div>";
    } catch (_) {}
  }

  window.addEventListener("DOMContentLoaded", () => {
    renderAdminClients();
    setInterval(renderAdminClients, 8000);
  });
})();


(function () {
  if (window.__yvAdminRealPresenceV3) return;
  window.__yvAdminRealPresenceV3 = true;

  const esc = (s) => String(s || "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  let lastRowsHtml = "";
  let lastTurnText = "Fuera de turno";

  function findFleetBox() {
    return Array.from(document.querySelectorAll("div, section, article")).find((el) => {
      if (el.children.length < 2 || el.children.length > 5) return false;
      return (el.firstElementChild?.textContent || "").trim().toLowerCase().includes("estado de flota");
    }) || null;
  }

  function paintDom(fleetBox) {
    if (!fleetBox || !lastRowsHtml) return;
    const headBadge = fleetBox.firstElementChild?.querySelector("span:last-child, div:last-child, button:last-child");
    if (headBadge && headBadge.textContent !== lastTurnText) {
      headBadge.textContent = lastTurnText;
    }
    const listWrap = fleetBox.children[1];
    if (listWrap && listWrap.innerHTML !== lastRowsHtml) {
      listWrap.innerHTML = lastRowsHtml;
    }
    if (!fleetBox.dataset.yvGuardV3) {
      fleetBox.dataset.yvGuardV3 = "1";
      new MutationObserver(() => {
        if (lastRowsHtml && listWrap && listWrap.innerHTML !== lastRowsHtml) {
          listWrap.innerHTML = lastRowsHtml;
        }
      }).observe(fleetBox, { childList: true, subtree: true });
    }
  }

  async function updateFleetPresence() {
    const fleetBox = findFleetBox();
    if (!fleetBox) return;
    try {
      const [presRes, fallbackRes, domRes] = await Promise.all([
        fetch("/api/domi/presence", { cache: "no-store" }).then((r) => r.json()).catch(() => ({})),
        fetch("/api/couriers", { cache: "no-store" }).then((r) => r.json()).catch(() => []),
        fetch("/api/domicilios", { cache: "no-store" }).then((r) => r.json()).catch(() => [])
      ]);

      const fromPresence = Array.isArray(presRes.couriers) ? presRes.couriers : [];
      const fromFallback = Array.isArray(fallbackRes)
        ? fallbackRes
        : (Array.isArray(fallbackRes?.couriers) ? fallbackRes.couriers : []);
      const source = fromPresence.length ? fromPresence : fromFallback;

      const couriers = source.filter(
        (c) => c && c.name && !/Andr[eé]s R.|Juan P.|Mateo G.|Carlos M./i.test(String(c.name))
      );

      const open = (Array.isArray(domRes) ? domRes : []).filter((d) => {
        if (d.cancelled) return false;
        const st = String(d.dispatchStatus || "").toLowerCase();
        return st !== "cancelled" && !st.includes("entregado");
      });

      if (!couriers.length) return;

      const anyOnline = couriers.some((c) => c.online === true);
      lastTurnText = anyOnline ? "En turno" : "Fuera de turno";

      lastRowsHtml = couriers.map((c) => {
        const isOnline = c.online === true;
        const inRoute = open.some((d) =>
          String(d.courierName || "").toLowerCase() === String(c.name || "").toLowerCase()
        );
        const plate = c.plate ? " · Moto (" + esc(c.plate) + ")" : "";
        const pill = inRoute ? "En ruta" : (isOnline ? "Libre" : "OFF");
        const pillBg = inRoute ? "#fef3c7;color:#92400e" : (isOnline ? "#dcfce7;color:#166534" : "#f1f5f9;color:#334155");
        const sub = (inRoute ? "En ruta activa" : (isOnline ? "En línea" : "Desconectado")) + plate;
        return '<div style="display:flex;justify-content:space-between;align-items:center;padding:8px 0;border-bottom:1px solid rgba(148,163,184,.16);">' +
          '<div><div style="font-weight:700;font-size:13px;color:#f8fafc;">' + esc(c.name) + '</div>' +
          '<div style="font-size:11.5px;color:#94a3b8;">' + sub + '</div></div>' +
          '<span style="padding:3px 10px;border-radius:999px;font-size:11px;font-weight:800;background:' + pillBg + ';">' + pill + '</span>' +
        '</div>';
      }).join("");

      paintDom(fleetBox);
    } catch (_) {}
  }

  window.addEventListener("DOMContentLoaded", () => {
    updateFleetPresence();
    setInterval(updateFleetPresence, 4000);
  });
})();
