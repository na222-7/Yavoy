(function () {
  if (window.__yavoyChatPastelV3) return;
  window.__yavoyChatPastelV3 = true;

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

  function isDarkColor(rgb) {
    const m = String(rgb || "").match(/rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([0-9.]+))?\)/);
    if (!m) return false;
    const alpha = m[4] === undefined ? 1 : Number(m[4]);
    if (alpha < 0.25) return false;
    const lum = (Number(m[1]) * 299 + Number(m[2]) * 587 + Number(m[3]) * 114) / 1000;
    return lum < 115;
  }

  function applyPastel() {
    const found = findChatPanel();
    if (!found) return;
    const { panel, input } = found;
    disableInputHistory(input);

    panel.classList.add("yv-pastel-chat");
    const head = panel.firstElementChild;
    if (head) head.classList.add("yv-pastel-head");

    if (input.parentElement) {
      input.parentElement.classList.add("yv-pastel-foot");
      input.parentElement.setAttribute("autocomplete", "off");
      const sendBtn = input.parentElement.querySelector("button");
      if (sendBtn) sendBtn.classList.add("yv-pastel-send");
    }
    input.classList.add("yv-pastel-input");

    Array.from(panel.children).forEach((ch) => {
      if (ch !== head && !ch.contains(input)) {
        ch.classList.add("yv-pastel-body");
        ch.style.setProperty("background", "#f7fbf9", "important");
        ch.style.setProperty("background-color", "#f7fbf9", "important");
      }
    });

    panel.querySelectorAll(".yv-pastel-body *").forEach((el) => {
      if (el.tagName === "IMG") return;
      const txt = (el.textContent || "").trim();
      const bg = getComputedStyle(el).backgroundColor;
      if (/finalizado por gerencia/i.test(txt) && el.children.length === 0) {
        el.classList.add("yv-pastel-closed");
      } else if (el.children.length === 0 && txt.length > 0 && (isDarkColor(bg) || /rgb\(22,\s*101|rgb\(20,\s*83|rgb\(6,\s*95/i.test(bg))) {
        el.classList.add("yv-pastel-bubble");
      } else if (el.children.length > 0 && isDarkColor(bg)) {
        el.style.setProperty("background", "transparent", "important");
        el.style.setProperty("background-color", "transparent", "important");
      }
    });
  }

  const st = document.createElement("style");
  st.textContent = `
    .yv-pastel-chat{background:#f7fbf9 !important;border:1px solid #d1e7dd !important;border-radius:20px !important;box-shadow:0 20px 44px rgba(15,23,42,.12) !important;overflow:hidden !important;padding:0 !important;animation:yvPastelPop .22s cubic-bezier(.22,1,.36,1)}
    .yv-pastel-head,.yv-pastel-head *{background:#e6f7ef !important;color:#14532d !important;border-color:#b7e4c7 !important}
    .yv-pastel-head{border-bottom:1.5px solid #b7e4c7 !important;padding:12px 15px !important;margin:0 !important}
    .yv-pastel-body{background:#f7fbf9 !important;padding:12px !important;margin:0 !important;scrollbar-width:thin;scrollbar-color:#b7e4c7 transparent}
    .yv-pastel-body::-webkit-scrollbar{width:5px}
    .yv-pastel-body::-webkit-scrollbar-thumb{background:#b7e4c7;border-radius:999px}
    .yv-pastel-body > div{background:transparent !important;animation:yvPastelMsg .22s ease both}
    .yv-pastel-body img{border-radius:999px !important;border:2px solid #86efac !important;background:#ffffff !important}
    .yv-pastel-bubble{background:#d8f3dc !important;color:#1b4332 !important;border:1px solid #b7e4c7 !important;border-radius:14px !important;padding:9px 12px !important;font-size:13px !important;font-weight:500 !important;line-height:1.4 !important;box-shadow:0 2px 6px rgba(20,83,45,.06) !important}
    .yv-pastel-closed{background:#fff1f2 !important;color:#9f1239 !important;border:1px solid #fecdd3 !important;border-radius:999px !important;padding:5px 12px !important;font-size:11.5px !important;font-weight:700 !important}
    .yv-pastel-foot{background:#ffffff !important;border-top:1px solid #d1e7dd !important;padding:10px 12px !important;margin:0 !important;gap:8px !important}
    .yv-pastel-input{background:#f0fdf4 !important;color:#14532d !important;border:1px solid #b7e4c7 !important;border-radius:12px !important;padding:9px 12px !important;font-size:13px !important;box-shadow:none !important;outline:none !important}
    .yv-pastel-input:focus{background:#ffffff !important;border-color:#52b788 !important;box-shadow:0 0 0 3px rgba(82,183,136,.18) !important}
    .yv-pastel-send{background:#74c69d !important;color:#0b3b24 !important;border:1px solid #52b788 !important;border-radius:12px !important;font-weight:800 !important;box-shadow:none !important}
    @keyframes yvPastelPop{from{opacity:0;transform:translateY(8px) scale(.97)}to{opacity:1;transform:translateY(0) scale(1)}}
    @keyframes yvPastelMsg{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:translateY(0)}}
    @media (prefers-reduced-motion:reduce){.yv-pastel-chat,.yv-pastel-body > div{animation:none !important}}
  `;
  document.head.appendChild(st);

  window.addEventListener("DOMContentLoaded", () => {
    applyPastel();
    setInterval(applyPastel, 350);
  });
})();

(function () {
  const fixText = () => {
    document.querySelectorAll(".yv-pastel-body *").forEach((el) => {
      if (el.tagName === "IMG") return;
      const txt = (el.textContent || "").trim();
      if (!txt) return;

      if (/finalizado por gerencia/i.test(txt) && el.children.length === 0) {
        el.style.setProperty("background", "#fff1f2", "important");
        el.style.setProperty("color", "#9f1239", "important");
        el.style.setProperty("border", "1px solid #fecdd3", "important");
        el.style.setProperty("border-radius", "999px", "important");
        el.style.setProperty("padding", "5px 12px", "important");
        return;
      }

      if (el.tagName === "STRONG" || el.tagName === "B" || /:$/.test(txt)) {
        el.style.setProperty("background", "transparent", "important");
        el.style.setProperty("border", "none", "important");
        el.style.setProperty("padding", "0", "important");
        el.style.setProperty("color", "#14532d", "important");
        el.style.setProperty("font-weight", "800", "important");
        const bubble = el.parentElement;
        if (bubble && !bubble.querySelector("img")) {
          bubble.style.setProperty("display", "inline-block", "important");
          bubble.style.setProperty("background", "#e6f7ef", "important");
          bubble.style.setProperty("color", "#334155", "important");
          bubble.style.setProperty("border", "1px solid #b7e4c7", "important");
          bubble.style.setProperty("border-radius", "14px", "important");
          bubble.style.setProperty("padding", "8px 12px", "important");
          bubble.style.setProperty("font-size", "13px", "important");
          bubble.style.setProperty("line-height", "1.4", "important");
          bubble.style.setProperty("max-width", "78%", "important");
        }
        return;
      }

      el.style.setProperty("color", "#334155", "important");
    });
  };
  window.addEventListener("DOMContentLoaded", () => {
    fixText();
    setInterval(fixText, 300);
  });
})();
