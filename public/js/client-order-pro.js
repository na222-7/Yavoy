(function () {
  if (window.__yvClientOrderPro) return;
  window.__yvClientOrderPro = true;

  const SHORT_RE = /\bYV-[a-z0-9]+-([a-z0-9]{3,6})\b/gi;
  const PAY_KEY = "yv_client_payment_method";
  const CHAT_KEY_PREFIX = "yv_order_chat_";

  function shortCode(id) {
    const s = String(id || "").trim();
    const m = s.match(/YV-[a-z0-9]+-([a-z0-9]{3,6})/i);
    if (m) return "#" + m[1].toUpperCase();
    return s.length > 8 ? "#" + s.slice(-4).toUpperCase() : s;
  }

  function compactVisibleIds(root) {
    if (!root) return;
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    let node;
    while ((node = walker.nextNode())) {
      const p = node.parentElement;
      if (!p || p.tagName === "SCRIPT" || p.tagName === "STYLE" || p.tagName === "INPUT" || p.tagName === "TEXTAREA") continue;
      if (SHORT_RE.test(node.nodeValue)) {
        SHORT_RE.lastIndex = 0;
        node.nodeValue = node.nodeValue.replace(SHORT_RE, (_, tail) => "#" + String(tail).toUpperCase());
      }
    }
  }

  function findOrderButton() {
    return Array.from(document.querySelectorAll("button")).find((b) =>
      /pedir y recibir pin/i.test(b.textContent || "")
    );
  }

  function readCartTotalText() {
    const els = Array.from(document.querySelectorAll("div,p,span,strong,b"));
    const row = els.find((el) => /^total:\s*/i.test((el.textContent || "").trim()) && (el.textContent || "").length < 40);
    if (row) return row.textContent.replace(/^total:\s*/i, "").trim();
    return "$0";
  }

  function mountPaymentSelector() {
    const btn = findOrderButton();
    if (!btn || document.getElementById("yvPayBox")) return;

    const saved = localStorage.getItem(PAY_KEY) || "Efectivo";
    const box = document.createElement("div");
    box.id = "yvPayBox";
    box.style.cssText = "margin:10px 0;padding:10px 12px;border-radius:12px;border:1px solid #cbd5e1;background:#f8fafc;display:flex;flex-direction:column;gap:8px;";
    box.innerHTML =
      '<label for="yvPaySelect" style="font-size:12px;font-weight:700;color:#0f172a;">Medio de pago</label>' +
      '<select id="yvPaySelect" style="width:100%;padding:9px 10px;border-radius:10px;border:1px solid #94a3b8;background:#fff;font-size:13px;font-weight:600;color:#0f172a;">' +
        '<option value="Efectivo">Efectivo contra entrega</option>' +
        '<option value="Transferencia Llave">Transferencia (Llave / Bre-B)</option>' +
      '</select>' +
      '<div id="yvPayConfirm" style="font-size:12px;color:#0f172a;background:#ecfdf5;border:1px solid #86efac;border-radius:9px;padding:7px 9px;font-weight:600;"></div>';

    btn.parentElement.insertBefore(box, btn);
    const sel = document.getElementById("yvPaySelect");
    sel.value = saved;

    const refreshConfirm = () => {
      const method = sel.value;
      localStorage.setItem(PAY_KEY, method);
      const total = readCartTotalText();
      document.getElementById("yvPayConfirm").textContent =
        "Confirmas pagar " + total + " por " + method + ".";
    };
    sel.addEventListener("change", refreshConfirm);
    refreshConfirm();
    setInterval(refreshConfirm, 1200);
  }

  function hideBikeAnimation() {}

  function loadChat(orderKey) {
    try {
      return JSON.parse(localStorage.getItem(CHAT_KEY_PREFIX + orderKey) || "[]");
    } catch (_) {
      return [];
    }
  }

  function saveChat(orderKey, list) {
    localStorage.setItem(CHAT_KEY_PREFIX + orderKey, JSON.stringify(list.slice(-40)));
  }

  function mountClientTrackingPanel(order) {
    const host = Array.from(document.querySelectorAll("h1,h2,h3,h4,div")).find((el) =>
      /^seguimiento de tu orden$/i.test((el.textContent || "").trim())
    );
    if (!host) return;
    const card = host.closest("section,article,div") || host.parentElement;
    if (!card) return;

    let panel = document.getElementById("yvClientOrderPanel");
    if (!panel) {
      panel = document.createElement("div");
      panel.id = "yvClientOrderPanel";
      panel.style.cssText = "margin-top:10px;padding:12px;border-radius:12px;border:1px solid #cbd5e1;background:#ffffff;display:flex;flex-direction:column;gap:10px;";
      card.appendChild(panel);
    }

    if (!order) {
      panel.innerHTML = '<div style="font-size:12.5px;color:#475569;text-align:center;">Cuando confirmes tu pedido verÃ¡s aquÃ­ su estado, tu PIN de entrega y el chat con el domiciliario.</div>';
      return;
    }

    const code = shortCode(order.orderId || order.id);
    const pin = String(order.deliveryPin || order.pin || "----");
    const status = String(order.dispatchStatus || order.status || "Confirmado");
    const pay = String(order.paymentDisplay || order.paymentMethod || localStorage.getItem(PAY_KEY) || "Efectivo");
    const total = Number(order.totalAmount || order.amount || 0);
    const totalTxt = total > 0 ? "$" + total.toLocaleString("es-CO") : readCartTotalText();
    const courier = String(order.courierName || "Asignando domiciliario");
    const key = String(order.orderId || code);

    panel.innerHTML =
      '<div style="display:flex;justify-content:space-between;align-items:center;font-size:12.5px;font-weight:700;color:#0f172a;">' +
        '<span>Pedido ' + code + '</span>' +
        '<span style="background:#dcfce7;color:#166534;padding:3px 8px;border-radius:999px;font-size:11px;">' + status + '</span>' +
      '</div>' +
      '<div style="font-size:12px;color:#334155;">Valor confirmado: <strong>' + totalTxt + '</strong> Â· Medio: <strong>' + pay + '</strong></div>' +
      '<div style="padding:12px;border-radius:12px;background:#f8fafc;border:1.5px dashed #16a34a;text-align:center;">' +
        '<div style="font-size:11px;font-weight:700;color:#475569;text-transform:uppercase;letter-spacing:.06em;">Tu PIN de entrega</div>' +
        '<div style="font-size:28px;font-weight:900;letter-spacing:6px;color:#0f172a;margin-top:4px;">' + pin + '</div>' +
        '<div style="font-size:11px;color:#64748b;margin-top:2px;">EntrÃ©galo solo al recibir tu pedido</div>' +
      '</div>' +
      '<div style="border-top:1px solid #e2e8f0;padding-top:8px;">' +
        '<div style="font-size:12px;font-weight:700;color:#0f172a;margin-bottom:6px;">Chat con domiciliario (' + courier + ')</div>' +
        '<div id="yvCourierMsgs" style="max-height:110px;overflow-y:auto;background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;padding:6px 8px;font-size:12px;display:flex;flex-direction:column;gap:4px;"></div>' +
        '<div style="display:flex;gap:6px;margin-top:6px;">' +
          '<input id="yvCourierInput" type="text" placeholder="Escribe al domiciliario..." style="flex:1;padding:7px 9px;border:1px solid #cbd5e1;border-radius:8px;font-size:12px;" />' +
          '<button id="yvCourierSend" type="button" style="padding:7px 12px;border:0;border-radius:8px;background:#16a34a;color:#fff;font-size:12px;font-weight:700;cursor:pointer;">Enviar</button>' +
        '</div>' +
      '</div>';

    const msgBox = document.getElementById("yvCourierMsgs");
    const renderMsgs = () => {
      const msgs = loadChat(key);
      msgBox.innerHTML = msgs.length
        ? msgs.map((m) => '<div><strong>' + m.from + ':</strong> ' + m.text + '</div>').join("")
        : '<div style="color:#64748b;">AÃºn no hay mensajes.</div>';
      msgBox.scrollTop = msgBox.scrollHeight;
    };
    renderMsgs();

    const sendBtn = document.getElementById("yvCourierSend");
    const inp = document.getElementById("yvCourierInput");
    sendBtn.onclick = () => {
      const t = (inp.value || "").trim();
      if (!t) return;
      const list = loadChat(key);
      list.push({ from: "Cliente", text: t });
      saveChat(key, list);
      inp.value = "";
      renderMsgs();
    };
  }

  const origFetch = window.fetch;
  window.fetch = async function (...args) {
    const res = await origFetch.apply(this, args);
    try {
      const clone = res.clone();
      const ct = clone.headers.get("content-type") || "";
      if (ct.includes("application/json")) {
        const data = await clone.json();
        const candidate = data?.order || data?.delivery || (data?.deliveryPin ? data : null);
        if (candidate && (candidate.deliveryPin || candidate.orderId)) {
          localStorage.setItem("yv_last_client_order", JSON.stringify(candidate));
          mountClientTrackingPanel(candidate);
        }
      }
    } catch (_) {}
    return res;
  };

  function tick() {
    mountPaymentSelector();
    hideBikeAnimation();
    compactVisibleIds(document.body);
    let savedOrder = null;
    try {
      savedOrder = JSON.parse(localStorage.getItem("yv_last_client_order") || "null");
    } catch (_) {}
    if (savedOrder && !document.getElementById("yvClientOrderPanel")) {
      mountClientTrackingPanel(savedOrder);
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", tick);
  } else {
    tick();
  }
  setInterval(tick, 1500);
})();

(function () {
  if (window.__yvOrderChatSync) return;
  window.__yvOrderChatSync = true;

  function normKey(raw) {
    const s = String(raw || "").trim().toUpperCase().replace(/^#/, "");
    const m = s.match(/^YV-[A-Z0-9]+-([A-Z0-9]{3,6})$/);
    return (m ? m[1] : s).replace(/[^A-Z0-9_-]/g, "").slice(0, 32);
  }

  function escapeHtml(t) {
    return String(t || "").replace(/[&<>"']/g, (c) => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    }[c]));
  }

  function activeOrderKey() {
    try {
      const saved = JSON.parse(localStorage.getItem("yv_last_client_order") || "null");
      if (saved && (saved.orderId || saved.id)) return normKey(saved.orderId || saved.id);
    } catch (_) {}
    const txt = document.body ? document.body.innerText || "" : "";
    const m = txt.match(/Pedido\s+#([A-Z0-9]{3,6})/i) || txt.match(/\bYV-[A-Z0-9]+-([A-Z0-9]{3,6})\b/i);
    return m ? normKey(m[1]) : "";
  }

  async function pullMessages(key, box) {
    if (!key || !box) return;
    try {
      const r = await fetch("/api/order-chat/" + encodeURIComponent(key));
      if (!r.ok) return;
      const data = await r.json();
      const msgs = Array.isArray(data.messages) ? data.messages : [];
      box.innerHTML = msgs.length
        ? msgs.map((m) =>
            '<div style="padding:3px 0;border-bottom:1px solid #f1f5f9;"><strong>' +
              escapeHtml(m.from) + ':</strong> ' + escapeHtml(m.text) +
              (m.time ? ' <span style="color:#94a3b8;font-size:10px;">' + escapeHtml(m.time) + '</span>' : '') +
            '</div>'
          ).join("")
        : '<div style="color:#64748b;">AÃºn no hay mensajes.</div>';
      box.scrollTop = box.scrollHeight;
    } catch (_) {}
  }

  async function pushMessage(key, from, text, box) {
    if (!key || !text) return;
    try {
      await fetch("/api/order-chat/" + encodeURIComponent(key), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ from, text })
      });
      await pullMessages(key, box);
    } catch (_) {}
  }

  function bindClientChat() {
    const key = activeOrderKey();
    const box = document.getElementById("yvCourierMsgs");
    const inp = document.getElementById("yvCourierInput");
    const btn = document.getElementById("yvCourierSend");
    if (!key || !box || !inp || !btn) return;
    if (btn.dataset.yvSynced !== key) {
      btn.dataset.yvSynced = key;
      btn.onclick = () => {
        const t = (inp.value || "").trim();
        if (!t) return;
        inp.value = "";
        pushMessage(key, "Cliente", t, box);
      };
      pullMessages(key, box);
    }
  }

  function mountCourierChatBox() { return;
    const confirmBtn = Array.from(document.querySelectorAll("button")).find((b) =>
      /confirmar entrega/i.test(b.textContent || "")
    );
    if (!confirmBtn) return;
    const card = confirmBtn.closest("section,article,div") || confirmBtn.parentElement;
    if (!card || document.getElementById("yvDomiChatBox")) return;

    const wrap = document.createElement("div");
    wrap.id = "yvDomiChatBox";
    wrap.style.cssText = "margin-top:10px;padding:10px;border-radius:12px;border:1px solid #cbd5e1;background:#f8fafc;";
    wrap.innerHTML =
      '<div style="font-size:12px;font-weight:700;color:#0f172a;margin-bottom:6px;">Chat con el cliente</div>' +
      '<div id="yvDomiMsgs" style="max-height:110px;overflow-y:auto;background:#fff;border:1px solid #e2e8f0;border-radius:8px;padding:6px 8px;font-size:12px;"></div>' +
      '<div style="display:flex;gap:6px;margin-top:6px;">' +
        '<input id="yvDomiInput" type="text" placeholder="Responder al cliente..." style="flex:1;padding:7px 9px;border:1px solid #cbd5e1;border-radius:8px;font-size:12px;" />' +
        '<button id="yvDomiSend" type="button" style="padding:7px 12px;border:0;border-radius:8px;background:#0f172a;color:#fff;font-size:12px;font-weight:700;cursor:pointer;">Enviar</button>' +
      '</div>';
    card.appendChild(wrap);

    const domiBtn = document.getElementById("yvDomiSend");
    const domiInp = document.getElementById("yvDomiInput");
    const domiBox = document.getElementById("yvDomiMsgs");
    domiBtn.onclick = () => {
      const k = activeOrderKey();
      const t = (domiInp.value || "").trim();
      if (!k || !t) return;
      domiInp.value = "";
      pushMessage(k, "Domiciliario", t, domiBox);
    };
  }

  setInterval(() => {
    bindClientChat();
    mountCourierChatBox();
    const k = activeOrderKey();
    if (!k) return;
    const cBox = document.getElementById("yvCourierMsgs");
    const dBox = document.getElementById("yvDomiMsgs");
    if (cBox) pullMessages(k, cBox);
    if (dBox) pullMessages(k, dBox);
  }, 2500);
})();

(function () {
  if (window.__yvMultiCardChat) return;
  window.__yvMultiCardChat = true;

  const inFlight = new Set();

  function normKey(raw) {
    const s = String(raw || "").trim().toUpperCase().replace(/^#/, "");
    const m = s.match(/^YV-[A-Z0-9]+-([A-Z0-9]{3,6})$/);
    return (m ? m[1] : s).replace(/[^A-Z0-9_-]/g, "").slice(0, 32);
  }

  function stableHash(str) {
    let h = 2166136261;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return "H" + (h >>> 0).toString(36).toUpperCase().slice(0, 6);
  }

  function esc(t) {
    return String(t || "").replace(/[&<>"']/g, (c) => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    }[c]));
  }

  function extractCardIdentity(card) {
    const attrId = card.getAttribute("data-order-id")
      || card.getAttribute("data-delivery-id")
      || card.getAttribute("data-id")
      || card.querySelector("[data-order-id]")?.getAttribute("data-order-id")
      || "";
    const txt = (card && (card.innerText || card.textContent)) || "";
    const pinMatch = txt.match(/\bPIN[:\s#]*([0-9]\s*[0-9]\s*[0-9]\s*[0-9])\b/i)
      || card.getAttribute("data-pin")?.match(/^(\d{4})$/);
    const pin = pinMatch ? String(pinMatch[1]).replace(/\s+/g, "") : "";
    const idMatch = attrId
      ? [null, attrId]
      : (txt.match(/\b(YV-[A-Z0-9]+-[A-Z0-9]{3,6})\b/i) || txt.match(/#([A-Z0-9]{4,6})\b/i));
    const key = idMatch ? normKey(idMatch[1]) : (pin ? ("PIN-" + pin) : stableHash(txt.replace(/\s+/g, " ").trim().slice(0, 140)));
    return { key, pin };
  }

  async function refreshBox(key, pin, msgBox) {
    if (!key || !msgBox || inFlight.has(key)) return;
    inFlight.add(key);
    try {
      const qs = pin ? ("?pin=" + encodeURIComponent(pin)) : "";
      const r = await fetch("/api/order-chat/" + encodeURIComponent(key) + qs);
      if (!r.ok) return;
      const data = await r.json();
      const msgs = Array.isArray(data.messages) ? data.messages : [];
      const last = msgs.length ? msgs[msgs.length - 1] : null;
      const sig = msgs.length + "|" + (last ? (last.id || (last.from + last.text + last.time)) : "");
      if (msgBox.dataset.yvSig === sig) return;
      const nearBottom = (msgBox.scrollHeight - msgBox.scrollTop - msgBox.clientHeight) < 36;
      msgBox.dataset.yvSig = sig;
      msgBox.innerHTML = msgs.length
        ? msgs.map((m) =>
            '<div style="padding:3px 0;border-bottom:1px solid #f1f5f9;"><strong>' +
              esc(m.from) + ':</strong> ' + esc(m.text) +
              (m.time ? ' <span style="color:#94a3b8;font-size:10px;">' + esc(m.time) + '</span>' : '') +
            '</div>'
          ).join("")
        : '<div style="color:#64748b;">AÃºn no hay mensajes.</div>';
      if (nearBottom) msgBox.scrollTop = msgBox.scrollHeight;
    } catch (_) {
    } finally {
      inFlight.delete(key);
    }
  }

  function scanCourierCards() { if (document.querySelector(".yv-dc")) return;
    if (document.hidden) return;
    const legacy = document.getElementById("yvDomiChatBox");
    if (legacy) legacy.remove();

    const buttons = Array.from(document.querySelectorAll("button")).filter((b) =>
      /confirmar entrega/i.test(b.textContent || "")
    );

    buttons.forEach((btn) => {
      const card = btn.closest("section,article") || btn.parentElement?.parentElement || btn.parentElement;
      if (!card) return;
      const { key, pin } = extractCardIdentity(card);
      let wrap = card.querySelector("[data-order-key]");

      if (!wrap) {
        wrap = document.createElement("div");
        wrap.className = "yv-card-chat";
        wrap.dataset.orderKey = key;
        wrap.dataset.orderPin = pin;
        wrap.style.cssText = "margin-top:10px;padding:10px;border-radius:12px;border:1px solid #cbd5e1;background:#f8fafc;";
        wrap.innerHTML =
          '<div class="yv-card-title" style="font-size:12px;font-weight:700;color:#0f172a;margin-bottom:6px;">Chat pedido #' + esc(key) + '</div>' +
          '<div class="yv-card-msgs" style="max-height:120px;overflow-y:auto;background:#fff;border:1px solid #e2e8f0;border-radius:8px;padding:6px 8px;font-size:12px;"></div>' +
          '<div style="display:flex;gap:6px;margin-top:6px;">' +
            '<input class="yv-card-input" type="text" placeholder="Responder al cliente..." style="flex:1;padding:7px 9px;border:1px solid #cbd5e1;border-radius:8px;font-size:12px;" />' +
            '<button class="yv-card-send" type="button" style="padding:7px 12px;border:0;border-radius:8px;background:#0f172a;color:#fff;font-size:12px;font-weight:700;cursor:pointer;">Enviar</button>' +
          '</div>';
        card.appendChild(wrap);

        const sendBtn = wrap.querySelector(".yv-card-send");
        const inp = wrap.querySelector(".yv-card-input");
        const msgBox = wrap.querySelector(".yv-card-msgs");
        const send = async () => {
          const k = wrap.dataset.orderKey;
          const p = wrap.dataset.orderPin || "";
          const t = (inp.value || "").trim();
          if (!k || !t || sendBtn.disabled) return;
          sendBtn.disabled = true;
          try {
            const r = await fetch("/api/order-chat/" + encodeURIComponent(k), {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ from: "Domiciliario", text: t, pin: p })
            });
            const d = await r.json().catch(() => ({}));
            if (!r.ok || d.ok === false) {
              alert(d.error || ("No se pudo enviar el mensaje (HTTP " + r.status + ")."));
              return;
            }
            inp.value = "";
            msgBox.dataset.yvSig = "";
            await refreshBox(k, p, msgBox);
          } catch (err) {
            alert("Error de conexiÃ³n al enviar el mensaje.");
          } finally {
            sendBtn.disabled = false;
          }
        };
        sendBtn.onclick = send;
        inp.addEventListener("keydown", (e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            send();
          }
        });
      } else if (wrap.dataset.orderKey !== key || wrap.dataset.orderPin !== pin) {
        wrap.dataset.orderKey = key;
        wrap.dataset.orderPin = pin;
        const titleEl = wrap.querySelector(".yv-card-title");
        if (titleEl) titleEl.textContent = "Chat pedido #" + key;
        const msgBox = wrap.querySelector(".yv-card-msgs");
        if (msgBox) msgBox.dataset.yvSig = "";
      }

      refreshBox(wrap.dataset.orderKey, wrap.dataset.orderPin, wrap.querySelector(".yv-card-msgs"));
    });
  }

  setInterval(scanCourierCards, 2500);
})();


(function () {
  if (window.__yvPinUnderOrderBtn) return;
  window.__yvPinUnderOrderBtn = true;

  function findOrderBtn() {
    return Array.from(document.querySelectorAll("button")).find((b) =>
      /pedir y recibir pin/i.test(b.textContent || "")
    );
  }

  function renderUnderButton(order) {
    const btn = findOrderBtn();
    if (!btn || !btn.parentElement) return;

    let box = document.getElementById("yvOrderUnderBtn");
    if (!box) {
      box = document.createElement("div");
      box.id = "yvOrderUnderBtn";
      box.style.cssText = "margin-top:12px;padding:12px;border-radius:12px;border:1.5px solid #16a34a;background:#f0fdf4;display:flex;flex-direction:column;gap:8px;";
      btn.parentElement.insertBefore(box, btn.nextSibling);
    }

    if (!order) {
      box.style.display = "none";
      return;
    }

    box.style.display = "flex";
    const rawId = String(order.orderId || order.id || "");
    const m = rawId.match(/YV-[a-z0-9]+-([a-z0-9]{3,6})/i);
    const shortId = m ? "#" + m[1].toUpperCase() : (rawId ? "#" + rawId.slice(-4).toUpperCase() : "#ORD");
    const pin = String(order.deliveryPin || order.pin || "----");
    const status = String(order.dispatchStatus || order.status || "En camino");
    const stageBar = typeof window.renderYavoyStageBar === "function"
      ? window.renderYavoyStageBar(status)
      : "";

    box.innerHTML =
      '<div style="display:flex;justify-content:space-between;align-items:center;font-size:12.5px;font-weight:800;color:#0f172a;">' +
        '<span>Tu orden ' + shortId + '</span>' +
        '<span style="background:#16a34a;color:#fff;padding:2px 8px;border-radius:999px;font-size:11px;">' + status + '</span>' +
      '</div>' +
      stageBar +
      '<div style="background:#fff;border:1.5px dashed #16a34a;border-radius:10px;padding:10px;text-align:center;">' +
        '<div style="font-size:11px;font-weight:700;color:#475569;text-transform:uppercase;">PIN de entrega</div>' +
        '<div style="font-size:28px;font-weight:900;letter-spacing:6px;color:#0f172a;margin-top:2px;">' + pin + '</div>' +
      '</div>';
  }

  setInterval(() => {
    let saved = null;
    try {
      saved = JSON.parse(localStorage.getItem("yv_last_client_order") || "null");
    } catch (_) {}
    renderUnderButton(saved);
  }, 1000);
})();


(function () {
  if (window.__yvInstantShortObserver) return;
  window.__yvInstantShortObserver = true;
  const RE = /\bYV-[a-z0-9]+-([a-z0-9]{3,6})\b/gi;

  function shortenNode(n) {
    if (!n) return;
    if (n.nodeType === 3) {
      const p = n.parentElement;
      if (!p || p.tagName === "SCRIPT" || p.tagName === "STYLE" || p.tagName === "INPUT" || p.tagName === "TEXTAREA") return;
      if (RE.test(n.nodeValue)) {
        RE.lastIndex = 0;
        n.nodeValue = n.nodeValue.replace(RE, (_, tail) => "#" + String(tail).toUpperCase());
      }
      return;
    }
    if (n.nodeType === 1) {
      const w = document.createTreeWalker(n, NodeFilter.SHOW_TEXT);
      let t;
      while ((t = w.nextNode())) shortenNode(t);
    }
  }

  shortenNode(document.body);
  const mo = new MutationObserver((muts) => {
    for (const m of muts) {
      if (m.type === "characterData") shortenNode(m.target);
      else m.addedNodes.forEach(shortenNode);
    }
  });
  if (document.body) {
    mo.observe(document.body, { childList: true, subtree: true, characterData: true });
  }
})();
