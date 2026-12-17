function esc(v) {
  return String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function injectSliderStyles() {
  if (document.getElementById('yv-slider-styles')) return;
  const st = document.createElement('style');
  st.id = 'yv-slider-styles';
  st.textContent = [
    '.yv-slider-wrap { position: relative; width: 100%; height: 190px; border-radius: 18px; overflow: hidden; margin-bottom: 16px; background: #0f172a; box-shadow: 0 10px 26px rgba(15,23,42,.18); }',
    '@media (max-width: 640px) { .yv-slider-wrap { height: 145px; } }',
    '.yv-slide { position: absolute; inset: 0; opacity: 0; transition: opacity .35s ease; pointer-events: none; }',
    '.yv-slide.active { opacity: 1; pointer-events: auto; }',
    '.yv-slide img { width: 100%; height: 100%; object-fit: cover; transform: scale(1.02); animation: yvKenBurns 11s ease-in-out infinite alternate; }',
    '@keyframes yvKenBurns { 0% { transform: scale(1.02) translate(0%, 0%); } 100% { transform: scale(1.13) translate(-2%, -1.5%); } }',
    '.yv-slide-grad { position: absolute; inset: 0; background: linear-gradient(90deg, rgba(15,23,42,.78) 0%, rgba(15,23,42,.22) 65%, rgba(15,23,42,.1) 100%); display: flex; flex-direction: column; justify-content: flex-end; padding: 18px 22px; color: #fff; }',
    '.yv-slide-title { font-size: 20px; font-weight: 800; line-height: 1.15; margin: 0 0 4px; text-shadow: 0 2px 8px rgba(0,0,0,.45); }',
    '.yv-slide-sub { font-size: 13px; opacity: .92; margin: 0; max-width: 520px; }',
    '.yv-slider-dots { position: absolute; right: 14px; bottom: 12px; display: flex; gap: 6px; z-index: 3; }',
    '.yv-slider-dot { width: 9px; height: 9px; border-radius: 999px; border: 0; padding: 0; background: rgba(255,255,255,.45); cursor: pointer; transition: width .25s, background .25s; }',
    '.yv-slider-dot.active { width: 22px; background: #84cc16; }',
  ].join('\n');
  document.head.appendChild(st);
}

export function startClientUpdatesSlider() {
  injectSliderStyles();
  let lastSig = '';
  let current = 0;
  let slides = [];
  let rotateId = null;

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
    }
    if (current >= slides.length) current = 0;
    host.innerHTML =
      slides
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
        .join('') +
      (slides.length > 1
        ? '<div class="yv-slider-dots">' +
          slides
            .map(
              (_, i) =>
                '<button type="button" class="yv-slider-dot ' +
                (i === current ? 'active' : '') +
                '" data-idx="' + i + '"></button>'
            )
            .join('') +
          '</div>'
        : '');

    host.querySelectorAll('.yv-slider-dot').forEach((d) => {
      d.onclick = () => {
        current = Number(d.dataset.idx) || 0;
        render();
      };
    });
  }

  async function sync() {
    try {
      const res = await fetch('/api/updates/slides', { cache: 'no-store' });
      const data = await res.json();
      if (!data || !data.ok || !Array.isArray(data.slides)) return;
      const sig = data.slides.map((s) => s.id).join('|');
      if (sig !== lastSig) {
        lastSig = sig;
        slides = data.slides;
        render();
      }
    } catch {}
  }

  sync();
  setInterval(sync, 5000);
  rotateId = setInterval(() => {
    if (slides.length > 1) {
      current = (current + 1) % slides.length;
      render();
    }
  }, 1000);
  return () => clearInterval(rotateId);
}
