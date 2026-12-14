(function () {
  if (location.pathname.includes("administrador")) return;

  let actId = "";
  let isOpen = false;
  let lastCount = 0;

  if (!document.getElementById("yvMiniChatStyles")) {
    const st = document.createElement("style");
    st.id = "yvMiniChatStyles";
    st.textContent = `
      #yvFloatingWrap {
        position: fixed;
        bottom: 18px;
        right: 18px;
        z-index: 9999;
        font-family: inherit, sans-serif;
        display: none;
        flex-direction: column;
        align-items: flex-end;
        touch-action: none;
      }
      #yvFloatingWrap.yv-returning {
        transition: left 0.32s cubic-bezier(0.16, 1, 0.3, 1),
                    top 0.32s cubic-bezier(0.16, 1, 0.3, 1),
                    right 0.32s cubic-bezier(0.16, 1, 0.3, 1),
                    bottom 0.32s cubic-bezier(0.16, 1, 0.3, 1);
      }
      #yvMiniChat {
        background: #111827;
        color: #fff;
        border: 2px solid #76c800;
        border-radius: 16px;
        width: 285px;
        padding: 10px;
        font-size: 12px;
        box-shadow: 0 14px 34px rgba(0, 0, 0, 0.45);
        margin-bottom: 10px;
        transform-origin: bottom right;
        opacity: 0;
        transform: translateY(14px) scale(0.92);
        pointer-events: none;
        visibility: hidden;
        transition: opacity 0.24s cubic-bezier(0.16, 1, 0.3, 1),
                    transform 0.24s cubic-bezier(0.16, 1, 0.3, 1),
                    visibility 0.24s;
      }
      #yvMiniChat.yv-open {
        opacity: 1;
        transform: translateY(0) scale(1);
        pointer-events: auto;
        visibility: visible;
      }
      #yvBtnRow {
        display: inline-flex;
        align-items: center;
        gap: 6px;
      }
      #yvChatResetPos {
        display: none;
        width: 30px;
        height: 30px;
        border-radius: 50%;
        background: #1e293b;
        color: #94a3b8;
        border: 1.5px solid rgba(148, 163, 184, 0.45);
        font-size: 14px;
        font-weight: 700;
        cursor: pointer;
        align-items: center;
        justify-content: center;
        box-shadow: 0 4px 12px rgba(0,0,0,0.3);
        transition: transform 0.18s ease, color 0.18s ease;
      }
      #yvChatResetPos:hover {
        color: #fff;
        transform: scale(1.08);
      }
      #yvChatToggleBtn {
        background: #111827;
        color: #fff;
        border: 2px solid #76c800;
        border-radius: 999px;
        padding: 10px 16px;
        font-weight: 700;
        font-size: 13px;
        cursor: grab;
        user-select: none;
        box-shadow: 0 6px 18px rgba(0, 0, 0, 0.35);
        display: inline-flex;
        align-items: center;
        gap: 7px;
        transition: transform 0.18s ease, background 0.18s ease;
      }
      #yvChatToggleBtn:active {
        cursor: grabbing;
        transform: scale(0.97);
      }
      #yvChatUnreadDot {
        width: 9px;
        height: 9px;
        border-radius: 50%;
        background: #ef4444;
        display: none;
        box-shadow: 0 0 6px #ef4444;
      }
    `;
    document.head.appendChild(st);
  }

  function isVisible(el) {
    return el && el.offsetParent !== null && getComputedStyle(el).display !== "none" && getComputedStyle(el).visibility !== "hidden";
  }

  function getActiveRoleSession() {
    const landing = document.querySelector("#landingScreen, #roleSelector, #welcomeScreen, .role-select-screen");
    if (isVisible(landing)) return null;

    try {
      const s = JSON.parse(localStorage.getItem("yavoy_store") || "null");
      if (s && (s.id || s.name)) {
        const slug = String(s.name || s.id).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
        return { id: slug || String(s.id), name: s.name || "Tienda", role: "store", icon: "🏪", label: "Soporte Tienda" };
      }
    } catch (_) {}

    const domiCc = localStorage.getItem("yavoy_domi_cc") || localStorage.getItem("domi_cc") || sessionStorage.getItem("yavoy_domi_cc");
    let domiObj = null;
    try { domiObj = JSON.parse(localStorage.getItem("yavoy_domi") || localStorage.getItem("yavoy_courier") || "null"); } catch (_) {}
    const domiView = Array.from(document.querySelectorAll("[id*='domi'], [id*='courier'], [id*='repartidor']")).find(el => isVisible(el) && el.clientHeight > 150);

    if (domiCc || domiObj || domiView) {
      const dName = (domiObj && (domiObj.name || domiObj.nombre)) || (domiCc ? "Domi " + domiCc : "Domiciliario");
      const dId = "domi-" + String((domiObj && (domiObj.cc || domiObj.id)) || domiCc || "activo").toLowerCase().replace(/[^a-z0-9]+/g, "-");
      return { id: dId, name: "Domi · " + dName, role: "domi", icon: "🛵", label: "Soporte Domi" };
    }

    let clientObj = null;
    try { clientObj = JSON.parse(localStorage.getItem("yavoy_client") || localStorage.getItem("yavoy_user") || "null"); } catch (_) {}
    const clientView = Array.from(document.querySelectorAll("[id*='client'], [id*='cliente'], [id*='customer'], [id*='catalog'], [id*='orderClient']")).find(el => isVisible(el) && el.clientHeight > 150);

    if (clientObj || clientView) {
      let cid = localStorage.getItem("yavoy_client_chat_id");
      if (!cid) {
        cid = "cliente-" + Math.floor(1000 + Math.random() * 9000);
        localStorage.setItem("yavoy_client_chat_id", cid);
      }
      const cName = (clientObj && (clientObj.name || clientObj.nombre)) || cid.replace("cliente-", "Cliente #");
      return { id: cid, name: "Cliente · " + cName, role: "client", icon: "🙋", label: "Soporte Cliente" };
    }

    return null;
  }

  function setChatOpen(state) {
    isOpen = Boolean(state);
    const box = document.getElementById("yvMiniChat");
    const dot = document.getElementById("yvChatUnreadDot");
    const wrap = document.getElementById("yvFloatingWrap");
    if (!box || !wrap) return;

    if (isOpen) {
      const rect = wrap.getBoundingClientRect();
      const openDown = rect.top < 240;
      const alignLeft = rect.left < 160;
      box.style.transformOrigin = (openDown ? "top " : "bottom ") + (alignLeft ? "left" : "right");
      wrap.style.alignItems = alignLeft ? "flex-start" : "flex-end";

      box.classList.add("yv-open");
      if (dot) dot.style.display = "none";
      const inp = document.getElementById("yvMIn");
      if (inp) setTimeout(() => inp.focus(), 180);
    } else {
      box.classList.remove("yv-open");
    }
  }

  function resetToOrigin(wrap, resetBtn) {
    wrap.classList.add("yv-returning");
    wrap.style.left = "auto";
    wrap.style.top = "auto";
    wrap.style.right = "18px";
    wrap.style.bottom = "18px";
    wrap.style.alignItems = "flex-end";
    if (resetBtn) resetBtn.style.display = "none";
    setTimeout(() => wrap.classList.remove("yv-returning"), 350);
  }

  function enableDrag(wrap, handleBtn, resetBtn) {
    let dragging = false, moved = false, startX = 0, startY = 0, origLeft = 0, origTop = 0;

    function onStart(clientX, clientY) {
      dragging = true; moved = false; startX = clientX; startY = clientY;
      const rect = wrap.getBoundingClientRect();
      origLeft = rect.left; origTop = rect.top;
      wrap.classList.remove("yv-returning");
    }

    function onMove(clientX, clientY) {
      if (!dragging) return;
      const dx = clientX - startX, dy = clientY - startY;
      if (Math.abs(dx) > 5 || Math.abs(dy) > 5) moved = true;
      if (!moved) return;

      const maxLeft = window.innerWidth - wrap.offsetWidth - 8;
      const maxTop = window.innerHeight - wrap.offsetHeight - 8;
      wrap.style.right = "auto";
      wrap.style.bottom = "auto";
      wrap.style.left = Math.max(8, Math.min(maxLeft, origLeft + dx)) + "px";
      wrap.style.top = Math.max(8, Math.min(maxTop, origTop + dy)) + "px";
      if (resetBtn) resetBtn.style.display = "inline-flex";
    }

    function onEnd() {
      if (!dragging) return;
      dragging = false;
      if (!moved) setChatOpen(!isOpen);
    }

    handleBtn.addEventListener("mousedown", (e) => { if (e.button === 0) { e.preventDefault(); onStart(e.clientX, e.clientY); } });
    window.addEventListener("mousemove", (e) => onMove(e.clientX, e.clientY));
    window.addEventListener("mouseup", onEnd);

    handleBtn.addEventListener("touchstart", (e) => { if (e.touches[0]) onStart(e.touches[0].clientX, e.touches[0].clientY); }, { passive: true });
    window.addEventListener("touchmove", (e) => { if (dragging && e.touches[0]) onMove(e.touches[0].clientX, e.touches[0].clientY); }, { passive: true });
    window.addEventListener("touchend", onEnd);

    handleBtn.addEventListener("dblclick", (e) => { e.stopPropagation(); resetToOrigin(wrap, resetBtn); });
    if (resetBtn) resetBtn.addEventListener("click", (e) => { e.stopPropagation(); resetToOrigin(wrap, resetBtn); });
  }

  document.addEventListener("click", (e) => {
    if (!isOpen) return;
    const wrap = document.getElementById("yvFloatingWrap");
    if (wrap && !wrap.contains(e.target)) setChatOpen(false);
  });

  async function run() {
    const session = getActiveRoleSession();
    let wrap = document.getElementById("yvFloatingWrap");

    if (!session) {
      if (wrap) wrap.style.display = "none";
      isOpen = false;
      return;
    }

    const { id, name, icon, label } = session;
    actId = id;

    if (!wrap) {
      wrap = document.createElement("div");
      wrap.id = "yvFloatingWrap";
      wrap.innerHTML = [
        '<div id="yvMiniChat">',
          '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;">',
            '<span style="font-weight:700;color:#76c800;display:flex;align-items:center;gap:5px;">🐰 Soporte ¡Ya voy!</span>',
Usa el código con precaución.
'×',
'',
'',
'',
'',
'>',
'',
'',
'',
'↺',
'',
'💬 Soporte',
'',
'',
''
].join("");
document.body.appendChild(wrap);
enableDrag(wrap, document.getElementById("yvChatToggleBtn"), document.getElementById("yvChatResetPos"));
document.getElementById("yvMClose").onclick = (e) => { e.stopPropagation(); setChatOpen(false); };
document.getElementById("yvMFrm").onsubmit = async (e) => {
e.preventDefault();
const inp = document.getElementById("yvMIn");
if (!inp || !inp.value.trim()) return;
const txt = inp.value.trim();
inp.value = "";
await fetch("/api/chat/" + encodeURIComponent(actId), {
method: "POST",
headers: { "Content-Type": "application/json" },
body: JSON.stringify({ sender: session.role, senderName: name, text: txt })
});
run();
};
}
const lblEl = document.getElementById("yvChatBtnLabel");
if (lblEl) lblEl.textContent = icon + " " + label;
wrap.style.display = "flex";
const msgs = await fetch("/api/chat/" + encodeURIComponent(id), { cache: "no-store" }).then(x => x.json()).catch(() => []);
const listEl = document.getElementById("yvMList");
if (listEl && Array.isArray(msgs)) {
if (!isOpen && msgs.length > lastCount && lastCount > 0) {
const dot = document.getElementById("yvChatUnreadDot");
if (dot) dot.style.display = "inline-block";
}
lastCount = msgs.length;
const sig = id + ":" + JSON.stringify(msgs);
if (listEl.dataset.sig !== sig) {
listEl.dataset.sig = sig;
if (!msgs.length) {
listEl.innerHTML = 'Sin mensajes activos. Escribe para iniciar soporte.';
return;
}
listEl.innerHTML = msgs.map(m => {
const txt = String(m.text || "");
if (txt.includes("Chat finalizado")) {
return '' + txt + '';
}
const s = String(m.sender || m.senderName || "").toLowerCase();
const isGer = s.includes("gerencia") || s.includes("admin") || s === "owner" || m.role === "gerencia";
const av = isGer
? '🐰'
: '' + icon + '';
return '' +
av +
'' +
'' + (m.senderName || (isGer ? 'Gerencia' : name)) + ': ' + txt +
'' +
'';
}).join("");
listEl.scrollTop = listEl.scrollHeight;
}
}
}
setInterval(run, 2500);
if (document.readyState === "loading") {
window.addEventListener("DOMContentLoaded", run);
} else {
run();
}
})();
