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
      } else if (typeof MENU !== "undefined" && Array.isArray(MENU)) {
        catalog = MENU.map((m) => ({ ...m, available: m.available !== false && !m.agotado }));
      }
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
      return '<div class="food-card' + (ok ? "" : " sold-out") + '">' +
        ((m.image ? '<img src="' + m.image + '" alt="' + esc(m.name) + '" style="width:100%;height:122px;object-fit:cover;border-radius:10px;margin-bottom:8px;display:block;" />' : '') + '<div>' +
          '<div class="food-store">') + esc(m.store || "Tienda") + '</div>' +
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
