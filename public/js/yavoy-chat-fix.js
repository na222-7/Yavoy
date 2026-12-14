(function () {
  if (location.pathname.includes("administrador")) return;

  window.__yavoyRegisterChannelPing = function(chId, name, role) {
    if (!chId) return;
    fetch("/api/chat/" + encodeURIComponent(chId)).catch(() => {});
  };


  let actId = "";
  let isOpen = false;
  let lastCount = 0;

  if (!document.getElementById("yvMiniChatStyles")) {
    const st = document.createElement("style");
    st.id = "yvMiniChatStyles";
    st.textContent = [
      "#yvFloatingWrap { position:fixed; bottom:18px; right:18px; z-index:9999; font-family:inherit,sans-serif; display:none; flex-direction:column; align-items:flex-end; touch-action:none; }",
      "#yvFloatingWrap.yv-returning { transition: left 0.32s ease, top 0.32s ease, right 0.32s ease, bottom 0.32s ease; }",
      "#yvMiniChat { background:#111827; color:#fff; border:2px solid #76c800; border-radius:16px; width:285px; padding:10px; font-size:12px; box-shadow:0 14px 34px rgba(0,0,0,0.45); margin-bottom:10px; transform-origin:bottom right; opacity:0; transform:translateY(14px) scale(0.92); pointer-events:none; visibility:hidden; transition:opacity 0.24s ease, transform 0.24s ease, visibility 0.24s; }",
      "#yvMiniChat.yv-open { opacity:1; transform:translateY(0) scale(1); pointer-events:auto; visibility:visible; }",
      "#yvBtnRow { display:inline-flex; align-items:center; gap:6px; }",
      "#yvChatResetPos { display:none; width:30px; height:30px; border-radius:50%; background:#1e293b; color:#94a3b8; border:1.5px solid rgba(148,163,184,0.45); font-size:14px; font-weight:700; cursor:pointer; align-items:center; justify-content:center; }",
      "#yvChatToggleBtn { background:#111827; color:#fff; border:2px solid #76c800; border-radius:999px; padding:10px 16px; font-weight:700; font-size:13px; cursor:grab; user-select:none; box-shadow:0 6px 18px rgba(0,0,0,0.35); display:inline-flex; align-items:center; gap:7px; }",
      "#yvChatUnreadDot { width:9px; height:9px; border-radius:50%; background:#ef4444; display:none; }"
    ].join("\n");
    document.head.appendChild(st);
  }

  function isShown(id) {
    const el = document.getElementById(id);
    if (!el) return false;
    const cs = getComputedStyle(el);
    return el.offsetParent !== null && cs.display !== "none" && cs.visibility !== "hidden";
  }

  function getActiveRoleSession() {
    if (isShown("splashScreen") || isShown("loginWrap")) return null;

    if (isShown("domiWrap")) {
      const ccTxt = (document.getElementById("domiCedulaDisplay")?.textContent || localStorage.getItem("yavoy_domi_cc") || "").replace(/[^0-9]/g, "");
      const nameTxt = (document.getElementById("domiNameDisplay")?.textContent || "").trim();
      return { id: "domi-" + (ccTxt || "activo"), name: nameTxt ? "Domi · " + nameTxt : (ccTxt ? "Domi " + ccTxt : "Domiciliario"), role: "domi", icon: "🛵", label: "Chat Gerencia" };
    }

    if (isShown("clienteWrap")) {
      let cid = localStorage.getItem("yavoy_client_chat_id");
      if (!cid) {
        cid = "cliente-" + Math.floor(1000 + Math.random() * 9000);
        localStorage.setItem("yavoy_client_chat_id", cid);
      }
      return { id: cid, name: cid.replace("cliente-", "Cliente #"), role: "client", icon: "🙋", label: "Chat Gerencia" };
    }

    try {
      const s = JSON.parse(localStorage.getItem("yavoy_store") || "null");
      if (s && (s.id || s.name)) {
        const slug = String(s.name || s.id).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
        return { id: slug || String(s.id), name: s.name || "Tienda", role: "store", icon: "🏪", label: "Chat Gerencia" };
      }
    } catch (_) {}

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
      box.style.transformOrigin = (rect.top < 240 ? "top " : "bottom ") + (rect.left < 160 ? "left" : "right");
      wrap.style.alignItems = rect.left < 160 ? "flex-start" : "flex-end";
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
    wrap.style.left = "auto"; wrap.style.top = "auto";
    wrap.style.right = "18px"; wrap.style.bottom = "18px";
    wrap.style.alignItems = "flex-end";
    if (resetBtn) resetBtn.style.display = "none";
    setTimeout(() => wrap.classList.remove("yv-returning"), 350);
  }

  function enableDrag(wrap, handleBtn, resetBtn) {
    let dragging = false, moved = false, startX = 0, startY = 0, origLeft = 0, origTop = 0;
    function onStart(cx, cy) {
      dragging = true; moved = false; startX = cx; startY = cy;
      const r = wrap.getBoundingClientRect(); origLeft = r.left; origTop = r.top;
      wrap.classList.remove("yv-returning");
    }
    function onMove(cx, cy) {
      if (!dragging) return;
      const dx = cx - startX, dy = cy - startY;
      if (Math.abs(dx) > 5 || Math.abs(dy) > 5) moved = true;
      if (!moved) return;
      wrap.style.right = "auto"; wrap.style.bottom = "auto";
      wrap.style.left = Math.max(8, Math.min(window.innerWidth - wrap.offsetWidth - 8, origLeft + dx)) + "px";
      wrap.style.top = Math.max(8, Math.min(window.innerHeight - wrap.offsetHeight - 8, origTop + dy)) + "px";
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

      const chatBox = document.createElement("div");
      chatBox.id = "yvMiniChat";

      const head = document.createElement("div");
      head.style.cssText = "display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;";
      const title = document.createElement("span");
      title.style.cssText = "font-weight:700;color:#76c800;display:flex;align-items:center;gap:5px;";
      title.textContent = "🐰 Soporte ¡Ya voy!";
      const closeBtn = document.createElement("button");
      closeBtn.id = "yvMClose";
      closeBtn.type = "button";
      closeBtn.textContent = "×";
      closeBtn.style.cssText = "background:none;border:none;color:#94a3b8;font-size:18px;line-height:1;cursor:pointer;padding:0 4px;";
      head.appendChild(title);
      head.appendChild(closeBtn);

      const listDiv = document.createElement("div");
      listDiv.id = "yvMList";
      listDiv.style.cssText = "height:175px;overflow-y:auto;background:#0f172a;padding:8px;border-radius:10px;margin-bottom:8px;";

      const frm = document.createElement("form");
      frm.id = "yvMFrm";
      frm.style.cssText = "display:flex;gap:5px;";
      const inp = document.createElement("input");
      inp.id = "yvMIn";
      inp.placeholder = "Escribe...";
      inp.style.cssText = "flex:1;padding:7px 9px;border-radius:8px;border:none;color:#000;font-size:12px;";
      const sendBtn = document.createElement("button");
      sendBtn.type = "submit";
      sendBtn.textContent = ">";
      sendBtn.style.cssText = "background:#76c800;color:#fff;border:none;border-radius:8px;padding:0 12px;font-weight:700;cursor:pointer;";
      frm.appendChild(inp);
      frm.appendChild(sendBtn);

      chatBox.appendChild(head);
      chatBox.appendChild(listDiv);
      chatBox.appendChild(frm);

      const btnRow = document.createElement("div");
      btnRow.id = "yvBtnRow";
      const resetBtn = document.createElement("button");
      resetBtn.id = "yvChatResetPos";
      resetBtn.type = "button";
      resetBtn.title = "Volver al punto de inicio";
      resetBtn.textContent = "↺";
      const toggleBtn = document.createElement("button");
      toggleBtn.id = "yvChatToggleBtn";
      toggleBtn.type = "button";
      const lblSpan = document.createElement("span");
      lblSpan.id = "yvChatBtnLabel";
      const dotSpan = document.createElement("span");
      dotSpan.id = "yvChatUnreadDot";
      toggleBtn.appendChild(lblSpan);
      toggleBtn.appendChild(dotSpan);

      btnRow.appendChild(resetBtn);
      btnRow.appendChild(toggleBtn);
      wrap.appendChild(chatBox);
      wrap.appendChild(btnRow);
      document.body.appendChild(wrap);

      enableDrag(wrap, toggleBtn, resetBtn);
      closeBtn.onclick = (e) => { e.stopPropagation(); setChatOpen(false); };
      frm.onsubmit = async (e) => {
        e.preventDefault();
        if (!inp.value.trim()) return;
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
        listEl.innerHTML = "";
        if (!msgs.length) {
          const empty = document.createElement("div");
          empty.style.cssText = "color:#64748b;text-align:center;margin-top:55px;font-size:11.5px;";
          empty.textContent = "Sin mensajes activos. Escribe para iniciar soporte.";
          listEl.appendChild(empty);
          return;
        }
        msgs.forEach(m => {
          const txt = String(m.text || "");
          if (txt.includes("Chat finalizado")) {
            const sys = document.createElement("div");
            sys.style.cssText = "text-align:center;margin:8px auto;padding:4px 12px;border-radius:999px;background:rgba(239,68,68,0.2);border:1px solid rgba(248,113,113,0.45);color:#fca5a5;font-weight:700;font-size:11px;width:fit-content;";
            sys.textContent = txt;
            listEl.appendChild(sys);
            return;
          }
          const s = String(m.sender || m.senderName || "").toLowerCase();
          const isGer = s.includes("gerencia") || s.includes("admin") || s === "owner" || m.role === "gerencia";
          const row = document.createElement("div");
          row.style.cssText = "display:flex;align-items:flex-end;gap:6px;margin-bottom:6px;flex-direction:" + (isGer ? "row" : "row-reverse") + ";";
          const av = document.createElement("div");
          av.style.cssText = "width:24px;height:24px;border-radius:50%;display:flex;align-items:center;justify-content:center;flex-shrink:0;" + (isGer ? "font-size:13px;background:#16a34a;color:#fff;border:1.5px solid #86efac;" : "font-size:12px;background:#1e293b;color:#38bdf8;border:1.5px solid rgba(56,189,248,0.5);");
          av.textContent = isGer ? "🐰" : icon;
          const bub = document.createElement("div");
          bub.style.cssText = "padding:5px 8px;border-radius:8px;max-width:78%;color:#fff;line-height:1.3;background:" + (isGer ? "#1e293b" : "#14532d") + ";";
          const auth = document.createElement("b");
          auth.style.cssText = "font-size:10px;opacity:0.85;";
          auth.textContent = (m.senderName || (isGer ? "Gerencia" : name)) + ": ";
          bub.appendChild(auth);
          bub.appendChild(document.createTextNode(txt));
          row.appendChild(av);
          row.appendChild(bub);
          listEl.appendChild(row);
        });
        listEl.scrollTop = listEl.scrollHeight;
      }
    }
  }

  setInterval(run, 2000);
  if (document.readyState === "loading") {
    window.addEventListener("DOMContentLoaded", run);
  } else {
    run();
  }
})();






;(function(){
  if (window.__yavoyOneClickChat) return;
  window.__yavoyOneClickChat = true;
  let downX = 0, downY = 0, downTime = 0, blockNextClick = false;

  document.addEventListener("pointerdown", function(e){
    const btn = e.target.closest("#yvChatToggleBtn");
    if (!btn) return;
    downX = e.clientX;
    downY = e.clientY;
    downTime = Date.now();
  }, true);

  document.addEventListener("pointerup", function(e){
    const btn = e.target.closest("#yvChatToggleBtn");
    if (!btn) return;
    const dist = Math.hypot(e.clientX - downX, e.clientY - downY);
    const elapsed = Date.now() - downTime;
    if (dist < 12 && elapsed < 450) {
      const box = document.getElementById("yvMiniChat");
      if (box) {
        blockNextClick = true;
        e.preventDefault();
        e.stopImmediatePropagation();
        const willOpen = !box.classList.contains("yv-open");
        box.classList.toggle("yv-open", willOpen);
        box.style.opacity = willOpen ? "1" : "";
        box.style.visibility = willOpen ? "visible" : "";
        box.style.pointerEvents = willOpen ? "auto" : "";
        const dot = document.getElementById("yvChatUnreadDot");
        if (dot && willOpen) dot.style.display = "none";
      }
    }
  }, true);

  document.addEventListener("click", function(e){
    if (!blockNextClick) return;
    const btn = e.target.closest("#yvChatToggleBtn");
    if (btn) {
      blockNextClick = false;
      e.preventDefault();
      e.stopImmediatePropagation();
    }
  }, true);
})();
