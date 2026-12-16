(function () {
  if (window.__yavoyStoreMenuCleanV3) return;
  window.__yavoyStoreMenuCleanV3 = true;

  const esc = (s) => String(s || "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const cop = (n) => "$" + Number(n || 0).toLocaleString("es-CO");
  const notify = (t) => (typeof showToast === "function" ? showToast(t) : alert(t));
  let pendingImage = "";

  function compressImage(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error("No se pudo leer la imagen."));
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error("Archivo de imagen inválido."));
        img.onload = () => {
          const maxSide = 480;
          const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
          const canvas = document.createElement("canvas");
          canvas.width = Math.max(1, Math.round(img.width * scale));
          canvas.height = Math.max(1, Math.round(img.height * scale));
          canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
          resolve(canvas.toDataURL("image/jpeg", 0.78));
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }

  window.yvDeleteMenuItem = async function (id, name) {
    if (!confirm('¿Eliminar "' + name + '" del menú?')) return;
    const res = await fetch("/api/menu/delete", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, name })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.ok) return notify(data.error || "No se pudo eliminar.");
    notify(name + " eliminado del menú.");
    renderStoreMenuBox(true);
  };

  window.yvEditItemName = async function (id, currentName, price, cat, desc) {
    const raw = prompt("Nuevo nombre para el producto:", String(currentName || ""));
    if (raw === null) return;
    const name = String(raw).trim();
    if (!name) return notify("El nombre no puede quedar vacío.");
    const store = (document.getElementById("storeHeading")?.textContent || "Tienda Ferre").trim();
    const res = await fetch("/api/menu/save", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, name, price, cat, desc, store })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.ok) return notify(data.error || "No se pudo actualizar el nombre.");
    notify("Nombre actualizado a: " + name);
    renderStoreMenuBox(true);
  };

  window.yvEditItemPrice = async function (id, name, currentPrice, cat, desc) {
    const raw = prompt('Nuevo precio en COP para "' + name + '":', String(currentPrice || 0));
    if (raw === null) return;
    const price = Math.max(0, Number(String(raw).replace(/\D/g, "") || 0));
    const store = (document.getElementById("storeHeading")?.textContent || "Tienda Ferre").trim();
    const res = await fetch("/api/menu/save", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, name, price, cat, desc, store })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.ok) return notify(data.error || "No se pudo actualizar el precio.");
    notify("Precio actualizado en " + name + ": " + cop(price));
    renderStoreMenuBox(true);
  };

  window.yvToggleMenuItem = async function (id, name, nextAvailable) {
    const res = await fetch("/api/menu/toggle", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, name, available: Boolean(nextAvailable) })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.ok) return notify(data.error || "No se pudo actualizar.");
    notify(name + ": " + (nextAvailable ? "Disponible" : "Agotado"));
    renderStoreMenuBox(true);
  };

  window.yvChangeItemPhoto = async function (id, name, price, cat, desc, inputEl) {
    const file = inputEl?.files?.[0];
    if (!file) return;
    try {
      const image = await compressImage(file);
      const cardEl = inputEl.closest("[data-yv-menu-card]");
      if (cardEl && cardEl.firstElementChild) {
        const imgTag = document.createElement("img");
        imgTag.src = image;
        imgTag.alt = name;
        imgTag.style.cssText = "width:46px;height:46px;object-fit:cover;border-radius:10px;flex:none;";
        cardEl.firstElementChild.replaceWith(imgTag);
      }
      const store = (document.getElementById("storeHeading")?.textContent || "Tienda Ferre").trim();
      const res = await fetch("/api/menu/save", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, name, price, cat, desc, store, image })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) return notify(data.error || "No se pudo guardar la foto.");
      notify("Foto actualizada en " + name);
      renderStoreMenuBox(true);
    } catch (e) {
      notify(e.message || "Error procesando la imagen.");
    }
  };
  function ensureAddForm(box) {
    if (document.getElementById("yvAddProdForm")) return;
    const form = document.createElement("form");
    form.id = "yvAddProdForm";
    form.style.cssText = "display:grid;grid-template-columns:repeat(auto-fit,minmax(145px,1fr));gap:8px;margin-bottom:12px;padding:10px;border-radius:12px;background:#f8fafc;border:1px solid #e2e8f0;align-items:center;";
    form.innerHTML =
      '<input id="yvNewProdName" type="text" placeholder="Nombre producto" required style="padding:8px 10px;border:1px solid #cbd5e1;border-radius:8px;font-size:12.5px;" />' +
      '<input id="yvNewProdPrice" type="number" min="0" step="500" placeholder="Precio ($)" required style="padding:8px 10px;border:1px solid #cbd5e1;border-radius:8px;font-size:12.5px;" />' +
      '<select id="yvNewProdCat" style="padding:8px 10px;border:1px solid #cbd5e1;border-radius:8px;font-size:12.5px;"><option value="hamburguesas">Hamburguesas</option><option value="pollo">Pollo & Asados</option><option value="bebidas">Bebidas</option><option value="todos">Otros</option></select>' +
      '<input id="yvNewProdDesc" type="text" placeholder="Descripción corta" style="padding:8px 10px;border:1px solid #cbd5e1;border-radius:8px;font-size:12.5px;" />' +
      '<label class="mini-btn" style="text-align:center;cursor:pointer;">Subir foto<input id="yvNewProdImg" type="file" accept="image/*" style="display:none;" /></label>' +
      '<button type="submit" class="act-btn green" style="padding:8px 12px;font-size:12.5px;">+ Agregar producto</button>';
    box.appendChild(form);

    form.querySelector("#yvNewProdImg").addEventListener("change", async (e) => {
      const f = e.target.files?.[0];
      if (!f) return;
      try {
        pendingImage = await compressImage(f);
        let prev = form.querySelector("#yvNewProdPreview");
        if (!prev) {
          prev = document.createElement("img");
          prev.id = "yvNewProdPreview";
          prev.style.cssText = "width:40px;height:40px;object-fit:cover;border-radius:8px;border:1px solid #cbd5e1;";
          form.insertBefore(prev, form.querySelector('button[type="submit"]'));
        }
        prev.src = pendingImage;
        notify("Foto lista para guardar.");
      } catch (err) {
        notify(err.message || "Imagen no válida.");
      }
    });

    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const store = (document.getElementById("storeHeading")?.textContent || "Tienda Ferre").trim();
      const res = await fetch("/api/menu/save", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: form.querySelector("#yvNewProdName").value.trim(),
          price: Number(form.querySelector("#yvNewProdPrice").value || 0),
          cat: form.querySelector("#yvNewProdCat").value,
          desc: form.querySelector("#yvNewProdDesc").value.trim(),
          store,
          image: pendingImage
        })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) return notify(data.error || "No se pudo guardar.");
      pendingImage = "";
      form.querySelector("#yvNewProdPreview")?.remove();
      form.reset();
      notify("Producto agregado al menú.");
      renderStoreMenuBox(true);
    });
  }

  async function renderStoreMenuBox(force) {
    const home = document.getElementById("homeWrap");
    if (!home || getComputedStyle(home).display === "none") return;
    if (!force && document.activeElement?.closest("#yvAddProdForm")) return;

    let box = document.getElementById("yvStoreMenuBox");
    if (!box) {
      box = document.createElement("section");
      box.id = "yvStoreMenuBox";
      box.className = "panel-box";
      box.style.marginTop = "14px";
      home.appendChild(box);
    }
    if (!box.querySelector("#yvStoreMenuTitle")) {
      box.innerHTML = '<h3 id="yvStoreMenuTitle" class="section-title">Menú y disponibilidad</h3>';
    }
    ensureAddForm(box);

    let grid = document.getElementById("yvStoreMenuGrid");
    if (!grid) {
      grid = document.createElement("div");
      grid.id = "yvStoreMenuGrid";
      grid.style.cssText = "display:grid;grid-template-columns:repeat(auto-fill,minmax(250px,1fr));gap:10px;";
      box.appendChild(grid);
    }

    try {
      const res = await fetch("/api/menu", { cache: "no-store" });
      const data = await res.json().catch(() => ({}));
      const items = Array.isArray(data.items) ? data.items : [];
      grid.innerHTML = !items.length
        ? '<p style="font-size:13px;color:var(--muted);">Agrega tu primer producto con foto arriba.</p>'
        : items.map((it) => {
            const ok = it.available !== false;
            const thumb = it.image
              ? '<img src="' + it.image + '" alt="' + esc(it.name) + '" style="width:46px;height:46px;object-fit:cover;border-radius:10px;flex:none;' + (ok ? "" : "filter:grayscale(1);opacity:.65;") + '" />'
              : '<div style="width:46px;height:46px;border-radius:10px;background:#e2e8f0;color:#64748b;display:flex;align-items:center;justify-content:center;font-size:11px;font-weight:700;flex:none;">Sin foto</div>';
            const idArg = "'" + esc(it.id) + "'";
            const nameArg = "'" + esc(it.name) + "'";
            const catArg = "'" + esc(it.cat || "todos") + "'";
            const descArg = "'" + esc(it.desc || "") + "'";
            const priceNum = Number(it.price || 0);
            return '<div data-yv-menu-card="1" style="display:flex;justify-content:space-between;align-items:center;gap:8px;padding:9px 10px;border-radius:12px;border:1px solid ' + (ok ? "#bbf7d0" : "#cbd5e1") + ';background:' + (ok ? "#f0fdf4" : "#f1f5f9") + ';">' +
              thumb +
              '<div style="min-width:0;flex:1;">' +
                '<div style="font-size:13px;font-weight:700;color:' + (ok ? "#0f172a" : "#64748b") + ';white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">' + esc(it.name) + '</div>' +
                '<div style="font-size:11.5px;color:#64748b;">' + cop(priceNum) + ' · ' + (ok ? "Disponible" : "Agotado") + '</div>' +
              '</div>' +
              '<div style="display:flex;flex-direction:column;gap:4px;">' +
                '<button type="button" class="mini-btn' + (ok ? " ok" : "") + '" onclick="yvToggleMenuItem(' + idArg + ',' + nameArg + ',' + (!ok) + ')">' + (ok ? "Disponible" : "Agotado") + '</button>' +
                '<button type="button" class="mini-btn" style="font-size:10.5px;" onclick="yvEditItemName(' + idArg + ',' + nameArg + ',' + priceNum + ',' + catArg + ',' + descArg + ')">Nombre</button>' +
                '<button type="button" class="mini-btn" style="font-size:10.5px;" onclick="yvEditItemPrice(' + idArg + ',' + nameArg + ',' + priceNum + ',' + catArg + ',' + descArg + ')">Precio</button>' +
                '<label class="mini-btn" style="text-align:center;cursor:pointer;font-size:10.5px;">Foto<input type="file" accept="image/*" style="display:none;" onchange="yvChangeItemPhoto(' + idArg + ',' + nameArg + ',' + priceNum + ',' + catArg + ',' + descArg + ',this)" /></label>' +
                '<button type="button" class="mini-btn" style="color:#b91c1c;border-color:#fecaca;background:#fef2f2;font-size:10.5px;" onclick="yvDeleteMenuItem(' + idArg + ',' + nameArg + ')">Eliminar</button>' +
              '</div>' +
            '</div>';
          }).join("");
    } catch (_) {}
  }

  window.addEventListener("DOMContentLoaded", () => {
    renderStoreMenuBox(true);
    setInterval(() => renderStoreMenuBox(false), 6000);
  });
})();
