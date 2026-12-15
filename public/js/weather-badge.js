(function () {
  const old = document.getElementById("yvWxStyle");
  if (old) old.remove();

  const css = document.createElement("style");
  css.id = "yvWxStyle";
  css.textContent = `
    .yv-wx-scene{position:relative;display:inline-flex;align-items:center;gap:8px;width:168px;height:44px;background:transparent;border:none;box-shadow:none;padding:0 4px;margin-left:12px;vertical-align:middle;cursor:default;user-select:none;overflow:visible}
    .yv-wx-stage{position:relative;width:96px;height:44px;flex:none;overflow:hidden}
    .yv-wx-label{display:flex;flex-direction:column;line-height:1.15;text-align:left;font-size:11px;font-weight:800;color:#0f172a;white-space:nowrap}
    .yv-wx-sub{font-size:10px;font-weight:600;color:#475569}

    /* Sol de día */
    .yv-s-rays{position:absolute;top:4px;left:16px;width:30px;height:30px;border-radius:50%;border:2.5px dashed #f59e0b;animation:yvSpin 9s linear infinite}
    .yv-s-core{position:absolute;top:10px;left:22px;width:18px;height:18px;border-radius:50%;background:radial-gradient(circle,#fde047 25%,#f59e0b 95%);box-shadow:0 0 12px rgba(245,158,11,.55)}

    /* Nubes flotando por todo el ancho */
    .yv-c{position:absolute;border-radius:99px;background:#cbd5e1;box-shadow:0 2px 4px rgba(15,23,42,.12)}
    .yv-c::before,.yv-c::after{content:"";position:absolute;border-radius:50%;background:inherit}
    .yv-c.c1{top:22px;left:4px;width:38px;height:12px;background:#e2e8f0;animation:yvCross 5.2s ease-in-out infinite alternate}
    .yv-c.c1::before{width:16px;height:16px;top:-8px;left:6px}
    .yv-c.c1::after{width:12px;height:12px;top:-5px;left:19px}
    .yv-c.c2{top:10px;left:44px;width:34px;height:10px;background:#cbd5e1;animation:yvCross 6.6s ease-in-out infinite alternate-reverse}
    .yv-c.c2::before{width:14px;height:14px;top:-7px;left:5px}
    .yv-c.c2::after{width:11px;height:11px;top:-4px;left:16px}

    /* Noche */
    .yv-m{position:absolute;top:9px;left:22px;width:22px;height:22px;border-radius:50%;box-shadow:-7px 3px 0 0 #334155;animation:yvBob 3s ease-in-out infinite alternate}
    .yv-st{position:absolute;width:4px;height:4px;border-radius:50%;background:#f59e0b;animation:yvTwink 1.3s ease-in-out infinite alternate}
    .yv-st.a{top:6px;left:56px}.yv-st.b{top:16px;left:74px;animation-delay:.4s}.yv-st.c{top:27px;left:48px;animation-delay:.8s}.yv-st.d{top:8px;left:10px;animation-delay:.6s}

    /* Lluvia y aguacero */
    .yv-wx-scene.rain .yv-c.c1,.yv-wx-scene.rain .yv-c.c2{background:#64748b}
    .yv-wx-scene.storm .yv-c.c1,.yv-wx-scene.storm .yv-c.c2{background:#334155}
    .yv-dr{position:absolute;top:24px;width:2px;height:9px;border-radius:2px;background:#0284c7;animation:yvFall .62s linear infinite}
    .yv-dr.r1{left:12px}.yv-dr.r2{left:24px;animation-delay:.16s}.yv-dr.r3{left:36px;animation-delay:.32s}.yv-dr.r4{left:50px;animation-delay:.1s}.yv-dr.r5{left:62px;animation-delay:.26s}.yv-dr.r6{left:74px;animation-delay:.42s}
    .yv-wx-scene.storm .yv-dr{animation-duration:.4s;background:#0369a1;height:11px}
    .yv-blt{position:absolute;top:20px;left:42px;width:0;height:0;border-left:5px solid transparent;border-right:2px solid transparent;border-top:14px solid #f59e0b;transform:skewX(-18deg);opacity:0;animation:yvBolt 2s infinite}

    @keyframes yvSpin{to{transform:rotate(360deg)}}
    @keyframes yvCross{from{transform:translateX(-4px)}to{transform:translateX(14px)}}
    @keyframes yvBob{from{transform:translateY(-2px)}to{transform:translateY(3px)}}
    @keyframes yvTwink{from{opacity:.2;transform:scale(.6)}to{opacity:1;transform:scale(1.3)}}
    @keyframes yvFall{0%{transform:translate(0,0);opacity:1}100%{transform:translate(-5px,18px);opacity:0}}
    @keyframes yvBolt{0%,80%,100%{opacity:0}84%,88%{opacity:1}}
    @media (prefers-reduced-motion:reduce){.yv-wx-scene *{animation:none !important}}
    @media (max-width:640px){.yv-wx-scene{width:76px;gap:1px;margin-left:4px}.yv-wx-scene.on-dark{top:6px !important;left:6px !important;transform:scale(.76);transform-origin:top left}}
  `;
  document.head.appendChild(css);

  const modes = ["auto"];
  let modeIdx = 0;
  let lastQuote = { rainFee: 0, nightFee: 0, bogotaTime: "--:--" };

  function mountScene() {
    let el = document.getElementById("yvWxBadge");
    const header =
      document.querySelector("#homeWrap[style*='block'] .topbar") ||
      document.querySelector("#domiWrap[style*='block'] .topbar") ||
      document.querySelector("#clienteWrap[style*='block'] .topbar");
    const slot = header ? (header.firstElementChild || header) : null;
    if (!el) {
      el = document.createElement("span");
      el.id = "yvWxBadge";
      el.title = "Estado del tiempo en vivo (hora Colombia)";
      el.addEventListener("click", () => {
        modeIdx = (modeIdx + 1) % modes.length;
        renderScene();
      });
    }
    if (slot) {
      el.style.position = "relative";
      el.style.top = "";
      el.style.left = "";
      if (el.parentElement !== slot) slot.appendChild(el);
    } else {
      const isMobile = window.innerWidth <= 640;
      const heroSub = isMobile
        ? Array.from(document.querySelectorAll("#loginWrap p, #loginWrap h1, #loginWrap h2")).pop()
        : null;
      if (isMobile && heroSub && heroSub.parentElement) {
        el.style.cssText = "position:relative;display:flex;margin:8px auto 4px auto;";
        if (heroSub.nextSibling !== el) {
          heroSub.parentElement.insertBefore(el, heroSub.nextSibling);
        }
      } else {
        el.style.cssText = "position:fixed;top:10px;left:14px;z-index:9990;";
        if (el.parentElement !== document.body) document.body.appendChild(el);
      }
    }
    return el;
  }

  function renderScene() {
    const el = mountScene();
    const forced = modes[modeIdx];
    const state =
      forced !== "auto"
        ? forced
        : lastQuote.rainFee >= 2500
          ? "storm"
          : lastQuote.rainFee >= 1500
            ? "rain"
            : lastQuote.nightFee > 0
              ? "night"
              : "day";

    const sub = lastQuote.bogotaTime;
    el.className = "yv-wx-scene " + state;

    if (state === "storm") {
      el.innerHTML = `<span class="yv-wx-stage"><span class="yv-c c2"></span><span class="yv-c c1"></span><span class="yv-dr r1"></span><span class="yv-dr r2"></span><span class="yv-dr r3"></span><span class="yv-dr r4"></span><span class="yv-dr r5"></span><span class="yv-dr r6"></span><span class="yv-blt"></span></span><span class="yv-wx-label">Aguacero<span class="yv-wx-sub">+$2.500 · ${sub}</span></span>`;
    } else if (state === "rain") {
      el.innerHTML = `<span class="yv-wx-stage"><span class="yv-c c2"></span><span class="yv-c c1"></span><span class="yv-dr r1"></span><span class="yv-dr r2"></span><span class="yv-dr r3"></span><span class="yv-dr r4"></span><span class="yv-dr r5"></span><span class="yv-dr r6"></span></span><span class="yv-wx-label">Lluvia<span class="yv-wx-sub">+$1.500 · ${sub}</span></span>`;
    } else if (state === "night") {
      el.innerHTML = `<span class="yv-wx-stage"><span class="yv-m"></span><span class="yv-st a"></span><span class="yv-st b"></span><span class="yv-st c"></span><span class="yv-st d"></span><span class="yv-c c1"></span></span><span class="yv-wx-label">Noche<span class="yv-wx-sub">${sub}</span></span>`;
    } else {
      el.innerHTML = `<span class="yv-wx-stage"><span class="yv-s-rays"></span><span class="yv-s-core"></span><span class="yv-c c2"></span><span class="yv-c c1"></span></span><span class="yv-wx-label">Despejado<span class="yv-wx-sub">${sub}</span></span>`;
    }
  }

  async function refreshWeather() {
    try {
      const sid = (typeof currentStore !== "undefined" && currentStore?.id) ? currentStore.id : "tienda-ferre";
      const res = await fetch("/api/tariff/quote", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ storeId: sid, neighborhood: "Dosquebradas" })
      });
      const data = await res.json();
      if (data.ok && data.quote) lastQuote = data.quote;
    } catch (_) {}
    renderScene();
  }

  refreshWeather();
  setInterval(mountScene, 1500);
  setInterval(refreshWeather, 180000);
})();
(function () {
  if (window.__yavoyWxBounce) return;
  window.__yavoyWxBounce = true;

  let x = 0, y = 0, vx = 0, vy = 0;
  let dragging = false, rafId = null, activeEl = null;
  let lastX = 0, lastY = 0, lastT = 0;

  function isVideoLoginActive() {
    if (window.innerWidth > 640) return false;
    const login = document.getElementById("loginWrap");
    if (!login || getComputedStyle(login).display === "none") return false;
    return Boolean(document.querySelector("video"));
  }

  function getBounds(el) {
    const video = document.querySelector("video");
    const r = video ? video.getBoundingClientRect() : { left: 8, top: 8, right: window.innerWidth - 8, bottom: window.innerHeight - 8 };
    const pad = 8;
    const w = el.offsetWidth || 76;
    const h = el.offsetHeight || 62;
    return {
      minX: Math.max(4, r.left + pad),
      minY: Math.max(4, r.top + pad),
      maxX: Math.max(12, r.right - w - pad),
      maxY: Math.max(12, r.bottom - h - pad)
    };
  }

  function applyPos(el) {
    el.style.position = "fixed";
    el.style.left = "0px";
    el.style.top = "0px";
    el.style.margin = "0";
    el.style.zIndex = "9990";
    el.style.touchAction = "none";
    el.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0)`;
  }

  function step() {
    if (!activeEl || dragging || !isVideoLoginActive()) {
      rafId = null;
      return;
    }
    const b = getBounds(activeEl);
    x += vx;
    y += vy;
    vx *= 0.93;
    vy *= 0.93;

    if (x <= b.minX) { x = b.minX; vx = Math.abs(vx) * 0.62; }
    if (x >= b.maxX) { x = b.maxX; vx = -Math.abs(vx) * 0.62; }
    if (y <= b.minY) { y = b.minY; vy = Math.abs(vy) * 0.62; }
    if (y >= b.maxY) { y = b.maxY; vy = -Math.abs(vy) * 0.62; }

    applyPos(activeEl);
    if (Math.hypot(vx, vy) > 0.18) {
      rafId = requestAnimationFrame(step);
    } else {
      vx = 0;
      vy = 0;
      rafId = null;
    }
  }

  function attach() {
    const el = document.getElementById("yvWxBadge");
    if (!el) return;
    if (!isVideoLoginActive()) {
      if (el.dataset.bounceActive === "1") {
        el.dataset.bounceActive = "0";
        el.style.touchAction = "";
        el.style.transform = "";
      }
      return;
    }
    activeEl = el;
    if (el.dataset.bounceActive !== "1") {
      el.dataset.bounceActive = "1";
      const b = getBounds(el);
      if (x === 0 && y === 0) {
        x = b.minX + 6;
        y = b.minY + 6;
      }
      applyPos(el);
    }
    if (el.dataset.bounceBound === "1") return;
    el.dataset.bounceBound = "1";

    el.addEventListener("pointerdown", (e) => {
      if (!isVideoLoginActive()) return;
      dragging = true;
      vx = 0;
      vy = 0;
      if (rafId) { cancelAnimationFrame(rafId); rafId = null; }
      lastX = e.clientX;
      lastY = e.clientY;
      lastT = performance.now();
      el.setPointerCapture?.(e.pointerId);
    });

    el.addEventListener("pointermove", (e) => {
      if (!dragging || !isVideoLoginActive()) return;
      const now = performance.now();
      const dt = Math.max(8, now - lastT);
      const dx = e.clientX - lastX;
      const dy = e.clientY - lastY;
      const b = getBounds(el);
      x = Math.min(b.maxX, Math.max(b.minX, x + dx));
      y = Math.min(b.maxY, Math.max(b.minY, y + dy));
      vx = Math.max(-18, Math.min(18, (dx / dt) * 16));
      vy = Math.max(-18, Math.min(18, (dy / dt) * 16));
      lastX = e.clientX;
      lastY = e.clientY;
      lastT = now;
      applyPos(el);
    });

    const release = () => {
      if (!dragging) return;
      dragging = false;
      if (!rafId && Math.hypot(vx, vy) > 0.2) {
        rafId = requestAnimationFrame(step);
      }
    };
    el.addEventListener("pointerup", release);
    el.addEventListener("pointercancel", release);
  }

  setInterval(attach, 350);
  window.addEventListener("resize", attach);
})();
