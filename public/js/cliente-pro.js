(function () {
  if (window.__yvKillOldCliMenu) return;
  window.__yvKillOldCliMenu = true;
  const noop = function () {};
  ["renderCliMenu", "renderClientMenu", "renderMenuCliente"].forEach((fn) => {
    try {
      Object.defineProperty(window, fn, {
        configurable: true,
        get: () => noop,
        set: () => {}
      });
    } catch (_) {
      window[fn] = noop;
    }
  });
})();

(function () {
  if (window.__yavoyClienteProV1) return;
  window.__yavoyClienteProV1 = true;

  const cop = (n) => "$" + Number(n || 0).toLocaleString("es-CO");
  const esc = (s) => String(s || "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  let catalog = [];
  let cart = [];
  let activeCat = "todos";
  let liveQuote = { deliveryFee: 6500, distanceKm: 2.0, rainFee: 0, nightFee: 0 };
  let lastOrder = null;

  function ensureStyles() {
    if (document.getElementById("yvCliStyles")) return;
    const st = document.createElement("style");
    st.id = "yvCliStyles";
    st.textContent = `
      .yv-cli-avatar{display:inline-flex;align-items:center;justify-content:center;width:36px;height:36px;border-radius:999px;background:linear-gradient(135deg,#059669,#0f172a);color:#fff;font-weight:800;font-size:15px;margin-right:8px;flex:none;box-shadow:0 4px 12px rgba(15,23,42,.18)}
      .food-card.sold-out{background:#f1f5f9 !important;border-color:#cbd5e1 !important;color:#64748b !important;filter:grayscale(1);opacity:.78}
      .yv-sold-tag{display:inline-block;padding:4px 10px;border-radius:999px;background:#e2e8f0;color:#475569;font-size:11px;font-weight:800;text-transform:uppercase}
      .yv-consent{display:flex;gap:8px;align-items:flex-start;font-size:11.5px;color:#334155;line-height:1.35;margin:6px 0 8px;text-align:left}
      .yv-consent a{color:#059669;font-weight:700;text-decoration:underline}
    `;
    document.head.appendChild(st);
  }

  function paintAvatar() {
    const nameEl = document.getElementById("cliNameDisplay");
    if (!nameEl || !nameEl.parentElement) return;
    const initial = ((nameEl.textContent || "C").trim()[0] || "C").toUpperCase();
    let av = document.getElementById("yvCliAvatar");
    if (!av) {
      av = document.createElement("span");
      av.id = "yvCliAvatar";
      av.className = "yv-cli-avatar";
      nameEl.parentElement.style.display = "flex";
      nameEl.parentElement.style.alignItems = "center";
      nameEl.parentElement.style.justifyContent = "flex-end";
      const textWrap = document.createElement("div");
      textWrap.style.textAlign = "right";
      const emailEl = document.getElementById("cliEmailDisplay");
      nameEl.parentNode.insertBefore(av, nameEl);
      textWrap.appendChild(nameEl);
      if (emailEl) textWrap.appendChild(emailEl);
      av.parentNode.appendChild(textWrap);
    }
    av.textContent = initial;
  }

  function ensureMenuButton() {
    const group = document.getElementById("cliCatGroup");
    if (!group || document.getElementById("cliOpenStoreMenuBtn")) return;
    const btn = document.createElement("button");
    btn.id = "cliOpenStoreMenuBtn";
    btn.type = "button";
    btn.className = "chip-btn";
    btn.textContent = "Menú de tienda";
    btn.addEventListener("click", async () => {
      activeCat = "todos";
      await loadMenu();
      document.getElementById("cliMenuGrid")?.scrollIntoView({ behavior: "smooth", block: "center" });
    });
    group.prepend(btn);
  }

  async function loadMenu() {
    try {
      const res = await fetch("/api/menu", { cache: "no-store" });
      const data = await res.json().catch(() => ({}));
      if (Array.isArray(data.items) && data.items.length) {
        catalog = data.items;
      } else { catalog = []; }
    } catch (_) {}
    const beforeLen = cart.length;
    cart = cart.filter((c) => {
      const match = catalog.find((m) => String(m.id) === String(c.id));
      return !match || match.available !== false;
    });
    if (cart.length !== beforeLen) {
      renderCart();
      if (typeof showToast === "function") {
        showToast("Un producto de tu carrito se marcó como agotado y fue retirado.");
      }
    }
    if (Array.isArray(catalog) && catalog.length) {
      catalog = catalog.filter((m) => !/burger barrio/i.test(String(m.store || "")));
    }
    renderMenu();
  }
  function renderMenu() {
    const grid = document.getElementById("cliMenuGrid");
    if (!grid) return;
    const list = activeCat === "todos"
      ? catalog
      : catalog.filter((m) => String(m.cat || "").toLowerCase().includes(activeCat));
    if (!list.length) {
      grid.innerHTML = '<p style="font-size:13px;color:var(--muted);">No hay productos en esta categoría.</p>';
      return;
    }
    grid.innerHTML = list.map((m) => {
      const ok = m.available !== false;
      const photo = m.image
        ? '<div class="yv-food-media"><img src="' + m.image + '" alt="' + esc(m.name) + '" /></div>'
        : '';
      return '<div class="food-card yv-3d-card' + (ok ? "" : " sold-out") + '">' +
        photo +
        '<div>' +
          '<div class="food-store">' + esc(m.store || "Tienda") + '</div>' +
          '<div class="food-name">' + esc(m.name) + '</div>' +
          '<div class="food-desc">' + esc(m.desc) + '</div>' +
        '</div>' +
        '<div class="food-bottom">' +
          '<span class="food-price">' + cop(m.price) + '</span>' +
          (ok
            ? '<button class="act-btn primary" type="button" onclick="yvCliAdd(\'' + esc(m.id) + '\')">+ Pedir</button>'
            : '<span class="yv-sold-tag">Agotado</span>') +
        '</div>' +
      '</div>';
    }).join("");
  }

  window.yvCliAdd = function (id) {
    const found = catalog.find((m) => String(m.id) === String(id) && m.available !== false);
    if (!found) return;
    cart.push(found);
    renderCart();
  };

  window.yvCliRem = function (idx) {
    cart.splice(idx, 1);
    renderCart();
  };

  async function refreshQuote() {
    const addr = (document.getElementById("cliAddrText")?.textContent || "Dosquebradas").trim();
    try {
      const res = await fetch("/api/tariff/quote", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ storeId: "tienda-ferre", neighborhood: addr })
      });
      const data = await res.json().catch(() => ({}));
      if (data.ok && data.quote) liveQuote = data.quote;
    } catch (_) {}
    renderCart();
  }

  function renderCart() {
    const listEl = document.getElementById("cliCartList");
    const countEl = document.getElementById("cliCartCount");
    const totalEl = document.getElementById("cliCartTotal");
    const kpiEl = document.getElementById("cliCartKpi");
    if (!listEl) return;

    const sub = cart.reduce((s, c) => s + Number(c.price || 0), 0);
    const fee = cart.length ? Number(liveQuote.deliveryFee || 6500) : 0;
    if (countEl) countEl.textContent = cart.length + (cart.length === 1 ? " ítem" : " ítems");
    if (kpiEl) kpiEl.textContent = cop(sub);

    const envRow = totalEl?.parentElement?.previousElementSibling;
    if (envRow && /env[ií]o/i.test(envRow.textContent || "")) {
      const spanVal = envRow.querySelector("span:last-child, strong");
      if (spanVal) spanVal.textContent = cop(fee);
    }

    if (!cart.length) {
      listEl.innerHTML = "Sin productos aún.";
      if (totalEl) totalEl.textContent = "$0";
      return;
    }

    listEl.innerHTML = cart.map((c, i) =>
      '<div class="cart-row"><span>' + esc(c.name) + '</span>' +
      '<div><strong>' + cop(c.price) + '</strong> ' +
      '<button type="button" style="border:none;background:none;color:#dc2626;cursor:pointer;font-weight:700;" onclick="yvCliRem(' + i + ')">✕</button></div></div>'
    ).join("");
    if (totalEl) totalEl.textContent = cop(sub + fee);
  }
  async function syncClientOrder() {
    const wrap = document.getElementById("clienteWrap");
    if (!wrap || getComputedStyle(wrap).display === "none") return;
    paintAvatar();

    const email = (document.getElementById("cliEmailDisplay")?.textContent || "").trim().toLowerCase();
    try {
      const res = await fetch("/api/domicilios", { cache: "no-store" });
      const raw = await res.json().catch(() => []);
      const orders = (Array.isArray(raw) ? raw : []).filter(
        (d) => !d.cancelled && String(d.dispatchStatus || "").toLowerCase() !== "cancelled"
      );
      const mine = orders.filter((d) => email && String(d.clientEmail || "").toLowerCase() === email);
      lastOrder = mine[0] || null;

      const estadoEl = document.getElementById("cliEstadoKpi");
      const pinEl = document.getElementById("cliPinKpi");
      const tagEl = document.getElementById("cliOrderTag");
      const timeCard = estadoEl?.closest(".dash-kpis")?.children[1]?.querySelector(".kpi-val");

      if (!lastOrder) {
        if (estadoEl) estadoEl.textContent = "Sin pedido";
        if (pinEl) pinEl.textContent = "----";
        if (tagEl) tagEl.textContent = "Sin orden";
        if (timeCard) timeCard.textContent = "--";
        return;
      }

      const st = String(lastOrder.dispatchStatus || "Confirmado");
      if (estadoEl) estadoEl.textContent = st;
      if (pinEl) pinEl.textContent = String(lastOrder.deliveryPin || "----");
      if (tagEl) tagEl.textContent = "#" + lastOrder.orderId;
      if (timeCard) {
        const mins = lastOrder.pickedUpAtMs
          ? Math.max(1, 20 - Math.floor((Date.now() - Number(lastOrder.pickedUpAtMs)) / 60000))
          : 20;
        timeCard.textContent = st.toLowerCase().includes("entregado") ? "Listo" : mins + " min";
      }
    } catch (_) {}
  }

  function injectColombiaConsent() {
    const form = document.getElementById("regCliForm");
    if (!form || form.dataset.yvLegalClean === "1") return;
    form.dataset.yvLegalClean = "1";

    const submitBtn = form.querySelector('button[type="submit"]');

    if (!document.getElementById("regCliTerms")) {
      const termsLabel = document.createElement("label");
      termsLabel.className = "yv-consent";
      termsLabel.innerHTML =
        '<input id="regCliTerms" type="checkbox" required style="margin-top:2px;" />' +
        '<span>Acepto los <a href="/terminos.html" target="_blank" rel="noopener">Términos y Condiciones</a> del servicio de domicilios de ¡Ya voy!.</span>';
      if (submitBtn) form.insertBefore(termsLabel, submitBtn);
      else form.appendChild(termsLabel);
    }

    if (!document.getElementById("regCliConsent")) {
      const dataLabel = document.createElement("label");
      dataLabel.className = "yv-consent";
      dataLabel.innerHTML =
        '<input id="regCliConsent" type="checkbox" required style="margin-top:2px;" />' +
        '<span>Autorizo de forma previa e informada el tratamiento de mis datos personales (Ley 1581 de 2012), según la ' +
        '<a href="/privacidad.html" target="_blank" rel="noopener">Política de Privacidad</a>.</span>';
      if (submitBtn) form.insertBefore(dataLabel, submitBtn);
      else form.appendChild(dataLabel);
    }

    let statusBox = document.getElementById("yvRegOtpMsg");
    if (!statusBox) {
      statusBox = document.createElement("div");
      statusBox.id = "yvRegOtpMsg";
      statusBox.style.cssText = "font-size:12px;font-weight:700;margin:6px 0;min-height:16px;color:#0f172a;";
      if (submitBtn) form.insertBefore(statusBox, submitBtn);
      else form.appendChild(statusBox);
    }

    const sendCodeBtn = Array.from(form.querySelectorAll("button")).find((b) =>
      /enviar c[oó]digo/i.test(b.textContent || "")
    );
    if (sendCodeBtn) {
      sendCodeBtn.type = "button";
      sendCodeBtn.addEventListener("click", async (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (e.stopImmediatePropagation) e.stopImmediatePropagation();

        const email = (document.getElementById("regCliEmail")?.value || "").trim();
        if (!email || !email.includes("@")) {
          statusBox.style.color = "#b91c1c";
          statusBox.textContent = "Escribe primero tu correo electrónico válido.";
          document.getElementById("regCliEmail")?.focus();
          return;
        }

        sendCodeBtn.disabled = true;
        statusBox.style.color = "#334155";
        statusBox.textContent = "Enviando código a " + email + "...";
        try {
          const res = await fetch("/api/auth/request-otp", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ role: "cliente", purpose: "register", email })
          });
          const data = await res.json().catch(() => ({}));
          if (!res.ok || !data.ok) {
            statusBox.style.color = "#b91c1c";
            statusBox.textContent = data.error || "No se pudo enviar el código al correo.";
          } else {
            statusBox.style.color = "#166534";
            statusBox.textContent = data.message || "Código enviado a tu correo. Revisa bandeja o spam.";
          }
        } catch (_) {
          statusBox.style.color = "#b91c1c";
          statusBox.textContent = "Error de conexión al enviar el código.";
        } finally {
          sendCodeBtn.disabled = false;
        }
      }, true);
    }

    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.stopImmediatePropagation) e.stopImmediatePropagation();

      statusBox.textContent = "";
      const res = await fetch("/api/cliente/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: document.getElementById("regCliName")?.value.trim(),
          email: document.getElementById("regCliEmail")?.value.trim(),
          phone: document.getElementById("regCliPhone")?.value.trim(),
          addr: document.getElementById("regCliAddr")?.value.trim(),
          password: document.getElementById("regCliPass")?.value.trim(),
          otp: document.getElementById("regCliOtp")?.value.trim(),
          termsAccepted: Boolean(document.getElementById("regCliTerms")?.checked),
          dataConsent: Boolean(document.getElementById("regCliConsent")?.checked)
        })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        statusBox.style.color = "#b91c1c";
        statusBox.textContent = data.error || "No se pudo completar el registro.";
        return;
      }
      if (typeof closeAuthModal === "function") closeAuthModal();
      if (typeof showToast === "function") showToast("Cuenta confirmada y registrada.");
      if (typeof enterClientePanel === "function") enterClientePanel(data.client);
    }, true);
  }

  function bindClientButtons() {
    const confirmBtn = document.getElementById("cliConfirmOrderBtn");
    if (confirmBtn && !confirmBtn.dataset.proBound) {
      confirmBtn.dataset.proBound = "1";
      confirmBtn.addEventListener("click", async (e) => {
        e.preventDefault();
        e.stopImmediatePropagation();
        if (!cart.length) {
          if (typeof showToast === "function") showToast("Agrega productos disponibles al carrito primero.");
          return;
        }
        const sub = cart.reduce((s, c) => s + Number(c.price || 0), 0);
        const addr = (document.getElementById("cliAddrText")?.textContent || "Dosquebradas").trim();
        const clientName = (document.getElementById("cliNameDisplay")?.textContent || "Cliente").trim();
        const clientEmail = (document.getElementById("cliEmailDisplay")?.textContent || "").trim();
        const itemsSummary = cart.map((c) => c.name).join(", ");

        const res = await fetch("/api/stores/tienda-ferre/assign-delivery", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            neighborhood: addr,
            clientName,
            clientEmail,
            itemsSummary,
            orderTotal: sub,
            dispatchStatus: "Recogiendo"
          })
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data.ok) {
          if (typeof showToast === "function") showToast(data.error || "La tienda debe abrir turno primero.");
          return;
        }
        cart = [];
        renderCart();
        if (typeof showToast === "function") {
          showToast("Pedido " + data.delivery.orderId + " enviado · PIN: " + data.delivery.deliveryPin);
        }
        syncClientOrder();
      }, true);
    }

    const repeatBtn = document.getElementById("cliRepeatBtn");
    if (repeatBtn && !repeatBtn.dataset.proBound) {
      repeatBtn.dataset.proBound = "1";
      repeatBtn.addEventListener("click", (e) => {
        e.preventDefault();
        e.stopImmediatePropagation();
        const avail = catalog.filter((m) => m.available !== false);
        if (lastOrder && lastOrder.itemsSummary) {
          const names = String(lastOrder.itemsSummary).toLowerCase();
          const matched = avail.filter((m) => names.includes(String(m.name || "").toLowerCase()));
          cart = matched.length ? matched : avail.slice(0, 1);
        } else {
          cart = avail.slice(0, 1);
        }
        renderCart();
      }, true);
    }
  }

  window.addEventListener("DOMContentLoaded", () => {
    ensureStyles();
    ensureMenuButton();
    loadMenu();
    refreshQuote();
    syncClientOrder();
    bindClientButtons();

    document.getElementById("cliCatGroup")?.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-cat]");
      if (!btn) return;
      activeCat = String(btn.dataset.cat || "todos").toLowerCase();
      renderMenu();
    });

    window.__yvCliAutoMenuTimer = setInterval(() => {
      const wrap = document.getElementById("clienteWrap");
      if (wrap && getComputedStyle(wrap).display !== "none") loadMenu();
    }, 5000);

    setInterval(() => {
      injectColombiaConsent();
      ensureMenuButton();
      bindClientButtons();
      syncClientOrder();
    }, 3500);
  });
})();


(function () {
  if (window.__yvCliTrackAndGpsV2) return;
  window.__yvCliTrackAndGpsV2 = true;

  let gpsCoords = null;

  const st = document.createElement("style");
  st.textContent = `
    .yv-cli-track{margin:12px 0 14px;padding:12px 12px 10px;border-radius:14px;background:#f8fafc;border:1px solid #e2e8f0}
    .yv-cli-rail{position:relative;height:7px;border-radius:999px;background:#e2e8f0;margin:14px 8px 10px}
    .yv-cli-fill{height:100%;border-radius:999px;background:linear-gradient(90deg,#10b981,#22c55e,#86efac);background-size:200% 100%;animation:yvCliGlow 2.2s linear infinite;transition:width .65s cubic-bezier(.22,1,.36,1)}
    .yv-cli-rider{position:absolute;top:-17px;transform:translateX(-50%);width:24px;height:20px;transition:left .7s cubic-bezier(.22,1,.36,1);animation:yvCliBob 1s ease-in-out infinite alternate}
    .yv-cli-rider.idle{animation:none;opacity:.45}
    .yv-cli-labels{display:grid;grid-template-columns:repeat(4,1fr);gap:4px;text-align:center;font-size:10.5px;font-weight:700;color:#94a3b8}
    .yv-cli-labels span.on{color:#047857}
    .yv-cli-labels span.now{color:#0f172a}
    @keyframes yvCliBob{from{transform:translate(-50%,0)}to{transform:translate(-50%,-3px)}}
    @keyframes yvCliGlow{0%{background-position:0% 50%}100%{background-position:200% 50%}}
    @media (prefers-reduced-motion:reduce){.yv-cli-rider,.yv-cli-fill{animation:none !important;transition:none !important}}
  `;
  document.head.appendChild(st);

  function stageIndex(statusText, hasOrder) {
    if (!hasOrder) return -1;
    const s = String(statusText || "").toLowerCase();
    if (s.includes("entregado")) return 3;
    if (s.includes("ruta") || s.includes("llegando") || s.includes("camino")) return 2;
    if (s.includes("tienda") || s.includes("recog") || s.includes("prepar")) return 1;
    return 0;
  }

  function updateTrackerAndZeroTotal() {
    const wrap = document.getElementById("clienteWrap");
    if (!wrap || getComputedStyle(wrap).display === "none") return;

    const countText = (document.getElementById("cliCartCount")?.textContent || "").trim();
    const totalEl = document.getElementById("cliCartTotal");
    if (totalEl && /^0\b/.test(countText) && totalEl.textContent !== "$0") {
      totalEl.textContent = "$0";
    }

    const tagText = (document.getElementById("cliOrderTag")?.textContent || "").trim();
    const estadoText = (document.getElementById("cliEstadoKpi")?.textContent || "").trim();
    const hasOrder = tagText.startsWith("#");
    const step = stageIndex(estadoText, hasOrder);
    const pctMap = { "-1": 0, 0: 14, 1: 38, 2: 72, 3: 100 };
    const pct = pctMap[step];

    const oldRow = Array.from(wrap.querySelectorAll("div")).find((el) => {
      if (el.id === "yvCliModernTrack" || el.children.length !== 4) return false;
      const txt = (el.textContent || "").toLowerCase();
      return txt.includes("confirmado") && txt.includes("en tienda") && txt.includes("en ruta") && txt.includes("entregado");
    });

    let box = document.getElementById("yvCliModernTrack");
    if (oldRow && !box) {
      box = document.createElement("div");
      box.id = "yvCliModernTrack";
      box.className = "yv-cli-track";
      oldRow.replaceWith(box);
    }
    if (!box) return;

    const labels = ["Confirmado", "En tienda", "En ruta", "Entregado"];
    const bikeSvg = '<svg viewBox="0 0 28 22" width="24" height="20" fill="none"><circle cx="6" cy="17" r="4" stroke="#0f172a" stroke-width="2.2" fill="#fff"/><circle cx="22" cy="17" r="4" stroke="#0f172a" stroke-width="2.2" fill="#fff"/><path d="M6 17l5-7h6l4 7M11 10l-2-4H6M17 10l2-4h3" stroke="#10b981" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>';

    box.innerHTML =
      '<div class="yv-cli-rail">' +
        '<div class="yv-cli-fill" style="width:' + pct + '%"></div>' +
        '<span class="yv-cli-rider' + (hasOrder && step < 3 ? "" : " idle") + '" style="left:' + Math.max(4, pct) + '%">' + bikeSvg + '</span>' +
      '</div>' +
      '<div class="yv-cli-labels">' +
        labels.map((lb, idx) =>
          '<span class="' + (idx <= step ? "on" : "") + (idx === step ? " now" : "") + '">' + lb + '</span>'
        ).join("") +
      '</div>';
  }

  async function locateClientByGps(btn) {
    const addrEl = document.getElementById("cliAddrText");
    if (!navigator.geolocation) {
      if (typeof showToast === "function") showToast("Tu dispositivo no permite GPS.");
      return;
    }
    const prevLabel = btn ? btn.textContent : "";
    if (btn) {
      btn.disabled = true;
      btn.textContent = "Buscando GPS...";
    }
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const lat = Number(pos.coords.latitude.toFixed(6));
        const lng = Number(pos.coords.longitude.toFixed(6));
        gpsCoords = { lat, lng };
        let resolved = "GPS " + lat.toFixed(4) + ", " + lng.toFixed(4);
        try {
          const geoUrl = "https://" + "nominatim." + "openstreetmap.org/reverse?format=jsonv2&accept-language=es&lat=" + lat + "&lon=" + lng;
          const r = await fetch(geoUrl);
          const g = await r.json().catch(() => ({}));
          const a = g.address || {};
          const parts = [
            a.road ? (a.road + (a.house_number ? " #" + a.house_number : "")) : "",
            a.neighbourhood || a.suburb || a.quarter || a.residential || "",
            a.city || a.town || a.municipality || ""
          ].filter(Boolean);
          if (parts.length) resolved = parts.join(", ");
          else if (g.display_name) resolved = String(g.display_name).split(",").slice(0, 3).join(", ");
        } catch (_) {}

        if (addrEl) addrEl.textContent = resolved;
        if (typeof showToast === "function") showToast("Ubicación actualizada: " + resolved);
        fetch("/api/tariff/quote", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ storeId: "tienda-ferre", neighborhood: resolved, destLat: lat, destLng: lng })
        }).catch(() => {});
        if (btn) {
          btn.disabled = false;
          btn.textContent = prevLabel || "Cambiar dirección";
        }
      },
      () => {
        if (typeof showToast === "function") showToast("Activa el permiso de ubicación para detectar tu dirección.");
        if (btn) {
          btn.disabled = false;
          btn.textContent = prevLabel || "Cambiar dirección";
        }
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  }

  document.addEventListener("click", (e) => {
    const btn = e.target && e.target.closest ? e.target.closest("button") : null;
    if (!btn) return;
    if (/cambiar direcci[oó]n/i.test(btn.textContent || "")) {
      e.preventDefault();
      e.stopPropagation();
      if (e.stopImmediatePropagation) e.stopImmediatePropagation();
      locateClientByGps(btn);
    }
  }, true);

  const origFetch = window.fetch;
  window.fetch = function (url, opts) {
    if (String(url).includes("/assign-delivery") && opts && typeof opts.body === "string" && gpsCoords) {
      try {
        const parsed = JSON.parse(opts.body);
        parsed.destLat = gpsCoords.lat;
        parsed.destLng = gpsCoords.lng;
        opts = { ...opts, body: JSON.stringify(parsed) };
      } catch (_) {}
    }
    return origFetch.call(this, url, opts);
  };

  window.addEventListener("DOMContentLoaded", () => {
    updateTrackerAndZeroTotal();
    setInterval(updateTrackerAndZeroTotal, 1000);
  });
})();


(function () {
  if (window.__yvGiftTransferV1) return;
  window.__yvGiftTransferV1 = true;

  function ensureGiftBox() {
    const confirmBtn = document.getElementById("cliConfirmOrderBtn");
    if (!confirmBtn || document.getElementById("yvGiftWrap")) return;

    const wrap = document.createElement("div");
    wrap.id = "yvGiftWrap";
    wrap.style.cssText = "margin:10px 0;padding:10px 12px;border-radius:12px;background:#f8fafc;border:1px solid #cbd5e1;font-size:12px;color:#0f172a;";
    wrap.innerHTML =
      '<label style="display:flex;align-items:center;gap:8px;font-weight:800;cursor:pointer;">' +
        '<input id="yvGiftCheck" type="checkbox" />' +
        '<span>Pedir para otra persona (transferencia obligatoria: producto + domi)</span>' +
      '</label>' +
      '<div id="yvGiftFields" style="display:none;margin-top:8px;gap:6px;">' +
        '<input id="yvGiftRecipient" type="text" placeholder="Nombre de quien recibe" style="width:100%;padding:8px 10px;border:1px solid #cbd5e1;border-radius:8px;font-size:12px;" />' +
        '<input id="yvGiftAddress" type="text" placeholder="Dirección o barrio de quien recibe" style="width:100%;padding:8px 10px;border:1px solid #cbd5e1;border-radius:8px;font-size:12px;" />' +
        '<input id="yvGiftRef" type="text" placeholder="Comprobante / referencia de transferencia" style="width:100%;padding:8px 10px;border:1px solid #cbd5e1;border-radius:8px;font-size:12px;" />' +
        '<div style="font-size:11px;color:#047857;font-weight:700;">Se cobra producto + envío por transferencia. Quien recibe paga $0 y la tienda paga tu carrera al domiciliario.</div>' +
      '</div>';

    confirmBtn.parentNode.insertBefore(wrap, confirmBtn);
    const chk = wrap.querySelector("#yvGiftCheck");
    const fields = wrap.querySelector("#yvGiftFields");
    chk.addEventListener("change", () => {
      fields.style.display = chk.checked ? "grid" : "none";
    });
  }

  const prevFetch = window.fetch;
  window.fetch = function (url, opts) {
    if (String(url).includes("/assign-delivery") && opts && typeof opts.body === "string") {
      const isGift = Boolean(document.getElementById("yvGiftCheck")?.checked);
      if (isGift) {
        const recipient = (document.getElementById("yvGiftRecipient")?.value || "").trim();
        const destAddr = (document.getElementById("yvGiftAddress")?.value || "").trim();
        const ref = (document.getElementById("yvGiftRef")?.value || "").trim();
        if (!recipient || !destAddr || !ref) {
          if (typeof showToast === "function") {
            showToast("Para otra persona debes completar nombre, dirección y comprobante de transferencia.");
          }
          return Promise.resolve(new Response(JSON.stringify({
            ok: false,
            error: "Completa nombre, dirección y referencia de transferencia (producto + domicilio)."
          }), { status: 400, headers: { "Content-Type": "application/json" } }));
        }
        try {
          const parsed = JSON.parse(opts.body);
          parsed.forThirdParty = true;
          parsed.prepaidTransfer = true;
          parsed.paymentMethod = "Transferencia (YA PAGO)";
          parsed.paymentDisplay = "YA PAGO · Transferencia (producto + domi)";
          parsed.transferRef = ref;
          parsed.clientName = recipient;
          parsed.neighborhood = destAddr;
          opts = { ...opts, body: JSON.stringify(parsed) };
        } catch (_) {}
      }
    }
    return prevFetch.call(this, url, opts);
  };

  window.addEventListener("DOMContentLoaded", () => {
    ensureGiftBox();
    setInterval(ensureGiftBox, 1500);
  });
})();


(function () {
  if (window.__yvFoodCard3D) return;
  window.__yvFoodCard3D = true;

  const st = document.createElement("style");
  st.textContent = `
    #cliMenuGrid{perspective:950px}
    .yv-3d-card{transform-style:preserve-3d;transition:transform .2s cubic-bezier(.22,1,.36,1),box-shadow .22s ease;will-change:transform}
    .yv-3d-card:hover{box-shadow:0 16px 30px rgba(15,23,42,.14)}
    .yv-3d-card:active{transform:perspective(900px) scale(.97) translateZ(-6px) !important}
    .yv-food-media{width:100%;height:118px;border-radius:10px;overflow:hidden;margin-bottom:8px;background:#e2e8f0;transform:translateZ(14px)}
    .yv-food-media img{width:100%;height:100%;object-fit:cover;display:block;transition:transform .3s ease}
    .yv-3d-card:hover .yv-food-media img{transform:scale(1.06)}
    .food-card.sold-out .yv-food-media img{filter:grayscale(1);opacity:.65}
    @media (prefers-reduced-motion:reduce){.yv-3d-card,.yv-food-media img{transition:none !important;transform:none !important}}
  `;
  document.head.appendChild(st);

  document.addEventListener("pointermove", (e) => {
    const card = e.target && e.target.closest ? e.target.closest(".yv-3d-card") : null;
    if (!card || card.classList.contains("sold-out")) return;
    const r = card.getBoundingClientRect();
    const px = (e.clientX - r.left) / Math.max(1, r.width) - 0.5;
    const py = (e.clientY - r.top) / Math.max(1, r.height) - 0.5;
    const rx = (-py * 11).toFixed(2);
    const ry = (px * 11).toFixed(2);
    card.style.transform = "perspective(900px) rotateX(" + rx + "deg) rotateY(" + ry + "deg) translateY(-3px)";
  });

  document.addEventListener("pointerout", (e) => {
    const card = e.target && e.target.closest ? e.target.closest(".yv-3d-card") : null;
    if (!card) return;
    if (!e.relatedTarget || !card.contains(e.relatedTarget)) {
      card.style.transform = "";
    }
  });
})();


  // === RADAR GPS Y ESTADISTICAS EN VIVO PARA CLIENTE WEB ===
  let __yvClientGpsAddress = "";

  async function refreshClientLiveRadar() {
    const wrap = document.getElementById("clienteWrap");
    if (!wrap) return;

    let box = document.getElementById("yvClientLiveRadarWidget");
    if (!box) {
      box = document.createElement("div");
      box.id = "yvClientLiveRadarWidget";
      box.style.cssText = "margin:14px 0 18px;padding:16px 18px;border-radius:18px;background:linear-gradient(135deg,rgba(15,23,42,0.92),rgba(30,41,59,0.92));border:1px solid rgba(56,189,248,0.28);color:#f8fafc;box-shadow:0 10px 28px rgba(2,6,23,0.35);";
      const kpiGrid = wrap.querySelector(".kpi-grid") || wrap.firstElementChild;
      if (kpiGrid && kpiGrid.nextSibling) wrap.insertBefore(box, kpiGrid.nextSibling);
      else wrap.prepend(box);
    }

    try {
      const r = await fetch("/api/live-stats", { cache: "no-store" });
      const data = await r.json();
      if (!data || !data.ok) return;

      const storesHtml = (data.openStores && data.openStores.length)
        ? data.openStores.map(s =>
            '<span style="display:inline-flex;align-items:center;gap:5px;padding:5px 11px;border-radius:999px;background:rgba(34,197,94,0.16);border:1px solid rgba(74,222,128,0.4);color:#bbf7d0;font-size:12px;font-weight:700;">🟢 ' +
            String(s.name).replace(/</g, "&lt;") + ' <small style="opacity:0.8;">(' + String(s.barrio).replace(/</g, "&lt;") + ')</small></span>'
          ).join(" ")
        : '<span style="font-size:12px;color:#94a3b8;">Consultando tiendas abiertas...</span>';

      const gpsLabel = __yvClientGpsAddress
        ? "📍 Ubicación detectada: <strong>" + __yvClientGpsAddress.replace(/</g, "&lt;") + "</strong>"
        : "📍 Activa tu GPS para detectar tu dirección exacta y tiendas cercanas";

      box.innerHTML =
        '<div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px;margin-bottom:12px;">' +
          '<div>' +
            '<div style="font-size:14px;font-weight:800;letter-spacing:0.2px;">⚡ Estado del servicio en vivo · Dosquebradas y Pereira</div>' +
            '<div style="font-size:12px;color:#cbd5e1;margin-top:3px;">' + gpsLabel + '</div>' +
          '</div>' +
          '<button type="button" id="yvDetectGpsBtn" style="background:linear-gradient(135deg,#0ea5e9,#2563eb);color:#fff;border:none;padding:8px 14px;border-radius:12px;font-size:12px;font-weight:800;cursor:pointer;box-shadow:0 4px 12px rgba(14,165,233,0.35);">📍 Usar mi GPS</button>' +
        '</div>' +
        '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(145px,1fr));gap:10px;margin-bottom:12px;">' +
          '<div style="background:rgba(255,255,255,0.06);padding:10px 12px;border-radius:12px;">' +
            '<div style="font-size:11px;color:#94a3b8;text-transform:uppercase;">Flujo actual</div>' +
            '<div style="font-size:14px;font-weight:800;margin-top:2px;">' + data.flowLabel + '</div>' +
          '</div>' +
          '<div style="background:rgba(255,255,255,0.06);padding:10px 12px;border-radius:12px;">' +
            '<div style="font-size:11px;color:#94a3b8;text-transform:uppercase;">Tiempo estimado</div>' +
            '<div style="font-size:14px;font-weight:800;color:#fde047;margin-top:2px;">⏱️ ' + data.minEta + ' - ' + data.maxEta + ' min</div>' +
          '</div>' +
          '<div style="background:rgba(255,255,255,0.06);padding:10px 12px;border-radius:12px;">' +
            '<div style="font-size:11px;color:#94a3b8;text-transform:uppercase;">Domis en línea</div>' +
            '<div style="font-size:14px;font-weight:800;color:#86efac;margin-top:2px;">🛵 ' + data.onlineCouriers + ' activos</div>' +
          '</div>' +
        '</div>' +
        '<div style="font-size:12px;color:#94a3b8;margin-bottom:6px;font-weight:700;">Tiendas abiertas ahora mismo:</div>' +
        '<div style="display:flex;flex-wrap:wrap;gap:6px;">' + storesHtml + '</div>';

      const gpsBtn = document.getElementById("yvDetectGpsBtn");
      if (gpsBtn) {
        gpsBtn.onclick = function () {
          if (!navigator.geolocation) return alert("Tu navegador no soporta geolocalización GPS.");
          gpsBtn.textContent = "⏳ Ubicando...";
          navigator.geolocation.getCurrentPosition(async (pos) => {
            try {
              const lat = pos.coords.latitude;
              const lon = pos.coords.longitude;
              const geoRes = await fetch("https://openstreetmap.org" + lat + "&lon=" + lon);
              const geo = await geoRes.json();
              const a = geo.address || {};
              const street = [a.road, a.house_number].filter(Boolean).join(" #");
              const hood = a.neighbourhood || a.suburb || a.quarter || a.city_district || "";
              const city = a.city || a.town || a.village || "Dosquebradas";
              __yvClientGpsAddress = [street, hood, city].filter(Boolean).join(", ") || geo.display_name || (lat.toFixed(5) + ", " + lon.toFixed(5));

              // Rellenar automaticamente cualquier campo de direccion visible en el panel cliente
              document.querySelectorAll("#clienteWrap input").forEach(inp => {
                const ph = (inp.placeholder || "").toLowerCase();
                if (ph.includes("direcci") || ph.includes("barrio") || ph.includes("destino")) {
                  inp.value = __yvClientGpsAddress;
                }
              });
              refreshClientLiveRadar();
            } catch {
              __yvClientGpsAddress = pos.coords.latitude.toFixed(5) + ", " + pos.coords.longitude.toFixed(5);
              refreshClientLiveRadar();
            }
          }, () => {
            gpsBtn.textContent = "📍 Usar mi GPS";
            alert("Permite el acceso a la ubicación en tu navegador para detectar tu dirección exacta.");
          }, { enableHighAccuracy: true, timeout: 10000 });
        };
      }
    } catch {}
  }

  window.addEventListener("DOMContentLoaded", () => {
    setTimeout(refreshClientLiveRadar, 600);
    setInterval(refreshClientLiveRadar, 15000);
  });
