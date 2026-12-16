(function () {
  if (window.__yavoyStoreMenuToggle) return;
  window.__yavoyStoreMenuToggle = true;

  const esc = (s) => String(s || "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const cop = (n) => "$" + Number(n || 0).toLocaleString("es-CO");
  const notify = (t) => (typeof showToast === "function" ? showToast(t) : alert(t));

  window.yvToggleMenuItem = async function (id, name, nextAvailable) {
    const res = await fetch("/api/menu/toggle", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, name, available: Boolean(nextAvailable) })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.ok) {
      notify(data.error || "No se pudo actualizar el producto.");
      return;
    }
    notify(name + ": " + (nextAvailable ? "Disponible" : "Agotado"));
    renderStoreMenuBox();
  };

  async function renderStoreMenuBox() {
    const home = document.getElementById("homeWrap");
    if (!home || getComputedStyle(home).display === "none") return;

    let box = document.getElementById("yvStoreMenuBox");
    if (!box) {
      box = document.createElement("section");
      box.id = "yvStoreMenuBox";
      box.className = "panel-box";
      box.style.marginTop = "14px";
      home.appendChild(box);
    }

    try {
      const res = await fetch("/api/menu", { cache: "no-store" });
      const data = await res.json().catch(() => ({}));
      const items = Array.isArray(data.items) ? data.items : [];

      if (!items.length) {
        box.innerHTML = '<h3 class="section-title">Disponibilidad del menú</h3><p style="font-size:13px;color:var(--muted);">No hay productos cargados en menu_rapido.json.</p>';
        return;
      }

      box.innerHTML =
        '<h3 class="section-title">Disponibilidad del menú <span class="count-tag">' + items.length + '</span></h3>' +
        '<div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:10px;">' +
          items.map((it) => {
            const ok = it.available !== false;
            return '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;padding:10px 12px;border-radius:12px;border:1px solid ' + (ok ? '#bbf7d0' : '#cbd5e1') + ';background:' + (ok ? '#f0fdf4' : '#f1f5f9') + ';">' +
              '<div style="min-width:0;">' +
                '<div style="font-size:13px;font-weight:700;color:' + (ok ? '#0f172a' : '#64748b') + ';white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">' + esc(it.name) + '</div>' +
                '<div style="font-size:11.5px;color:#64748b;">' + cop(it.price) + ' · ' + (ok ? 'Disponible' : 'Agotado') + '</div>' +
              '</div>' +
              '<button type="button" class="mini-btn' + (ok ? ' ok' : '') + '" onclick="yvToggleMenuItem(\'' + esc(it.id) + '\', \'' + esc(it.name) + '\', ' + (!ok) + ')">' +
                (ok ? 'Disponible' : 'Agotado') +
              '</button>' +
            '</div>';
          }).join("") +
        '</div>';
    } catch (_) {}
  }

  window.addEventListener("DOMContentLoaded", () => {
    renderStoreMenuBox();
    setInterval(renderStoreMenuBox, 5000);
  });
})();
