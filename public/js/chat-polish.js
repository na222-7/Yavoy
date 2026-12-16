(function () {
  if (window.__yavoyChatPolishV1) return;
  window.__yavoyChatPolishV1 = true;

  function findChatPanel() {
    const input = Array.from(document.querySelectorAll("input, textarea")).find((el) =>
      /escribe/i.test(el.getAttribute("placeholder") || "")
    );
    let node = input ? input.parentElement : null;
    while (node && node !== document.body) {
      const txt = node.textContent || "";
      if (/soporte/i.test(txt) && node.getBoundingClientRect().height >= 180) {
        return node;
      }
      node = node.parentElement;
    }
    return null;
  }

  function applyPolish() {
    const panel = findChatPanel();
    if (!panel || panel.classList.contains("yv-chat-polished")) return;
    panel.classList.add("yv-chat-polished");

    const head = panel.firstElementChild;
    if (head) head.classList.add("yv-chat-head");

    const input = panel.querySelector("input, textarea");
    if (input) {
      input.classList.add("yv-chat-input");
      if (input.parentElement) input.parentElement.classList.add("yv-chat-foot");
      const sendBtn = input.parentElement?.querySelector("button");
      if (sendBtn) sendBtn.classList.add("yv-chat-send");
    }

    Array.from(panel.children).forEach((ch) => {
      if (ch !== head && !ch.contains(input)) {
        ch.classList.add("yv-chat-body");
      }
    });
  }

  const st = document.createElement("style");
  st.textContent = `
    .yv-chat-polished{background:#ffffff !important;border:1px solid #cbd5e1 !important;border-radius:20px !important;box-shadow:0 22px 48px rgba(15,23,42,.2) !important;overflow:hidden !important;animation:yvChatOpen .24s cubic-bezier(.22,1,.36,1)}
    .yv-chat-head{background:linear-gradient(135deg,#0f172a,#1e293b) !important;color:#f8fafc !important;border-bottom:2px solid #10b981 !important;padding:12px 14px !important}
    .yv-chat-body{background:#f8fafc !important;padding:12px !important;scrollbar-width:thin;scrollbar-color:#cbd5e1 transparent}
    .yv-chat-body::-webkit-scrollbar{width:5px}
    .yv-chat-body::-webkit-scrollbar-track{background:transparent}
    .yv-chat-body::-webkit-scrollbar-thumb{background:#cbd5e1;border-radius:999px}
    .yv-chat-body > div{animation:yvMsgSlide .26s cubic-bezier(.22,1,.36,1) both}
    .yv-chat-body img{border-radius:999px !important;border:1.5px solid #10b981 !important;box-shadow:0 2px 6px rgba(15,23,42,.12)}
    .yv-chat-foot{background:#ffffff !important;border-top:1px solid #e2e8f0 !important;padding:10px 12px !important;gap:8px !important}
    .yv-chat-input{background:#f1f5f9 !important;color:#0f172a !important;border:1px solid #cbd5e1 !important;border-radius:12px !important;padding:9px 12px !important;outline:none !important;transition:border-color .18s ease,box-shadow .18s ease}
    .yv-chat-input:focus{border-color:#10b981 !important;background:#ffffff !important;box-shadow:0 0 0 3px rgba(16,185,129,.15) !important}
    .yv-chat-send{background:linear-gradient(135deg,#10b981,#059669) !important;color:#ffffff !important;border:none !important;border-radius:12px !important;box-shadow:0 4px 12px rgba(5,150,105,.28) !important;transition:transform .15s ease}
    .yv-chat-send:active{transform:scale(.94)}
    @keyframes yvChatOpen{from{opacity:0;transform:translateY(10px) scale(.97)}to{opacity:1;transform:translateY(0) scale(1)}}
    @keyframes yvMsgSlide{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:translateY(0)}}
    @media (prefers-reduced-motion:reduce){.yv-chat-polished,.yv-chat-body > div,.yv-chat-send{animation:none !important;transition:none !important}}
  `;
  document.head.appendChild(st);

  window.addEventListener("DOMContentLoaded", () => {
    applyPolish();
    setInterval(applyPolish, 700);
  });
})();
