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
