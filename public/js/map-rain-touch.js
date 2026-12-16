(function () {
  if (window.__yavoyMapRainTouchV1) return;
  window.__yavoyMapRainTouchV1 = true;

  const st = document.createElement("style");
  st.textContent = `
    #yvActiveDestPill{position:fixed;left:50%;bottom:16px;transform:translateX(-50%);z-index:920;display:none;padding:7px 14px;border-radius:999px;background:rgba(15,23,42,.92);color:#f8fafc;border:1px solid #10b981;font-size:12px;font-weight:700;box-shadow:0 8px 22px rgba(15,23,42,.25);pointer-events:none;white-space:nowrap}
    .yv-rain-layer{position:absolute;inset:0;pointer-events:none;overflow:hidden;z-index:5;display:none}
    .yv-rain-layer.on{display:block}
    .yv-rain-drop{position:absolute;top:-18px;width:1.6px;height:16px;border-radius:999px;background:linear-gradient(to bottom,rgba(186,230,253,0),rgba(125,211,252,.78));animation:yvRainFall linear infinite}
    @keyframes yvRainFall{0%{transform:translate3d(0,-20px,0) rotate(12deg);opacity:.85}100%{transform:translate3d(-24px,460px,0) rotate(12deg);opacity:.15}}
    @media (prefers-reduced-motion:reduce){.yv-rain-drop{animation:none !important;display:none}}
  `;
  document.head.appendChild(st);

  function getMapContainer() {
    return document.querySelector("#liveMap, #storeMap, .leaflet-container, [id*='map' i]");
  }

  function ensureRainLayer(mapEl) {
    if (!mapEl) return null;
    if (getComputedStyle(mapEl).position === "static") mapEl.style.position = "relative";
    let layer = mapEl.querySelector(".yv-rain-layer");
    if (!layer) {
      layer = document.createElement("div");
      layer.className = "yv-rain-layer";
      let drops = "";
      for (let i = 0; i < 28; i++) {
        const left = ((i * 37) % 100).toFixed(1);
        const dur = (0.85 + (i % 5) * 0.14).toFixed(2);
        const delay = ((i % 7) * 0.15).toFixed(2);
        drops += '<span class="yv-rain-drop" style="left:' + left + '%;animation-duration:' + dur + 's;animation-delay:' + delay + 's"></span>';
      }
      layer.innerHTML = drops;
      mapEl.appendChild(layer);
    }
    return layer;
  }

  function enableTwoFingerRotate(mapEl) {
    if (!mapEl || mapEl.dataset.yvTouchRotate === "1") return;
    mapEl.dataset.yvTouchRotate = "1";
    let startAngle = null;
    let baseRot = 0;
    let currentRot = 0;
    const angleOf = (t0, t1) => Math.atan2(t1.clientY - t0.clientY, t1.clientX - t0.clientX) * (180 / Math.PI);

    mapEl.addEventListener("touchstart", (e) => {
      if (e.touches.length === 2) {
        startAngle = angleOf(e.touches[0], e.touches[1]);
        baseRot = currentRot;
      }
    }, { passive: true });

    mapEl.addEventListener("touchmove", (e) => {
      if (e.touches.length === 2 && startAngle !== null) {
        currentRot = baseRot + (angleOf(e.touches[0], e.touches[1]) - startAngle);
        const pane = mapEl.querySelector(".leaflet-map-pane") || mapEl.firstElementChild;
        if (pane) {
          pane.style.transformOrigin = "center center";
          pane.style.rotate = currentRot.toFixed(1) + "deg";
        }
      }
    }, { passive: true });

    mapEl.addEventListener("touchend", (e) => {
      if (e.touches.length < 2) startAngle = null;
    }, { passive: true });
  }

  async function syncMapOverlay() {
    let pill = document.getElementById("yvActiveDestPill");
    if (!pill) {
      pill = document.createElement("div");
      pill.id = "yvActiveDestPill";
      document.body.appendChild(pill);
    }
    const mapEl = getMapContainer();
    enableTwoFingerRotate(mapEl);
    const rainLayer = ensureRainLayer(mapEl);

    try {
      const raw = await fetch("/api/domicilios", { cache: "no-store" }).then((r) => r.json()).catch(() => []);
      const inRoute = (Array.isArray(raw) ? raw : []).find((d) => {
        if (d.cancelled) return false;
        const stTxt = String(d.dispatchStatus || "").toLowerCase();
        return /ruta|camino|llegando|recog/.test(stTxt);
      });
      const _dw = document.getElementById("domiWrap"); const _inDomi = Boolean(_dw && getComputedStyle(_dw).display !== "none"); if (_inDomi && inRoute && inRoute.neighborhood) {
        pill.style.display = "block";
        pill.textContent = "Destino en ruta: " + inRoute.neighborhood;
      } else {
        pill.style.display = "none";
      }
      const isRaining = Boolean(inRoute && Number(inRoute.rainFee || 0) > 0) ||
        /aguacero|lluvia activa/i.test(document.body.textContent || "");
      if (rainLayer) rainLayer.classList.toggle("on", isRaining);
    } catch (_) {}
  }

  window.addEventListener("DOMContentLoaded", () => {
    syncMapOverlay();
    setInterval(syncMapOverlay, 4500);
  });
})();
