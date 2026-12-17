function esc(v) {
  return String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function resolveSeason(setting) {
  if (setting && setting !== 'auto') return setting;
  const m = new Date().getMonth() + 1;
  if (m === 12 || m <= 2) return 'invierno';
  if (m >= 3 && m <= 5) return 'primavera';
  if (m >= 6 && m <= 8) return 'verano';
  return 'otono';
}

function injectSliderStyles() {
  if (document.getElementById('yv-slider-styles')) return;
  const st = document.createElement('style');
  st.id = 'yv-slider-styles';
  st.textContent = [
    '.yv-slider-wrap { position: relative; width: 100%; aspect-ratio: 1280 / 380; min-height: 150px; max-height: 290px; margin: 0 auto 16px; border-radius: 18px; overflow: hidden; background: #0f172a; box-shadow: 0 10px 26px rgba(15,23,42,.18); touch-action: pan-y; }',
    '@media (max-width: 640px) { .yv-slider-wrap { min-height: 120px; max-height: 170px; } }',
    '.yv-slide { position: absolute; inset: 0; opacity: 0; transition: opacity 1.4s ease-in-out; pointer-events: none; will-change: opacity; }',
    '.yv-slide.active { opacity: 1; pointer-events: auto; }',
    '.yv-slide img { display: block; width: 100%; height: 100%; object-fit: cover; object-position: center center; transform-origin: center center; animation: yvKenBurns 11s ease-in-out infinite alternate; }',
    '@keyframes yvKenBurns { 0% { transform: scale(1.0); } 100% { transform: scale(1.035); } }',
    '.yv-slide-grad { position: absolute; inset: 0; background: linear-gradient(90deg, rgba(15,23,42,.78) 0%, rgba(15,23,42,.22) 65%, rgba(15,23,42,.1) 100%); display: flex; flex-direction: column; justify-content: flex-end; padding: 18px 22px; color: #fff; }',
    '.yv-slide-title { font-size: 20px; font-weight: 800; line-height: 1.15; margin: 0 0 4px; text-shadow: 0 2px 8px rgba(0,0,0,.45); }',
    '.yv-slide-sub { font-size: 13px; opacity: .92; margin: 0; max-width: 520px; }',
    '.yv-season-canvas { position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; z-index: 2; }',
  ].join('\n');
  document.head.appendChild(st);
}
function attachSeasonFx(host, getSeason) {
  const canvas = document.createElement('canvas');
  canvas.className = 'yv-season-canvas';
  host.appendChild(canvas);
  const ctx = canvas.getContext('2d');
  const ptr = { x: -999, y: -999, vx: 0, vy: 0, on: false };
  let w = 800, h = 190;
  const resize = () => {
    const r = host.getBoundingClientRect();
    w = canvas.width = Math.max(100, Math.round(r.width));
    h = canvas.height = Math.max(80, Math.round(r.height));
  };
  resize();
  const move = (cx, cy) => {
    const r = host.getBoundingClientRect();
    const nx = cx - r.left, ny = cy - r.top;
    ptr.vx = Math.max(-18, Math.min(18, nx - ptr.x));
    ptr.vy = Math.max(-18, Math.min(18, ny - ptr.y));
    ptr.x = nx; ptr.y = ny; ptr.on = true;
  };
  host.addEventListener('pointermove', (e) => move(e.clientX, e.clientY));
  host.addEventListener('touchmove', (e) => { if (e.touches?.[0]) move(e.touches[0].clientX, e.touches[0].clientY); }, { passive: true });
  host.addEventListener('pointerleave', () => { ptr.on = false; ptr.x = -999; ptr.y = -999; });
  const parts = Array.from({ length: 44 }, () => ({ x: Math.random() * w, y: Math.random() * h, r: 2 + Math.random() * 4.2, vx: 0, vy: 0.7, ang: Math.random() * 6.28, spin: -0.04 + Math.random() * 0.08, tint: Math.floor(Math.random() * 3) }));
  function frame(t) {
    if (!canvas.isConnected) return;
    if (host.clientWidth > 0 && canvas.width !== Math.round(host.clientWidth)) resize();
    ctx.clearRect(0, 0, w, h);
    const s = getSeason();
    if (s === 'verano') {
      const g = ctx.createRadialGradient(w - 86, 44, 6, w - 86, 44, 120 * (1 + Math.sin(t * 0.0025) * 0.08));
      g.addColorStop(0, 'rgba(254,240,138,.82)'); g.addColorStop(1, 'rgba(251,146,60,0)');
      ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    }
    for (const p of parts) {
      if (ptr.on) {
        const dx = p.x - ptr.x, dy = p.y - ptr.y, d = Math.hypot(dx, dy);
        if (d < 78 && d > 0.1) { const f = (1 - d / 78) * 3.8; p.vx += (dx / d) * f + ptr.vx * 0.08; p.vy += (dy / d) * f + ptr.vy * 0.06; }
      }
      p.vx = (p.vx + (s === 'otono' ? 0.04 : Math.sin(t * 0.0015 + p.ang) * 0.02)) * 0.96;
      p.vy += ((s === 'verano' ? -0.38 : 0.85) - p.vy) * 0.03;
      p.x += p.vx; p.y += p.vy; p.ang += p.spin;
      if (p.x < -12) p.x = w + 10; if (p.x > w + 12) p.x = -10;
      if (p.y > h + 12) { p.y = -10; p.x = Math.random() * w; }
      if (p.y < -12 && s === 'verano') { p.y = h + 10; p.x = Math.random() * w; }
      ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.ang);
      ctx.fillStyle = s === 'invierno' ? 'rgba(255,255,255,.88)' : s === 'primavera' ? ['#f9a8d4', '#fbcfe8', '#fff'][p.tint] : s === 'verano' ? 'rgba(254,240,138,.78)' : ['#ea580c', '#f59e0b', '#dc2626'][p.tint];
      ctx.beginPath(); ctx.ellipse(0, 0, p.r * (s === 'otono' || s === 'primavera' ? 1.25 : 0.72), p.r * 0.65, 0, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }
    ptr.vx *= 0.8; ptr.vy *= 0.8;
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}
export function startClientUpdatesSlider() {
  injectSliderStyles();
  let lastSig = '', current = 0, slides = [], seasonSetting = 'auto';

  function render() {
    const header = document.querySelector('#clienteWrap > header.topbar');
    if (!header) return;
    let host = document.getElementById('yv-updates-slider');
    if (!slides.length) { if (host) host.remove(); return; }
    if (!host) {
      host = document.createElement('div');
      host.id = 'yv-updates-slider';
      host.className = 'yv-slider-wrap';
      header.insertAdjacentElement('afterend', host);
      attachSeasonFx(host, () => resolveSeason(seasonSetting));
    }
    if (current >= slides.length) current = 0;
    let stage = host.querySelector('.yv-slides-stage');
    if (!stage) {
      stage = document.createElement('div');
      stage.className = 'yv-slides-stage';
      stage.style.cssText = 'position:absolute;inset:0;z-index:1;';
      host.prepend(stage);
    }
    if (stage.dataset.sig !== lastSig) {
      stage.dataset.sig = lastSig;
      stage.innerHTML = slides.map((s, i) =>
        '<div class="yv-slide ' + (i === current ? 'active' : '') + '"><img src="' + esc(s.image) + '" alt="' + esc(s.title || 'Novedad Yavoy') + '" />' +
        (s.title || s.subtitle ? '<div class="yv-slide-grad">' + (s.title ? '<h3 class="yv-slide-title">' + esc(s.title) + '</h3>' : '') + (s.subtitle ? '<p class="yv-slide-sub">' + esc(s.subtitle) + '</p>' : '') + '</div>' : '') + '</div>'
      ).join('');
    } else {
      stage.querySelectorAll('.yv-slide').forEach((el, i) => el.classList.toggle('active', i === current));
    }
  }

  async function sync() {
    try {
      const d = await (await fetch('/api/updates/slides', { cache: 'no-store' })).json();
      if (!d?.ok || !Array.isArray(d.slides)) return;
      if (d.season) seasonSetting = d.season;
      const sig = d.slides.map((s) => s.id).join('|');
      if (sig !== lastSig) { lastSig = sig; slides = d.slides; render(); }
    } catch {}
  }

  sync();
  setInterval(sync, 4000);
  const id = setInterval(() => { if (slides.length > 1) { current = (current + 1) % slides.length; render(); } }, 4500);
  return () => clearInterval(id);
}
