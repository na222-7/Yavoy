(function () {
  if (document.getElementById('yv-stage-style')) return;
  const st = document.createElement('style');
  st.id = 'yv-stage-style';
  st.textContent = `
    .yv-track-wrap{margin-top:10px;padding-top:6px}
    .yv-track{position:relative;height:6px;border-radius:999px;background:#e2e8f0;overflow:visible;margin:14px 8px 6px}
    .yv-track-fill{height:100%;border-radius:999px;background:linear-gradient(90deg,#16a34a,#22c55e);transition:width .7s cubic-bezier(.22,1,.36,1)}
    .yv-track-dot{position:absolute;top:50%;width:9px;height:9px;border-radius:50%;transform:translate(-50%,-50%);background:#cbd5e1;border:2px solid #fff}
    .yv-track-dot.on{background:#16a34a}
    .yv-box-mover{position:absolute;top:-15px;transform:translateX(-50%);font-size:15px;line-height:1;transition:left .75s cubic-bezier(.22,1,.36,1);animation:yvBoxBob 1.3s ease-in-out infinite alternate;filter:drop-shadow(0 2px 3px rgba(15,23,42,.22))}
    .yv-box-mover.done{animation:none}
    .yv-track-labels{display:flex;justify-content:space-between;font-size:10px;font-weight:700;color:#64748b}
    @keyframes yvBoxBob{from{transform:translate(-50%,0)}to{transform:translate(-50%,-3px)}}
    @media (prefers-reduced-motion:reduce){.yv-box-mover,.yv-track-fill{animation:none !important;transition:none !important}}
  `;
  document.head.appendChild(st);
})();

window.renderYavoyStageBar = function (statusText) {
  const s = String(statusText || '').toLowerCase();
  let pct = 15;
  if (s.includes('entregado')) pct = 100;
  else if (s.includes('llegando') || s.includes('cerca')) pct = 85;
  else if (s.includes('ruta') || s.includes('camino')) pct = 55;
  const done = pct === 100 ? ' done' : '';
  return '<div class="yv-track-wrap">' +
    '<div class="yv-track">' +
      '<div class="yv-track-fill" style="width:' + pct + '%"></div>' +
      '<span class="yv-track-dot on" style="left:0%"></span>' +
      '<span class="yv-track-dot ' + (pct >= 55 ? 'on' : '') + '" style="left:55%"></span>' +
      '<span class="yv-track-dot ' + (pct >= 85 ? 'on' : '') + '" style="left:85%"></span>' +
      '<span class="yv-track-dot ' + (pct === 100 ? 'on' : '') + '" style="left:100%"></span>' +
      '<span class="yv-box-mover' + done + '" style="left:' + pct + '%">📦</span>' +
    '</div>' +
    '<div class="yv-track-labels"><span>Salida</span><span>En ruta</span><span>Llegando</span><span>Entrega</span></div>' +
  '</div>';
};

(function () {
  if (window.__yavoyStoreProInstalled) return;
  window.__yavoyStoreProInstalled = true;

  const MAP_STYLE_URL = "https://" + "tiles.openfreemap.org" + "/styles/liberty";
  const DOSQUEBRADAS_POS = [-75.6725, 4.8365];
  let liveMap = null;
  let is3DView = true;
  let activeFilter = "todos";
  let allDeliveries = [];
  let mapMarkers = [];

  const cop = (n) => "$" + Number(n || 0).toLocaleString("es-CO");
  const getStoreId = () => (typeof currentStore !== "undefined" && currentStore?.id) ? currentStore.id : "tienda-ferre";
  const toast = (msg) => (typeof showToast === "function" ? showToast(msg) : alert(msg));

  function ensureKpiIds() {
    const vals = document.querySelectorAll("#homeWrap .dash-kpis .kpi-val");
    if (vals[0]) vals[0].id = "storeCountKpi";
    if (vals[1]) vals[1].id = "storeAvgTimeKpi";
    if (vals[2]) vals[2].id = "storeDeliveredKpi";
    if (vals[3]) vals[3].id = "storeSalesKpi";
  }

  function matchFilter(statusText, filter) {
    const s = String(statusText || "").toLowerCase();
    if (filter === "todos") return !s.includes("entregado") && !s.includes("cancel");
    if (filter === "recogiendo") return s.includes("recog") || s.includes("prepar") || s.includes("encontramos") || s.includes("asignado");
    if (filter === "ruta") return s.includes("ruta") || s.includes("camino");
    if (filter === "llegando") return s.includes("llegando") || s.includes("cerca");
    return true;
  }

  function setupLiveMap() {
    const container = document.getElementById("liveMap");
    if (!container) return;
    container.style.minHeight = "380px";
    container.style.width = "100%";
    if (!window.maplibregl) return;

    if (!liveMap && window.__yavoyLiveMap) liveMap = window.__yavoyLiveMap; if (!liveMap) { liveMap = window.__yavoyLiveMap = new maplibregl.Map({
        container: "liveMap",
        style: MAP_STYLE_URL,
        center: DOSQUEBRADAS_POS,
        zoom: 14.8,
        pitch: 55,
        bearing: -15,
        antialias: true
      });
      liveMap.on("styleimagemissing", (e) => { if (!liveMap.hasImage(e.id)) liveMap.addImage(e.id, { width: 1, height: 1, data: new Uint8Array(4) }); });
      liveMap.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), "top-right");
      new maplibregl.Marker({ color: "#00A859" })
        .setLngLat(DOSQUEBRADAS_POS)
        .setPopup(new maplibregl.Popup().setHTML("<strong>Tienda</strong><br>Dosquebradas"))
        .addTo(liveMap);
    }
    if (liveMap && !liveMap.__yvMissingHook) { liveMap.__yvMissingHook = true; liveMap.on("styleimagemissing", (e) => { if (!liveMap.hasImage(e.id)) liveMap.addImage(e.id, { width: 1, height: 1, data: new Uint8Array(4) }); }); }
    setTimeout(() => liveMap && liveMap.resize(), 150);
  }
  function updateMapMarkers(activeList) {
    if (!liveMap || !window.maplibregl) return;
    mapMarkers.forEach(m => m.remove());
    mapMarkers = [];
    activeList.forEach((order, idx) => {
      const angle = (idx * 1.7) + 0.5;
      const offset = 0.0025 * ((idx % 4) + 1);
      const hasRealGps = typeof order.courierLng === 'number' && typeof order.courierLat === 'number';
      const coords = hasRealGps ? [order.courierLng, order.courierLat] : [DOSQUEBRADAS_POS[0] + Math.cos(angle) * offset, DOSQUEBRADAS_POS[1] + Math.sin(angle) * offset];
      const marker = new maplibregl.Marker({ color: hasRealGps ? "#ea580c" : "#0f172a" })
        .setLngLat(coords)
        .setPopup(new maplibregl.Popup().setHTML(`<strong>${String(order.orderId || "").replace(/^YV-[a-z0-9]+-([a-z0-9]{3,6})$/i, "#order").toUpperCase()}</strong><br>${order.neighborhood}<br>${order.dispatchStatus}${hasRealGps ? " · 📡 GPS EN VIVO" : " · 📍 Zona aprox."}`))
        .addTo(liveMap);
      mapMarkers.push(marker);
    });
  }

  window.updateOrderStage = async function (orderId, newStatus) {
    const res = await fetch("/api/orders/assign", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ orderId, status: newStatus, actorRole: "tienda" })
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok && data.ok) {
      toast(`Pedido ${orderId} -> ${newStatus}`);
      refreshStoreDashboard();
    } else {
      toast(data.error || "Error al actualizar estado");
    }
  };

  window.focusOrderOnMap = function (idx, orderId, infoText) {
    const info = document.getElementById("selectedInfo");
    if (info) info.textContent = `Enfocando ${orderId}: ${infoText}`;
    if (liveMap && mapMarkers[idx]) {
      liveMap.flyTo({ center: mapMarkers[idx].getLngLat(), zoom: 16.2, pitch: is3DView ? 58 : 0, duration: 800 });
      mapMarkers[idx].togglePopup();
    }
  };

  async function refreshStoreDashboard() {
    ensureKpiIds();
    const sid = getStoreId();
    try {
      const [resDomis, resSum] = await Promise.all([
        fetch("/api/domicilios", { cache: "no-store" }),
        fetch(`/api/stores/${encodeURIComponent(sid)}/summary`, { cache: "no-store" })
      ]);
      const domisData = await resDomis.json().catch(() => []);
      const sumData = await resSum.json().catch(() => ({}));
      const rawList = (Array.isArray(sumData.deliveries) && sumData.deliveries.length) ? sumData.deliveries : (Array.isArray(domisData) ? domisData : []);
      const sidLower = String(sid).toLowerCase();
      allDeliveries = rawList.filter(d => !d.cancelled && (!d.storeId || String(d.storeId).toLowerCase() === sidLower));

      const activeOnes = allDeliveries.filter(d => !String(d.dispatchStatus || "").toLowerCase().includes("entregado"));
      const deliveredOnes = allDeliveries.filter(d => String(d.dispatchStatus || "").toLowerCase().includes("entregado"));
      const salesInRoute = activeOnes.reduce((acc, d) => acc + Number(d.orderTotal || d.totalAmount || d.deliveryFee || 0), 0);

      if (document.getElementById("storeCountKpi")) document.getElementById("storeCountKpi").textContent = String(activeOnes.length);
      if (document.getElementById("storeAvgTimeKpi")) document.getElementById("storeAvgTimeKpi").textContent = activeOnes.length ? "14 min" : "--";
      if (document.getElementById("storeDeliveredKpi")) document.getElementById("storeDeliveredKpi").textContent = String(deliveredOnes.length);
      if (document.getElementById("storeSalesKpi")) document.getElementById("storeSalesKpi").textContent = cop(salesInRoute);

      const filtered = allDeliveries.filter(d => matchFilter(d.dispatchStatus, activeFilter));
      if (document.getElementById("ordersCount")) document.getElementById("ordersCount").textContent = String(filtered.length);

      const container = document.getElementById("ordersList");
      if (container) {
        container.innerHTML = !filtered.length
          ? `<p style="font-size:13px;color:var(--muted);">Sin domicilios en esta vista. Pulsa "Abrir turno" o "+ Nuevo domicilio".</p>`
          : filtered.map((d, idx) => `
            <article class="order-item active" style="cursor:pointer;" onclick="focusOrderOnMap(${idx}, '${d.orderId}', '${String(d.neighborhood || "").replace(/'/g, "")}')">
              <div class="order-top"><span class="order-client">${d.orderId} · ${d.neighborhood || "Sin dirección"}</span><span class="status-pill st-ruta">${d.dispatchStatus || "ACTIVO"}</span></div>
              <div class="order-meta"><span>Domi: ${d.courierName || "Por asignar"}</span><strong>${cop(d.orderTotal || d.totalAmount || d.deliveryFee)}</strong></div>
              <div class="order-meta"><span>Hora: ${d.assignedAt || "--:--"}</span><span>PIN: ${d.deliveryPin || "----"}</span></div>
              ${window.renderYavoyStageBar(d.dispatchStatus)}
            </article>
          `).join("");
      }
      updateMapMarkers(activeOnes);
    } catch (e) { console.warn(e); }
  }
  function bindCleanButton(id, handler) {
    const oldBtn = document.getElementById(id);
    if (!oldBtn) return;
    const newBtn = oldBtn.cloneNode(true);
    oldBtn.parentNode.replaceChild(newBtn, oldBtn);
    newBtn.addEventListener("click", handler);
  }

  window.addEventListener("DOMContentLoaded", () => {
    document.querySelectorAll("#filterGroup .chip-btn").forEach(btn => {
      btn.addEventListener("click", () => {
        activeFilter = btn.dataset.filter || "todos";
        document.querySelectorAll("#filterGroup .chip-btn").forEach(b => b.classList.toggle("active", b === btn));
        refreshStoreDashboard();
      });
    });

    bindCleanButton("openShiftBtn", async () => {
      const res = await fetch(`/api/stores/${encodeURIComponent(getStoreId())}/open`, { method: "POST" });
      const data = await res.json().catch(() => ({}));
      toast(res.ok && data.ok ? "Turno abierto correctamente" : (data.error || "Error al abrir turno"));
      refreshStoreDashboard();
    });

    bindCleanButton("addStoreDeliveryBtn", async () => {
      const neighborhood = prompt("Barrio / Dirección de entrega:", "Dosquebradas Centro");
      if (!neighborhood) return;
      const itemsSummary = prompt("Detalle del pedido:", "Pedido ferretería") || "Pedido";
      const orderTotal = Number(prompt("Valor del pedido ($):", "25000") || 0);
      const deliveryFee = Number(prompt("Valor del domicilio ($):", "4500") || 4500);

      const res = await fetch(`/api/stores/${encodeURIComponent(getStoreId())}/assign-delivery`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ neighborhood, itemsSummary, orderTotal, deliveryFee, dispatchStatus: "Recogiendo" })
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.ok) {
        toast(`Domicilio ${data.delivery.orderId} creado · PIN: ${data.delivery.deliveryPin}`);
        refreshStoreDashboard();
      } else {
        toast(data.error || "Primero pulsa 'Abrir turno'");
      }
    });

    bindCleanButton("closeShiftBtn", async () => {
      if (!confirm("¿Cerrar el turno actual?")) return;
      const res = await fetch(`/api/stores/${encodeURIComponent(getStoreId())}/close`, { method: "POST" });
      const data = await res.json().catch(() => ({}));
      toast(res.ok && data.ok ? `Turno cerrado · Total: ${data.totalDeliveries || 0}` : (data.error || "Error al cerrar turno"));
      refreshStoreDashboard();
    });

    bindCleanButton("toggle3dBtn", (e) => {
      is3DView = !is3DView;
      e.currentTarget.textContent = is3DView ? "Vista 3D" : "Vista 2D";
      e.currentTarget.classList.toggle("active", is3DView);
      if (liveMap) liveMap.easeTo({ pitch: is3DView ? 55 : 0, bearing: is3DView ? -15 : 0, duration: 500 });
    });

    setupLiveMap();
    refreshStoreDashboard();
    setInterval(() => {
      const home = document.getElementById("homeWrap");
      if (home && home.style.display !== "none") {
        setupLiveMap();
        refreshStoreDashboard();
      }
    }, 4000);
  });

  // Rastreo GPS automático para el Panel Domiciliario
  let domiGpsWatcher = null;
  function startDomiGpsTracking() {
    const domiPanel = document.getElementById("domiWrap");
    if (!domiPanel || domiPanel.style.display === "none") return;
    const ccText = document.getElementById("domiCedulaDisplay")?.textContent || "";
    const cedula = ccText.replace(/\D/g, "");
    if (!cedula || !navigator.geolocation || domiGpsWatcher !== null) return;

    domiGpsWatcher = navigator.geolocation.watchPosition(
      (pos) => {
        fetch("/api/domi/presence", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            cedula,
            lat: pos.coords.latitude,
            lng: pos.coords.longitude
          })
        }).catch(() => {});
      },
      () => {},
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 10000 }
    );
  }
  setInterval(startDomiGpsTracking, 4000);


  window.calcYavoyTariff = function (km, opts = {}) {
    const dist = Math.max(0.5, Number(km || 1));
    const extraKm = Math.max(0, Math.ceil(dist - 3));
    const base = 5500;
    const kmCost = extraKm * 1100;
    const now = new Date();
    const isNight = opts.night ?? (now.getHours() >= 20 || now.getHours() < 6);
    const isSunday = now.getDay() === 0;
    const nightFee = (isNight || isSunday) ? 2000 : 0;
    const rainFee = opts.rain ? 2000 : 0;
    const tip = Math.max(0, Number(opts.tip || 0));
    const deliveryFee = base + kmCost + nightFee + rainFee;
    return { dist: Number(dist.toFixed(1)), base, kmCost, nightFee, rainFee, tip, deliveryFee };
  };

  const ZONAS_KM = {
    "dosquebradas": 2.0, "santa monica": 2.2, "la pradera": 2.5, "valher": 2.4,
    "campestre": 3.0, "frailes": 5.5, "centro": 4.2, "alamos": 5.8,
    "pinares": 5.6, "30 de agosto": 6.8, "cuba": 8.5, "galicia": 11.5,
    "cerritos": 14.0, "la florida": 12.0, "santa rosa": 16.0, "la virginia": 24.0
  };

  function estimateKmFromText(text) {
    const t = String(text || "").toLowerCase();
    for (const [zona, km] of Object.entries(ZONAS_KM)) {
      if (t.includes(zona)) return km;
    }
    return 3.0;
  }

  function openTariffModal() {
    let m = document.getElementById("yvTariffModal");
    if (!m) {
      m = document.createElement("div");
      m.id = "yvTariffModal";
      m.style.cssText = "position:fixed;inset:0;background:rgba(15,23,42,.55);display:flex;align-items:center;justify-content:center;z-index:9999;padding:16px;";
      m.innerHTML = `<div style="background:#fff;border-radius:16px;max-width:410px;width:100%;padding:18px;box-shadow:0 18px 45px rgba(0,0,0,.25);color:#0f172a;">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;">
          <h3 style="margin:0;font-size:17px;">Nuevo domicilio · Tarifa clara</h3>
          <button type="button" id="yvCloseM" style="border:none;background:none;font-size:18px;cursor:pointer;">✕</button>
        </div>
        <form id="yvTariffForm" style="display:flex;flex-direction:column;gap:8px;">
          <input id="yvBarrio" class="modal-input" placeholder="Barrio / Dirección (ej: Cuba, Pinares, La Pradera)" required />
          <input id="yvItems" class="modal-input" placeholder="Detalle del pedido" />
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
            <input id="yvKm" class="modal-input" type="number" step="0.5" min="0.5" value="2.5" placeholder="Distancia km" />
            <input id="yvOrderVal" class="modal-input" type="number" min="0" step="500" placeholder="Valor pedido ($)" required />
          </div>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;align-items:center;font-size:13px;">
            <label style="display:flex;gap:6px;align-items:center;"><input id="yvRain" type="checkbox" /> Lluvia (+$2.000)</label>
            <input id="yvTip" class="modal-input" type="number" min="0" step="500" value="0" placeholder="Propina voluntaria ($)" />
          </div>
          <div id="yvPreview" style="background:#f1f5f9;border-radius:10px;padding:9px;font-size:12px;line-height:1.45;"></div>
          <button type="submit" class="btn-submit green-btn">Despachar domicilio</button>
        </form>
      </div>`;
      document.body.appendChild(m);
      m.querySelector("#yvCloseM").onclick = () => (m.style.display = "none");
      const updatePrev = () => {
        const t = window.calcYavoyTariff(m.querySelector("#yvKm").value, {
          rain: m.querySelector("#yvRain").checked,
          tip: m.querySelector("#yvTip").value
        });
        m.querySelector("#yvPreview").innerHTML =
          `Base (0–3 km): <b>$${t.base.toLocaleString("es-CO")}</b> · Extra km: <b>$${t.kmCost.toLocaleString("es-CO")}</b><br>` +
          `Nocturno/Dom: <b>$${t.nightFee.toLocaleString("es-CO")}</b> · Lluvia: <b>$${t.rainFee.toLocaleString("es-CO")}</b><br>` +
          `Domicilio: <b>$${t.deliveryFee.toLocaleString("es-CO")}</b> · Propina voluntaria: <b>$${t.tip.toLocaleString("es-CO")}</b>`;
      };
      m.querySelector("#yvBarrio").addEventListener("input", (e) => {
        m.querySelector("#yvKm").value = estimateKmFromText(e.target.value);
        updatePrev();
      });
      ["yvKm", "yvRain", "yvTip"].forEach((id) => m.querySelector("#" + id).addEventListener("input", updatePrev));
      updatePrev();
      m.querySelector("#yvTariffForm").addEventListener("submit", async (e) => {
        e.preventDefault();
        const t = window.calcYavoyTariff(m.querySelector("#yvKm").value, {
          rain: m.querySelector("#yvRain").checked,
          tip: m.querySelector("#yvTip").value
        });
        const sid = (typeof currentStore !== "undefined" && currentStore?.id) ? currentStore.id : "tienda-ferre";
        const res = await fetch(`/api/stores/${encodeURIComponent(sid)}/assign-delivery`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            neighborhood: m.querySelector("#yvBarrio").value.trim(),
            itemsSummary: m.querySelector("#yvItems").value.trim() || "Pedido",
            orderTotal: Number(m.querySelector("#yvOrderVal").value || 0),
            deliveryFee: t.deliveryFee,
            tip: t.tip,
            distanceKm: t.dist,
            dispatchStatus: "Recogiendo"
          })
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data.ok) {
          alert(data.error || "Primero pulsa 'Abrir turno'");
          return;
        }
        m.style.display = "none";
        e.target.reset();
      });
    }
    m.style.display = "flex";
  }

  window.addEventListener("load", () => {
    const oldBtn = document.getElementById("addStoreDeliveryBtn");
    if (!oldBtn) return;
    const btn = oldBtn.cloneNode(true);
    oldBtn.parentNode.replaceChild(btn, oldBtn);
    btn.addEventListener("click", openTariffModal);
  });

})();


(function () {
  if (window.__yvStorePaidBadgeV1) return;
  window.__yvStorePaidBadgeV1 = true;

  const cop = (n) => "$" + Number(n || 0).toLocaleString("es-CO");
  const esc = (s) => String(s || "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  async function paintStorePaidBadges() {
    const home = document.getElementById("homeWrap");
    if (!home || getComputedStyle(home).display === "none") return;

    try {
      const [resCfg, resDom] = await Promise.all([
        fetch("/api/admin/commission", { cache: "no-store" }),
        fetch("/api/domicilios", { cache: "no-store" })
      ]);
      const cfg = (await resCfg.json().catch(() => ({}))).config || { enabled: true, feePerDelivery: 1000 };
      const raw = await resDom.json().catch(() => []);
      const orders = Array.isArray(raw) ? raw : [];

      const prepaid = orders.filter((d) =>
        !d.cancelled &&
        String(d.dispatchStatus || "").toLowerCase() !== "cancelled" &&
        (
          d.prepaidTransfer ||
          d.forThirdParty ||
          /transferencia|ya pago/i.test(String(d.paymentMethod || d.paymentDisplay || ""))
        )
      );

      prepaid.forEach((d) => {
        const oid = String(d.orderId || "");
        if (!oid) return;
        const card = Array.from(home.querySelectorAll(".order-item, .order-card, div")).find((el) =>
          el.children.length >= 2 &&
          el.children.length <= 8 &&
          (el.textContent || "").includes(oid) &&
          !el.querySelector(".yv-store-paid-badge")
        );
        if (!card || card.querySelector(".yv-store-paid-badge")) return;

        const gross = Math.max(0, Number(d.deliveryFee || 0));
        const internalMargin = cfg.enabled && gross > 0 ? Math.min(gross, Number(cfg.feePerDelivery ?? 1000)) : 0;
        const payCourier = Math.max(0, gross - internalMargin) + Math.max(0, Number(d.tip || 0));
        const refTxt = d.transferRef ? " · Ref: " + esc(d.transferRef) : "";

        const badge = document.createElement("div");
        badge.className = "yv-store-paid-badge";
        badge.style.cssText = "margin:6px 0;padding:7px 10px;border-radius:10px;margin:6px 0;padding:10px 12px;border-radius:12px;background:#16a34a;border:1.5px solid #15803d;color:#ffffff;font-size:12.5px;font-weight:800;line-height:1.35;box-shadow:0 6px 16px rgba(22,163,74,.28);letter-spacing:.01em;";
        badge.textContent = "YA PAGO · Entregar valor del envío al domiciliario: " + cop(payCourier) + refTxt;
        card.insertBefore(badge, card.children[1] || null);
      });
    } catch (_) {}
  }

  window.addEventListener("DOMContentLoaded", () => {
    paintStorePaidBadges();
    setInterval(paintStorePaidBadges, 4000);
  });
})();


  // Boton para copiar enlace directo del bot de Telegram para esta tienda
  window.yvCopyStoreBotLink = async function () {
    const storeId = (window.currentStore && (window.currentStore.storeId || window.currentStore.id)) || "tienda-ferre";
    let botUser = window.YAVOY_BOT_USERNAME || "";
    if (!botUser) {
      try {
        const r = await fetch("/api/bot-info");
        const j = await r.json();
        if (j && j.username) {
          botUser = j.username;
          window.YAVOY_BOT_USERNAME = botUser;
        }
      } catch {}
    }
    if (!botUser) return alert("No se pudo obtener el usuario del bot. Verifica TELEGRAM_BOT_TOKEN en Render.");
    const url = "https://t.me" + botUser + "?start=tienda_" + encodeURIComponent(storeId);
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(url).then(() => alert("Link directo de tu tienda copiado:\n" + url));
    } else {
      prompt("Copia el enlace directo de tu tienda para tus clientes:", url);
    }
  };

  function injectStoreBotLinkButton() {
    const storeWrap = document.getElementById("storeWrap");
    if (!storeWrap || document.getElementById("yvStoreBotLinkBtn")) return;
    const actions = storeWrap.querySelector(".action-group") || storeWrap.querySelector(".topbar-right");
    if (!actions) return;
    const btn = document.createElement("button");
    btn.id = "yvStoreBotLinkBtn";
    btn.type = "button";
    btn.className = "mini-btn";
    btn.style.cssText = "background:rgba(56,189,248,0.16);color:#7dd3fc;border:1px solid rgba(56,189,248,0.4);font-weight:700;padding:7px 12px;border-radius:10px;cursor:pointer;";
    btn.textContent = "🔗 Link Bot Tienda";
    btn.onclick = window.yvCopyStoreBotLink;
    actions.prepend(btn);
  }
  window.addEventListener("DOMContentLoaded", () => setTimeout(injectStoreBotLinkButton, 800));
  setInterval(injectStoreBotLinkButton, 3000);
