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

    if (!liveMap) {
      liveMap = new maplibregl.Map({
        container: "liveMap",
        style: MAP_STYLE_URL,
        center: DOSQUEBRADAS_POS,
        zoom: 14.8,
        pitch: 55,
        bearing: -15,
        antialias: true
      });
      liveMap.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), "top-right");
      new maplibregl.Marker({ color: "#00A859" })
        .setLngLat(DOSQUEBRADAS_POS)
        .setPopup(new maplibregl.Popup().setHTML("<strong>Tienda</strong><br>Dosquebradas"))
        .addTo(liveMap);
    }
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
        .setPopup(new maplibregl.Popup().setHTML(`<strong>${order.orderId}</strong><br>${order.neighborhood}<br>${order.dispatchStatus}${hasRealGps ? " · 📡 GPS EN VIVO" : " · 📍 Zona aprox."}`))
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
              <div class="order-actions" style="display:flex;gap:6px;flex-wrap:wrap;margin-top:8px;" onclick="event.stopPropagation()">
                <button class="mini-btn" type="button" onclick="updateOrderStage('${d.orderId}', 'Recogiendo')">Recogiendo</button>
                <button class="mini-btn" type="button" onclick="updateOrderStage('${d.orderId}', 'En ruta')">En ruta</button>
                <button class="mini-btn" type="button" onclick="updateOrderStage('${d.orderId}', 'Llegando')">Llegando</button>
                <button class="mini-btn ok" type="button" onclick="updateOrderStage('${d.orderId}', 'Entregado')">Entregado</button>
              </div>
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
})();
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
  window.addEventListener("load", () => {
    const btn = document.getElementById("addStoreDeliveryBtn");
    if (!btn) return;
    const clean = btn.cloneNode(true);
    btn.parentNode.replaceChild(clean, btn);
    clean.addEventListener("click", () => {
      let m = document.getElementById("yvFairModal");
      if (!m) {
        m = document.createElement("div");
        m.id = "yvFairModal";
        m.style.cssText = "position:fixed;inset:0;background:rgba(15,23,42,.55);display:flex;align-items:center;justify-content:center;z-index:9999;padding:16px;";
        m.innerHTML = `<div style="background:#fff;border-radius:16px;max-width:410px;width:100%;padding:18px;box-shadow:0 18px 45px rgba(0,0,0,.25);color:#0f172a;">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;">
            <h3 style="margin:0;font-size:17px;">Nuevo domicilio · Clima automático</h3>
            <button type="button" id="yvFairClose" style="border:none;background:none;font-size:18px;cursor:pointer;">✕</button>
          </div>
          <form id="yvFairForm" style="display:flex;flex-direction:column;gap:8px;">
            <input id="yvFairDest" class="modal-input" placeholder="Barrio / Dirección destino" required />
            <input id="yvFairItems" class="modal-input" placeholder="Detalle del pedido" />
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
              <input id="yvFairTotal" class="modal-input" type="number" min="0" step="500" placeholder="Valor pedido ($)" required />
              <input id="yvFairTip" class="modal-input" type="number" min="0" step="500" value="0" placeholder="Propina voluntaria ($)" />
            </div>
            <div id="yvFairQuote" style="background:#f1f5f9;border-radius:10px;padding:9px;font-size:12px;line-height:1.45;">Escribe el destino para consultar clima en tienda y destino…</div>
            <button type="submit" class="btn-submit green-btn">Despachar domicilio</button>
          </form>
        </div>`;
        document.body.appendChild(m);
        m.querySelector("#yvFairClose").onclick = () => (m.style.display = "none");
        let timer = null;
        const refreshQuote = () => {
          clearTimeout(timer);
          timer = setTimeout(async () => {
            const sid = (typeof currentStore !== "undefined" && currentStore?.id) ? currentStore.id : "tienda-ferre";
            const res = await fetch("/api/tariff/quote", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                storeId: sid,
                neighborhood: m.querySelector("#yvFairDest").value.trim(),
                tip: Number(m.querySelector("#yvFairTip").value || 0)
              })
            });
            const data = await res.json().catch(() => ({}));
            if (!data.ok || !data.quote) return;
            const q = data.quote;
            m.querySelector("#yvFairQuote").innerHTML =
              `Distancia est.: <b>${q.distanceKm} km</b> · Hora CO: <b>${q.bogotaTime}</b><br>` +
              `Base: <b>$${q.base.toLocaleString("es-CO")}</b> · Extra km: <b>$${q.kmCost.toLocaleString("es-CO")}</b><br>` +
              `Nocturno/Dom: <b>$${q.nightFee.toLocaleString("es-CO")}</b> · Lluvia (${q.rainPoint}): <b>$${q.rainFee.toLocaleString("es-CO")}</b><br>` +
              `Domicilio automático: <b>$${q.deliveryFee.toLocaleString("es-CO")}</b> · Propina: <b>$${q.tip.toLocaleString("es-CO")}</b>`;
          }, 300);
        };
        m.querySelector("#yvFairDest").addEventListener("input", refreshQuote);
        m.querySelector("#yvFairTip").addEventListener("input", refreshQuote);
        m.querySelector("#yvFairForm").addEventListener("submit", async (e) => {
          e.preventDefault();
          const sid = (typeof currentStore !== "undefined" && currentStore?.id) ? currentStore.id : "tienda-ferre";
          const res = await fetch(`/api/stores/${encodeURIComponent(sid)}/assign-delivery`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              neighborhood: m.querySelector("#yvFairDest").value.trim(),
              itemsSummary: m.querySelector("#yvFairItems").value.trim() || "Pedido",
              orderTotal: Number(m.querySelector("#yvFairTotal").value || 0),
              tip: Number(m.querySelector("#yvFairTip").value || 0),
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
    });
  });
