export function readImage(file) {
  if (file.size > 3 * 1024 * 1024 || !["image/jpeg","image/png","image/webp"].includes(file.type)) {
    throw new Error("Choose a JPEG, PNG or WebP image up to 3 MB.");
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error("Image could not be read."));
    reader.readAsDataURL(file);
  });
}

export function catalogUI({ byId, node, request, endpoint, run, updated, format }) {
  const form = byId("productForm");
  const dialog = byId("productDialog");
  const field = key => form.elements.namedItem(key);
  const filters = byId("filters");
  const select = filters.elements.category;
  const variants = byId("variants");
  let data, editing, editable, csv, previewRevision;
  const execute = body => request(endpoint("catalog"), "POST", { revision: data.revision, ...body });

  function button(label, action, context) {
    const b = node("button", label);
    b.type = "button";
    b.setAttribute("aria-label", label + " " + context);
    b.onclick = action;
    return b;
  }

  function clearReport() {
    csv = previewRevision = undefined;
    byId("report").replaceChildren();
    byId("commit").hidden = true;
  }

  function reset() {
    dialog.close();
    form.reset();
    editing = data = null;
    filters.reset();
    byId("categoryForm").reset();
    byId("csv").value = "";
    for (const id of ["changes","rows","categoryList","names","variants"]) byId(id).replaceChildren();
    select.replaceChildren();
    clearReport();
  }

  function init(summary, role) {
    reset();
    editable = role === "owner" || role === "catalog";
    byId("tools").hidden = byId("newProduct").hidden = !editable;
    render(summary);
  }

  async function refresh(page = 1) {
    const params = new URLSearchParams(new FormData(filters));
    params.set("page", page);
    const result = await request(endpoint("catalog?") + params);
    if (!result.items.length && page > 1) return refresh(1);
    render(result);
  }

  async function mutate(body, notice) {
    await execute(body);
    dialog.close();
    clearReport();
    byId("changes").replaceChildren();
    try {
      const summary = await request(endpoint("catalog"));
      updated(summary);
      await refresh(data.page);
    } catch {
      throw new Error("Saved. Reload the dashboard for the latest catalog.");
    }
    return notice;
  }

  function render(result) {
    data = result;
    const selected = select.value;
    const all = node("option", "All categories");
    all.value = "";
    select.replaceChildren(all, ...data.categories.map(name => node("option", name)));
    if (data.categories.includes(selected)) select.value = selected;
    byId("names").replaceChildren(...data.categories.map(name => node("option", name)));
    byId("rows").replaceChildren(...data.items.map(productRow));
    byId("range").textContent = data.total + (data.total === 1 ? " product" : " products") + " · Page " + data.page + " of " + Math.max(1, Math.ceil(data.total/data.limit));
    byId("prev").disabled = data.page === 1;
    byId("next").disabled = data.page * data.limit >= data.total;
    byId("categoryList").replaceChildren(...data.categories.map(name => {
      const line = node("div", null, "line");
      const rename = button("Rename", run(async () => {
        const next = window.prompt("New name for " + name, name);
        if (next && next !== name) {
          if (select.value === name) select.value = "";
          return mutate({ action: "category", previous: name, name: next }, "Category renamed.");
        }
      }), name);
      const remove = button("Remove", run(async () => {
        if (window.confirm("Remove empty category " + name + "?")) {
          return mutate({ action: "deleteCategory", name }, "Category removed.");
        }
      }), name);
      line.append(node("span", name), rename, remove);
      return line;
    }));
  }

  function productRow(p) {
    const row = node("tr");
    const name = node("td", p.name);
    const stock = node("td", p.stock);
    const actions = node("td");
    for (const v of p.variants) {
      name.append(node("small", v.sku + " · " + v.label + " · " + format(v.price)));
      stock.append(node("small", v.sku + " × " + v.stock + (v.stock <= 5 ? " · Low" : ""), v.stock <= 5 ? "low" : ""));
      if (editable) actions.append(button("Adjust " + v.sku, run(async () => {
        const raw = window.prompt("Stock change for " + v.sku + " (e.g. 5 or -2)");
        if (raw === null) return;
        if (!Number.isInteger(Number(raw)) || !Number(raw)) throw new Error("Enter a nonzero whole number.");
        const reason = window.prompt("Reason for adjustment");
        if (reason) return mutate({ action: "adjust", id: p.id, sku: v.sku, delta: Number(raw), reason }, "Stock updated.");
      }), p.name));
    }
    if (editable) actions.append(button("Edit", () => edit(p), p.name), button("Delete", run(async () => {
      if (window.confirm("Delete " + p.name + " and all its variants?")) {
        return mutate({ action: "delete", id: p.id }, "Product deleted.");
      }
    }), p.name));
    else actions.textContent = "View only";
    row.append(name, node("td", p.category), node("td", (p.variants.length > 1 ? "From " : "") + format(p.price)), stock, actions);
    return row;
  }

  function addVariant(v = {}) {
    const line = node("div", null, "variant");
    for (const [key, label] of Object.entries({ label: "Variant", sku: "SKU", price: "Price", stock: "Stock" })) {
      const input = node("input");
      input.name = key;
      input.required = true;
      input.value = v[key] ?? "";
      if (["price","stock"].includes(key)) {
        input.type = "number";
        input.min = "0";
        input.max = key === "stock" ? "999999" : "99999999.99";
        input.step = key === "stock" ? "1" : "0.01";
      } else input.maxLength = key === "sku" ? 48 : 80;
      const wrapper = node("label", label);
      wrapper.append(input);
      line.append(wrapper);
    }
    line.append(button("Remove", () => {
      if (variants.childElementCount > 1) line.remove();
      else byId("productError").textContent = "A product needs at least one variant.";
    }, "variant"));
    variants.append(line);
  }

  function edit(p) {
    editing = p?.id;
    form.reset();
    byId("productTitle").textContent = p ? "Edit product" : "Add product";
    byId("productError").textContent = "";
    for (const key of ["name","description","category","image","alt"]) field(key).value = p?.[key] ?? "";
    variants.replaceChildren();
    for (const v of p?.variants ?? [{ label: "Default", stock: 0 }]) addVariant(v);
    dialog.showModal();
    field("name").focus();
  }

  byId("newVariant").onclick = () => addVariant();
  byId("newProduct").onclick = () => edit();
  byId("cancelProduct").onclick = () => dialog.close();
  form.onsubmit = run(async () => {
    const save = form.querySelector(".primary");
    save.disabled = true;
    try {
      const product = { id: editing };
      for (const key of ["name","description","category","image","alt"]) product[key] = field(key).value;
      product.variants = Array.from(variants.children, line =>
        Object.fromEntries(Array.from(line.querySelectorAll("input"), input => [input.name,input.value])));
      const file = field("upload").files[0];
      if (file) product.image = await readImage(file);
      return await mutate({ action: "save", product }, "Product saved.");
    } catch (error) {
      byId("productError").textContent = error.message;
      throw error;
    } finally { save.disabled = false; }
  });

  filters.onsubmit = run(() => refresh());
  byId("resetFilters").onclick = run(() => { filters.reset(); return refresh(); });
  byId("prev").onclick = run(() => refresh(data.page - 1));
  byId("next").onclick = run(() => refresh(data.page + 1));
  byId("categoryForm").onsubmit = run(async event => {
    const result = await mutate({ action: "category", name: event.target.elements.category.value }, "Category added.");
    event.target.reset();
    return result;
  });
  byId("log").onclick = run(async () => {
    const events = await execute({ action: "log" });
    byId("changes").replaceChildren(...events.map(e => {
      const c = e.changes;
      const detail = c.sku ? [c.sku, c.delta, c.reason].join(" · ") : c.name || c.ids?.join(", ");
      return node("li", [new Date(e.changed_at).toLocaleString(), e.action, detail].join(" · "));
    }));
    if (!events.length) return "No changes yet.";
  });
  byId("export").onclick = run(async () => {
    const result = await execute({ action: "export" });
    const link = node("a");
    link.download = "catalog.csv";
    link.href = URL.createObjectURL(new Blob([result.csv], { type: "text/csv;charset=utf-8" }));
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 10000);
    return "Catalog exported.";
  });
  byId("csv").onchange = clearReport;
  byId("validate").onclick = run(async () => {
    clearReport();
    const file = byId("csv").files[0];
    if (!file || file.size > 2000000) throw new Error("Select a CSV file under 2 MB.");
    csv = await file.text();
    previewRevision = data.revision;
    const { preview } = await execute({ action: "preview", csv });
    byId("report").replaceChildren(...preview.map(r => node("p", "Row " + r.row + " · " +
      (r.error || [r.change, r.name, r.stock + " in stock"].join(" · ")), r.error ? "low" : "")));
    byId("commit").hidden = preview.some(r => r.error);
    return byId("commit").hidden ? "Fix the highlighted rows and preview again." : "Ready to import " + preview.length + " products.";
  });
  byId("commit").onclick = run(() => mutate({ action: "import", csv, revision: previewRevision }, "Catalog imported."));
  return { init, reset };
}
