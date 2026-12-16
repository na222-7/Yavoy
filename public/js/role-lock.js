(function () {
  if (window.__yavoyRoleLockV1) return;
  window.__yavoyRoleLockV1 = true;

  const ROLE_KEY = "yv_locked_role";
  const TOKEN_KEY = "yv_role_token";
  const WRAP_BY_ROLE = {
    cliente: "clienteWrap",
    tienda: "homeWrap",
    domiciliario: "domiWrap"
  };

  function getLockedRole() {
    const s = (sessionStorage.getItem(ROLE_KEY) || "").trim().toLowerCase();
    const l = (localStorage.getItem(ROLE_KEY) || "").trim().toLowerCase();
    if (s && l && s !== l) {
      clearLock();
      return "";
    }
    return WRAP_BY_ROLE[s] ? s : "";
  }

  function setLock(role, token) {
    const clean = String(role || "").trim().toLowerCase();
    if (!WRAP_BY_ROLE[clean]) return;
    sessionStorage.setItem(ROLE_KEY, clean);
    localStorage.setItem(ROLE_KEY, clean);
    if (token) {
      sessionStorage.setItem(TOKEN_KEY, String(token));
      localStorage.setItem(TOKEN_KEY, String(token));
    }
    enforcePanels();
  }

  function clearLock() {
    sessionStorage.removeItem(ROLE_KEY);
    localStorage.removeItem(ROLE_KEY);
    sessionStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(TOKEN_KEY);
  }

  function enforcePanels() {
    const active = getLockedRole();
    Object.entries(WRAP_BY_ROLE).forEach(([role, id]) => {
      const el = document.getElementById(id);
      if (!el) return;
      if (active && role !== active && getComputedStyle(el).display !== "none") {
        el.style.setProperty("display", "none", "important");
      }
    });
  }

  const origFetch = window.fetch;
  window.fetch = function (url, opts) {
    const u = String(url || "");
    const tok = sessionStorage.getItem(TOKEN_KEY) || localStorage.getItem(TOKEN_KEY) || "";
    const role = getLockedRole();
    if (tok && u.startsWith("/api/")) {
      const headers = new Headers((opts && opts.headers) || {});
      headers.set("X-Yavoy-Role-Token", tok);
      if (role) headers.set("X-Yavoy-Role", role);
      opts = Object.assign({}, opts || {}, { headers });
    }
    return origFetch.call(this, url, opts).then((res) => {
      if (res.ok && /\/api\/(cliente|tienda|store|domi|auth)\/(login|register)/i.test(u)) {
        res.clone().json().then((data) => {
          if (data && data.ok && data.roleToken && data.lockedRole) {
            setLock(data.lockedRole, data.roleToken);
          }
        }).catch(() => {});
      }
      return res;
    });
  };

  document.addEventListener("click", (e) => {
    const btn = e.target && e.target.closest ? e.target.closest("button") : null;
    if (btn && /^salir$/i.test((btn.textContent || "").trim())) {
      clearLock();
    }
  }, true);

  window.addEventListener("storage", (e) => {
    if (e.key === ROLE_KEY || e.key === TOKEN_KEY) {
      enforcePanels();
    }
  });

  window.addEventListener("DOMContentLoaded", () => {
    Object.values(WRAP_BY_ROLE).forEach((id) => {
      const el = document.getElementById(id);
      if (!el) return;
      new MutationObserver(enforcePanels).observe(el, {
        attributes: true,
        attributeFilter: ["style", "class"]
      });
    });
    setInterval(enforcePanels, 800);
  });
})();
