(function () {
  if (window.__yavoyChatPolishV2) return;
  window.__yavoyChatPolishV2 = true;

  function findChatPanel() {
    const input = Array.from(document.querySelectorAll("input, textarea")).find((el) =>
      /escribe/i.test(el.getAttribute("placeholder") || "")
    );
    let node = input ? input.parentElement : null;
    while (node && node !== document.body) {
      const txt = node.textContent || "";
      if (/soporte/i.test(txt) && node.getBoundingClientRect().height >= 180) {
        return { panel: node, input };
      }
      node = node.parentElement;
    }
    return null;
  }

  function disableInputHistory(input) {
    if (!input || input.dataset.yvNoAuto === "1") return;
    input.dataset.yvNoAuto = "1";
    input.setAttribute("autocomplete", "new-password");
    input.setAttribute("autocorrect", "off");
    input.setAttribute("autocapitalize", "off");
    input.setAttribute("spellcheck", "false");
    input.setAttribute("aria-autocomplete", "none");
    input.setAttribute("data-lpignore", "true");
    input.setAttribute("data-form-type", "other");
    input.setAttribute("name", "yv_chat_msg_" + Math.random().toString(36).slice(2, 8));
  }

  function applyPolish() {
    const found = findChatPanel();
    if (!found) return;
    const { panel, input } = found;
    disableInputHistory(input);

    if (!panel.classList.contains("yv-chat-v2")) {
      panel.classList.add("yv-chat-v2");
      const head = panel.firstElementChild;
      if (head) head.classList.add("yv-chat-v2-head");

      if (input.parentElement) {
        input.parentElement.classList.add("yv-chat-v2-foot");
        input.parentElement.setAttribute("autocomplete", "off");
        const sendBtn = input.parentElement.querySelector("button");
        if (sendBtn) sendBtn.classList.add("yv-chat-v2-send");
      }
      input.classList.add("yv-chat-v2-input");

      Array.from(panel.children).forEach((ch) => {
        if (ch !== head && !ch.contains(input)) {
          ch.classList.add("yv-chat-v2-body");
        }
      });
    }

    const body = panel.querySelector(".yv-chat-v2-body");
    if (!body) return;
    body.querySelectorAll("div").forEach((el) => {
      if (el.querySelector("img")) return;
      const txt = (el.textContent || "").trim();
      if (!txt) return;
      if (/finalizado por gerencia/i.test(txt) && el.children.length === 0) {
        el.classList.add("yv-chat-v2-closed");
      } else if (el.children.length === 0 && txt.length > 1) {
        const bg = getComputedStyle(el).backgroundColor || "";
        if (bg && bg !== "rgba(0, 0, 0, 0)" && bg !== "transparent") {
          el.classList.add("yv-chat-v2-bubble");
        }
      }
    });
  }

  const st = document.createElement("style");
  st.textContent = `
    .yv-chat-v2{background:#ffffff !important;border:1px solid #d8e1e8 !important;border-radius:20px !important;box-shadow:0 24px 52px rgba(15,23,42,.18) !important;overflow:hidden !important;padding:0 !important;animation:yvChatPop .22s cubic-bezier(.22,1,.36,1)}
    .yv-chat-v2-head{background:linear-gradient(135deg,#0f172a 0%,#16243b 100%) !important;color:#f8fafc !important;border-bottom:2.5px solid #10b981 !important;padding:12px 15px !important;margin:0 !important}
    .yv-chat-v2-body,.yv-chat-v2-body > div{background-color:#f4f7f9 !important;border-color:transparent !important}
    .yv-chat-v2-body{padding:12px !important;margin:0 !important;border-radius:0 !important;scrollbar-width:thin;scrollbar-color:#cbd5e1 transparent}
    .yv-chat-v2-body::-webkit-scrollbar{width:5px}
    .yv-chat-v2-body::-webkit-scrollbar-thumb{background:#cbd5e1;border-radius:999px}
    .yv-chat-v2-body > div{animation:yvBubbleIn .22s cubic-bezier(.22,1,.36,1) both}
    .yv-chat-v2-body img{border-radius:999px !important;border:2px solid #10b981 !important;background:#ffffff !important;box-shadow:0 2px 8px rgba(15,23,42,.12)}
    .yv-chat-v2-bubble{background:#ffffff !important;color:#0f172a !important;border:1px solid #e2e8f0 !important;border-radius:14px !important;padding:9px 12px !important;font-size:13px !important;line-height:1.4 !important;box-shadow:0 3px 10px rgba(15,23,42,.05) !important}
    .yv-chat-v2-closed{background:#fef2f2 !important;color:#991b1b !important;border:1px solid #fecaca !important;border-radius:999px !important;padding:5px 12px !important;font-size:11.5px !important;font-weight:700 !important}
    .yv-chat-v2-foot{background:#ffffff !important;border-top:1px solid #e2e8f0 !important;padding:10px 12px !important;margin:0 !important;gap:8px !important}
    .yv-chat-v2-input{background:#f1f5f9 !important;color:#0f172a !important;border:1px solid #cbd5e1 !important;border-radius:12px !important;padding:9px 12px !important;font-size:13px !important;box-shadow:none !important;outline:none !important}
    .yv-chat-v2-input:focus{background:#ffffff !important;border-color:#10b981 !important;box-shadow:0 0 0 3px rgba(16,185,129,.16) !important}
    .yv-chat-v2-send{background:linear-gradient(135deg,#10b981,#059669) !important;color:#ffffff !important;border:none !important;border-radius:12px !important;box-shadow:0 4px 12px rgba(5,150,105,.26) !important}
    @keyframes yvChatPop{from{opacity:0;transform:translateY(8px) scale(.97)}to{opacity:1;transform:translateY(0) scale(1)}}
    @keyframes yvBubbleIn{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:translateY(0)}}
    @media (prefers-reduced-motion:reduce){.yv-chat-v2,.yv-chat-v2-body > div{animation:none !important}}
  `;
  document.head.appendChild(st);

  window.addEventListener("DOMContentLoaded", () => {
    applyPolish();
    setInterval(applyPolish, 450);
  });
})();
