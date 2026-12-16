(function () {
  if (window.__yavoyOwnerBlockedCardV1) return;
  window.__yavoyOwnerBlockedCardV1 = true;

  const esc = (s) => String(s || "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const notify = (t) => (typeof showToast === "function" ? showToast(t) : alert(t));

  window.yvUnblockClientKey = async function (key) {
    const pin = prompt('Ingresa el PIN de propietario para desbloquear "' + key + '":');
    if (pin === null) return;
    const ownerPin = String(pin).trim();
    if (!ownerPin) return notify("Debes escribir el PIN de propietario.");

    const res = await fetch("/api/owner/unblock-ip", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ key, ownerPin })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.ok) {
      return notify(data.error || "No se pudo desbloquear el acceso.");
    }
    notify("Acceso desbloqueado: " + key);
    renderBlockedBox();
  };

  async function renderBlockedBox() {
    const home = document.getElementById("homeWrap");
    if (!home || getComputedStyle(home).display === "none") return;

    let box = document.getElementById("yvOwnerBlockedBox");
    if (!box) {
      box = document.createElement("section");
      box.id = "yvOwnerBlockedBox";
      box.className = "panel-box";
      box.style.marginTop = "14px";
      home.appendChild(box);
    }

    try {
      const res = await fetch("/api/owner/blocked-ips", { cache: "no-store" });
      const data = await res.json().catch(() => ({}));
      const now = Date.now();
      const list = (Array.isArray(data.blocked) ? data.blocked : []).filter(
        (b) => b.permanent || Number(b.blockedUntil || 0) > now
      );

      if (!list.length) {
        box.innerHTML =
          '<h3 class="section-title">Accesos bloqueados <span class="count-tag">0</span></h3>' +
          '<p style="font-size:12.5px;color:var(--muted);margin:0;">Sin accesos bloqueados en este momento.</p>';
        return;
      }

      box.innerHTML =
        '<h3 class="section-title">Accesos bloqueados <span class="count-tag">' + list.length + '</span></h3>' +
        '<div style="display:grid;gap:8px;">' +
          list.map((b) => {
            const mins = Math.max(1, Math.ceil((Number(b.blockedUntil || 0) - now) / 60000));
            const status = b.permanent ? "Bloqueo permanente" : ("Pausa temporal (" + mins + " min)");
            return '<div style="display:flex;justify-content:space-between;align-items:center;gap:10px;padding:9px 12px;border-radius:12px;background:#fef2f2;border:1px solid #fecaca;">' +
              '<div style="min-width:0;">' +
                '<div style="font-size:13px;font-weight:700;color:#7f1d1d;">' + esc(b.key) + '</div>' +
                '<div style="font-size:11.5px;color:#991b1b;">' + status + ' · Intentos: ' + Number(b.strikes || 0) + '</div>' +
              '</div>' +
              '<button type="button" class="mini-btn" style="background:#16a34a;color:#fff;border-color:#15803d;" onclick="yvUnblockClientKey(\'' + esc(b.key) + '\')">Desbloquear</button>' +
            '</div>';
          }).join("") +
        '</div>';
    } catch (_) {}
  }

  window.addEventListener("DOMContentLoaded", () => {
    renderBlockedBox();
    setInterval(renderBlockedBox, 6000);
  });
})();
