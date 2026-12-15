(function () {
  if (window.__yavoyWeatherBadge) return;
  window.__yavoyWeatherBadge = true;

  const css = document.createElement("style");
  css.textContent = `
    .yv-wx{display:inline-flex;align-items:center;gap:7px;padding:4px 10px;border-radius:999px;font-size:12px;font-weight:700;background:#0f172a;color:#f8fafc;border:1px solid rgba(255,255,255,.16);margin-left:6px;vertical-align:middle}
    .yv-wx-ico{position:relative;width:18px;height:18px;display:inline-block;flex:none}
    .yv-sun{width:12px;height:12px;border-radius:50%;background:#facc15;margin:3px;box-shadow:0 0 8px #facc15;animation:yvPulse 2.4s ease-in-out infinite}
    .yv-moon{width:12px;height:12px;border-radius:50%;margin:3px;box-shadow:-4px 2px 0 0 #e2e8f0;animation:yvPulse 3.2s ease-in-out infinite}
    .yv-cloud{position:absolute;top:2px;left:2px;width:14px;height:7px;border-radius:99px;background:#cbd5e1}
    .yv-drop{position:absolute;top:10px;width:2px;height:5px;border-radius:2px;background:#38bdf8;animation:yvDrop .8s linear infinite}
    .yv-drop.d2{left:8px;animation-delay:.25s}.yv-drop.d1{left:4px}.yv-drop.d3{left:12px;animation-delay:.5s}
    .yv-wx.storm .yv-cloud{background:#64748b;animation:yvFlash 3.6s infinite}
    .yv-wx.storm .yv-drop{animation-duration:.45s;background:#7dd3fc}
    @keyframes yvDrop{0%{transform:translateY(0);opacity:1}100%{transform:translateY(7px);opacity:0}}
    @keyframes yvPulse{0%,100%{transform:scale(1);opacity:1}50%{transform:scale(1.12);opacity:.8}}
    @keyframes yvFlash{0%,92%,100%{filter:brightness(1)}95%{filter:brightness(2.4)}}
    @media (prefers-reduced-motion:reduce){.yv-wx *{animation:none !important}}
  `;
  document.head.appendChild(css);

  function mountBadge() {
    let el = document.getElementById("yvWxBadge");
    const target =
      document.querySelector("#homeWrap[style*='block'] .topbar-center") ||
      document.querySelector("#domiWrap[style*='block'] .topbar-center") ||
      document.querySelector("#clienteWrap[style*='block'] .topbar-center");
    if (!el) {
      el = document.createElement("span");
      el.id = "yvWxBadge";
      el.className = "yv-wx";
    }
    if (target) {
      el.style.position = "static";
      if (el.parentElement !== target) target.appendChild(el);
    } else {
      el.style.cssText = "position:fixed;top:12px;left:12px;z-index:9990;pointer-events:none;";
      if (el.parentElement !== document.body) document.body.appendChild(el);
    }
    return el;
  }

  async function refreshWeatherBadge() {
    const el = mountBadge();
    try {
      const sid = (typeof currentStore !== "undefined" && currentStore?.id) ? currentStore.id : "tienda-ferre";
      const res = await fetch("/api/tariff/quote", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ storeId: sid, neighborhood: "Dosquebradas" })
      });
      const data = await res.json();
      if (!data.ok || !data.quote) return;
      const q = data.quote;
      const level = q.rainFee >= 2500 ? "aguacero" : q.rainFee >= 1500 ? "lluvia" : "seco";
      const isNight = q.nightFee > 0;
      el.className = "yv-wx" + (level === "aguacero" ? " storm" : "");
      if (level !== "seco") {
        el.innerHTML = `<span class="yv-wx-ico"><span class="yv-cloud"></span><span class="yv-drop d1"></span><span class="yv-drop d2"></span><span class="yv-drop d3"></span></span><span>${level === "aguacero" ? "Aguacero" : "Lluvia"} · +$${q.rainFee.toLocaleString("es-CO")}</span>`;
      } else {
        el.innerHTML = `<span class="yv-wx-ico"><span class="${isNight ? "yv-moon" : "yv-sun"}"></span></span><span>${isNight ? "Noche · +$2.000" : "Despejado"} · ${q.bogotaTime}</span>`;
      }
    } catch (_) {}
  }

  window.addEventListener("DOMContentLoaded", () => {
    refreshWeatherBadge();
    setInterval(mountBadge, 1500);
    setInterval(refreshWeatherBadge, 180000);
  });
})();
