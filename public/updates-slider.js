function esc(v) {
  return String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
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
    '.yv-slider-wrap { position: relative; width: 100%; height: 190px; border-radius: 18px; overflow: hidden; margin-bottom: 16px; background: #0f172a; box-shadow: 0 10px 26px rgba(15,23,42,.18); touch-action: pan-y; }',
    '@media (max-width: 640px) { .yv-slider-wrap { height: 145px; } }',
    '.yv-slide { position: absolute; inset: 0; opacity: 0; transition: opacity 1.4s ease-in-out; pointer-events: none; will-change: opacity; }',
    '.yv-slide.active { opacity: 1; pointer-events: auto; }',
    '.yv-slide img { width: 100%; height: 100%; object-fit: cover; transform: scale(1.02); animation: yvKenBurns 11s ease-in-out infinite alternate; }',
    '@keyframes yvKenBurns { 0% { transform: scale(1.02) translate(0%, 0%); } 100% { transform: scale(1.13) translate(-2%, -1.5%); } }',
    '.yv-slide-grad { position: absolute; inset: 0; background: linear-gradient(90deg, rgba(15,23,42,.78) 0%, rgba(15,23,42,.22) 65%, rgba(15,23,42,.1) 100%); display: flex; flex-direction: column; justify-content: flex-end; padding: 18px 22px; color: #fff; }',
    '.yv-slide-title { font-size: 20px; font-weight: 800; line-height: 1.15; margin: 0 0 4px; text-shadow: 0 2px 8px rgba(0,0,0,.45); }',
    '.yv-slide-sub { font-size: 13px; opacity: .92; margin: 0; max-width: 520px; }',
    '.yv-season-canvas { position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; z-index: 2; }',
    '.yv-slider-dots { position: absolute; right: 14px; bottom: 12px; display: flex; gap: 6px; z-index: 4; }',
    '.yv-slider-dot { width: 9px; height: 9px; border-radius: 999px; border: 0; padding: 0; background: rgba(255,255,255,.45); cursor: pointer; transition: width .25s, background .25s; }',
    '.yv-slider-dot.active { width: 22px; background: #84cc16; }',
  ].join('\n');
  document.head.appendChild(st);
}
function attachSeasonFx(host, getActiveSeason) {
  const canvas = document.createElement('canvas');
  canvas.className = 'yv-season-canvas';
  host.appendChild(canvas);
  const ctx = canvas.getContext('2d');
  const pointer = { x: -999, y: -999, vx: 0, vy: 0, active: false };
  let w = 800;
  let h = 190;

  function resize() {
    const r = host.getBoundingClientRect();
    w = Math.max(100, Math.round(r.width));
    h = Math.max(80, Math.round(r.height));
    canvas.width = w;
    canvas.height = h;
  }
  resize();

  const onMove = (clientX, clientY) => {
    const r = host.getBoundingClientRect();
    const nx = clientX - r.left;
    const ny = clientY - r.top;
    pointer.vx = Math.max(-18, Math.min(18, nx - pointer.x));
    pointer.vy = Math.max(-18, Math.min(18, ny - pointer.y));
    pointer.x = nx;
    pointer.y = ny;
    pointer.active = true;
  };

  host.addEventListener('pointermove', (e) => onMove(e.clientX, e.clientY));
  host.addEventListener('touchmove', (e) => {
    if (e.touches && e.touches[0]) onMove(e.touches[0].clientX, e.touches[0].clientY);
  }, { passive: true });
  host.addEventListener('pointerleave', () => {
    pointer.active = false;
    pointer.x = -999;
    pointer.y = -999;
  });

  const particles = Array.from({ length: 46 }, () => ({
    x: Math.random() * w,
    y: Math.random() * h,
    r: 2 + Math.random() * 4.5,
    vx: -0.4 + Math.random() * 0.8,
    vy: 0.45 + Math.random() * 1.15,
    ang: Math.random() * Math.PI * 2,
    spin: -0.04 + Math.random() * 0.08,
    tint: Math.floor(Math.random() * 3),
  }));

  function frame(t) {
    if (!canvas.isConnected) return;
    if (canvas.width !== Math.round(host.clientWidth) && host.clientWidth > 0) resize();
    ctx.clearRect(0, 0, w, h);
    const season = getActiveSeason();

    if (season === 'verano') {
      const pulse = 1 + Math.sin(t * 0.0025) * 0.08;
      const g = ctx.createRadialGradient(w - 86, 44, 6, w - 86, 44, 120 * pulse);
      g.addColorStop(0, 'rgba(254, 240, 138, 0.82)');
      g.addColorStop(0.35, 'rgba(250, 204, 21, 0.35)');
      g.addColorStop(1, 'rgba(251, 146, 60, 0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
    }

    for (const p of particles) {
      if (pointer.active) {
        const dx = p.x - pointer.x;
        const dy = p.y - pointer.y;
        const dist = Math.hypot(dx, dy);
        if (dist < 78 && dist > 0.1) {
          const force = (1 - dist / 78) * 3.8;
          p.vx += (dx / dist) * force + pointer.vx * 0.08;
          p.vy += (dy / dist) * force + pointer.vy * 0.06;
        }
      }

      if (season === 'invierno') {
        p.vx += Math.sin(t * 0.001 + p.ang) * 0.015;
        p.vy += (0.85 - p.vy) * 0.03;
      } else if (season === 'primavera') {
        p.vx += Math.sin(t * 0.0022 + p.ang) * 0.04;
        p.vy += (0.65 - p.vy) * 0.03;
      } else if (season === 'verano') {
        p.vx += Math.cos(t * 0.0018 + p.ang) * 0.025;
        p.vy += (-0.38 - p.vy) * 0.03;
      } else {
        p.vx += (0.95 + Math.sin(t * 0.002 + p.ang) * 0.45 - p.vx) * 0.025;
        p.vy += (0.92 - p.vy) * 0.03;
      }

      p.vx *= 0.96;
      p.x += p.vx;
      p.y += p.vy;
      p.ang += p.spin;

      if (p.x < -12) p.x = w + 10;
      if (p.x > w + 12) p.x = -10;
      if (p.y > h + 12) { p.y = -10; p.x = Math.random() * w; }
      if (p.y < -12 && season === 'verano') { p.y = h + 10; p.x = Math.random() * w; }

      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.ang);

      if (season === 'invierno') {
        ctx.fillStyle = 'rgba(255,255,255,0.88)';
        ctx.beginPath();
        ctx.arc(0, 0, p.r * 0.72, 0, Math.PI * 2);
        ctx.fill();
      } else if (season === 'primavera') {
        ctx.fillStyle = ['#f9a8d4', '#fbcfe8', '#ffffff'][p.tint];
        ctx.beginPath();
        ctx.ellipse(0, 0, p.r * 1.15, p.r * 0.62, 0, 0, Math.PI * 2);
        ctx.fill();
      } else if (season === 'verano') {
        ctx.fillStyle = ['rgba(254,240,138,.78)', 'rgba(253,186,116,.68)', 'rgba(255,255,255,.65)'][p.tint];
        ctx.beginPath();
        ctx.arc(0, 0, p.r * 0.68, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillStyle = ['#ea580c', '#f59e0b', '#dc2626'][p.tint];
        ctx.beginPath();
        ctx.ellipse(0, 0, p.r * 1.35, p.r * 0.65, 0.3, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    pointer.vx *= 0.8;
    pointer.vy *= 0.8;
    requestAnimationFrame(frame);
  }

  requestAnimationFrame(frame);
}

export function startClientUpdatesSlider() {
  injectSliderStyles();
  let lastSig = '';
  let current = 0;
  let slides = [];
  let seasonSetting = 'auto';

  function render() {
    const header = document.querySelector('#clienteWrap > header.topbar');
    if (!header) return;
    let host = document.getElementById('yv-updates-slider');
    if (!slides.length) {
      if (host) host.remove();
      return;
    }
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
      stage.innerHTML = slides
        .map(
          (s, i) =>
            '<div class="yv-slide ' + (i === current ? 'active' : '') + '">' +
            '<img src="' + esc(s.image) + '" alt="' + esc(s.title || 'Novedad Yavoy') + '" />' +
            (s.title || s.subtitle
              ? '<div class="yv-slide-grad">' +
                (s.title ? '<h3 class="yv-slide-title">' + esc(s.title) + '</h3>' : '') +
                (s.subtitle ? '<p class="yv-slide-sub">' + esc(s.subtitle) + '</p>' : '') +
                '</div>'
              : '') +
            '</div>'
        )
        .join('');
    } else {
      stage.querySelectorAll('.yv-slide').forEach((el, i) => {
        el.classList.toggle('active', i === current);
      });
    }

    let dots = host.querySelector('.yv-slider-dots');
    if (dots) dots.remove();
    if (slides.length > 1) {
      dots = document.createElement('div');
      dots.className = 'yv-slider-dots';
      dots.innerHTML = slides
        .map(
          (_, i) =>
            '<button type="button" class="yv-slider-dot ' +
            (i === current ? 'active' : '') +
            '" data-idx="' + i + '"></button>'
        )
        .join('');
      dots.querySelectorAll('.yv-slider-dot').forEach((d) => {
        d.onclick = () => {
          current = Number(d.dataset.idx) || 0;
          render();
        };
      });
      host.appendChild(dots);
    }
  }

  async function sync() {
    try {
      const res = await fetch('/api/updates/slides', { cache: 'no-store' });
      const data = await res.json();
      if (!data || !data.ok || !Array.isArray(data.slides)) return;
      if (data.season) seasonSetting = data.season;
      const sig = data.slides.map((s) => s.id).join('|');
      if (sig !== lastSig) {
        lastSig = sig;
        slides = data.slides;
        render();
      }
    } catch {}
  }

  sync();
  setInterval(sync, 4000);
  const rotateId = setInterval(() => {
    if (slides.length > 1) {
      current = (current + 1) % slides.length;
      render();
    }
  }, 4500);
  return () => clearInterval(rotateId);
}
