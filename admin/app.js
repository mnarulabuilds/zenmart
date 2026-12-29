import { merchantOrders } from "./orders.js";
import { catalogUI, readImage } from "./catalog.js";
let summary, logo, storefront;
let inviteCode = new URLSearchParams(window.location.hash.slice(1)).get("invite");
if (inviteCode) {
  window.history.replaceState(null, "", window.location.pathname);
  document.getElementById("login").hidden = true;
  document.getElementById("activate").hidden = false;
}
const byId = id => document.getElementById(id);
const form = byId("settings");
const field = name => form.elements.namedItem(name);
const pages = document.querySelectorAll("nav button");
let token, shop, live, draft, history, products, money;
let dirty = false;
let busy = false;

function node(tag, text, css) {
  const el = document.createElement(tag);
  if (text != null) el.textContent = text;
  if (css) el.className = css;
  return el;
}

function message(text = "", error = false) {
  byId("message").textContent = text;
  byId("message").classList.toggle("error", error);
}

async function request(path, method = "GET", body) {
  let response;
  try {
    response = await fetch("/v1/" + path, {
      method, signal: AbortSignal.timeout(15000),
      headers: { "Content-Type": "application/json", ...(token && { Authorization: "Bearer " + token }) },
      body: JSON.stringify(body),
    });
  } catch {
    throw new Error("Unable to reach Zenmart. Check that the API is running and try again.");
  }
  if (!response.ok) {
    if (response.status === 401 && token) reset();
    const reason = {
      400: "Check the store details and color contrast.",
      401: path === "session" && method === "POST" ?
        "The email or password was not accepted. Check the saved login or ask the server operator to reset it." :
        "Your session has expired. Please sign in again.",
      403: "You do not have permission for this action.",
      404: "Store or existing account not found.",
      409: path.endsWith("/members") ? "This account already belongs to the team." :
        "This store changed elsewhere. Reload from server before publishing.",
      429: "Too many attempts. Please wait a minute.",
    };
    const detail = await response.json().catch(() => ({}));
    throw new Error(detail.message || reason[response.status] || "Unable to complete this request.");
  }
  if (response.status !== 204) return response.json();
}

function run(action) {
  return async event => {
    event?.preventDefault();
    if (busy) return;
    busy = true;
    document.querySelector("main").inert = true;
    byId("shop").disabled = byId("logout").disabled = true;
    message("Working…");
    try {
      const notice = await action(event);
      message(notice);
    } catch (error) {
      message(error.message, true);
    } finally {
      busy = false;
      document.querySelector("main").inert = false;
      byId("shop").disabled = byId("logout").disabled = false;
    }
  };
}

function clearInvite() {
  byId("privateLink").value = "";
  byId("inviteResult").hidden = true;
  byId("invite").reset();
}
function reset() {
  clearInvite();
  byId("shopDialog").close();
  sales.reset();
  catalog.reset();
  summary = logo = undefined;
  token = shop = live = draft = history = products = money = undefined;
  dirty = false;
  byId("login").hidden = false;
  byId("dashboard").hidden = byId("shop").hidden = byId("logout").hidden = true;
  for (const id of ["members", "canvas", "versions", "inventory", "shop"]) byId(id).replaceChildren();
  form.reset();
  byId("add").reset();
}

const endpoint = resource => "shops/" + shop + "/" + resource;
const catalog = catalogUI({ byId, node, request, endpoint, run,
  format: value => money.format(value),
  updated: result => {
    summary = result;
    products = result.items;
    overview();
    preview();
  },
});
const sales = merchantOrders({ byId,node,run,request,endpoint,format:minor=>money.format(minor/100) });
const canLeave = () => !dirty || window.confirm("Discard unsaved edits?");
window.onbeforeunload = event => { if (dirty) event.preventDefault(); };

function page(name) {
  sales.open(name);
  for (const button of pages) {
    const active = button.dataset.page === name;
    byId(button.dataset.page).hidden = !active;
    if (active) button.setAttribute("aria-current", "page");
    else button.removeAttribute("aria-current");
  }
}
for (const button of pages) button.onclick = () => { message(); page(button.dataset.page); };
byId("customize").onclick = () => page("editor");

byId("reveal").onchange = event => {
  byId("login").elements.password.type = event.target.checked ? "text" : "password";
};
byId("login").onsubmit = run(async event => {
  const login = event.target;
  const credentials = Object.fromEntries(new FormData(login));
  login.elements.password.value = "";
  login.elements.password.type = "password";
  byId("reveal").checked = false;
  token = (await request("session", "POST", credentials)).token;
  try {
    const account = await request("me");
    const { memberships } = account;
    storefront = account.storefront;
    byId("newShop").hidden = !memberships.some(m=>m.role==="owner");
    if (!memberships.length) throw new Error("This account has no store access.");
    byId("shop").replaceChildren(...memberships.map(m => node("option", m.shop_id)));
    await load(memberships[0].shop_id);
    byId("login").hidden = true;
    byId("dashboard").hidden = byId("shop").hidden = byId("logout").hidden = false;
  } catch (error) {
    await request("session", "DELETE").catch(() => {});
    reset();
    throw error;
  }
});

byId("logout").onclick = run(async () => {
  if (!canLeave()) return;
  try { await request("session", "DELETE"); }
  finally { reset(); }
  return "Signed out.";
});
byId("shop").onchange = run(async () => {
  const selected = byId("shop").value;
  try { if (canLeave()) await load(selected); }
  finally { byId("shop").value = shop; }
});
byId("refresh").onclick = run(async () => {
  if (canLeave()) await load(shop, "editor");
});

async function load(id, section = "overview") {
  const root = "shops/" + id + "/";
  const settings = await request(root + "settings");
  const owner = settings.role === "owner";
  const [items, saved, versions, members] = await Promise.all([
    request(root + "catalog"),
    owner && request(root + "draft"),
    owner && request(root + "history"),
    owner && request(root + "members"),
  ]);
  shop = id;
  const url = new URL("/",storefront);
  url.searchParams.set("shop",shop);
  byId("storeLink").href=url.toString();
  live = settings;
  summary = items;
  products = items.items;
  draft = saved;
  history = versions || [];
  money = new Intl.NumberFormat(live.settings.locale, {
    style: "currency", currency: live.settings.currency, minimumFractionDigits: 0,
  });
  byId("role").textContent = settings.role;
  byId("fields").disabled = !owner;
  byId("actions").hidden = document.querySelector('[data-page="team"]').hidden = !owner;
  byId("customize").textContent = owner ? "Edit storefront" : "View storefront";
  byId("add").reset();
  clearInvite();
  sales.init(settings.role);
  catalog.init(summary, settings.role);
  renderMembers(members || []);
  overview();
  versionList();
  populate(draft?.revision === live.revision ? draft.settings : live.settings);
  page(section);
}

function overview() {
  byId("title").textContent = live.settings.name;
  byId("version").textContent = "v" + live.revision;
  byId("count").textContent = summary.total;
  byId("categories").textContent = summary.categories.length;
  byId("units").textContent = summary.units;
  byId("inventory").replaceChildren(...products.map(p => {
    const row = node("tr");
    for (const value of [p.name, p.category, money.format(p.price), p.stock]) row.append(node("td", value));
    return row;
  }));
}

function versionList() {
  const list = byId("versions");
  list.replaceChildren(node("option", "Published v" + live.revision));
  if (draft) list.append(node("option", "Private draft from v" + draft.revision));
  for (const v of history) list.append(node("option", "Version " + v.revision));
  byId("draftInfo").textContent = !draft ? "Published v" + live.revision :
    draft.revision === live.revision ? "Private draft saved for v" + live.revision :
      "An older private draft is available in Load a version. Review it before publishing.";
}
byId("restore").onclick = () => {
  if (!canLeave()) return;
  const selected = [live, ...(draft ? [draft] : []), ...history][byId("versions").selectedIndex];
  populate(selected.settings);
  dirty = selected !== live;
  message("Loaded into the editor. Your public store is unchanged.");
};

const devices = ["phone", "tablet", "desktop"];
function populate(s) {
  logo = s.logo || "";
  field("font").value = s.font || "system";
  field("logoFile").value = "";
  field("clearLogo").checked = false;
  for (const key of ["name", "accent", "radius"]) field(key).value = s[key];
  field("headline").value = s.banner.title;
  field("subtitle").value = s.banner.subtitle;
  for (const key of ["banner", "categories"]) field(key).checked = s.sections.includes(key);
  field("order").value = s.sections[0] === "categories" ? "categories" : "banner";
  devices.forEach((key, i) => { field(key).value = s.columns[i]; });
  dirty = false;
  preview();
}

function read() {
  const sections = field("order").value === "banner" ? ["banner", "categories"] : ["categories", "banner"];
  return {
    logo: field("clearLogo").checked ? "" : logo, font: field("font").value,
    name: field("name").value.trim(), accent: field("accent").value,
    radius: Number(field("radius").value),
    banner: { title: field("headline").value.trim(), subtitle: field("subtitle").value.trim() },
    sections: [...sections.filter(key => field(key).checked), "catalog"],
    columns: devices.map(key => Number(field(key).value)),
  };
}

field("logoFile").onchange = run(async () => {
  const file = field("logoFile").files[0];
  if (!file) return;
  logo = await readImage(file);
  field("clearLogo").checked = false;
  dirty = true;
  preview();
});
form.oninput = () => { dirty = true; preview(); };
byId("device").onchange = preview;
form.onsubmit = run(async event => {
  const resource = event.submitter?.value || "draft";
  if (resource === "settings" && !window.confirm("Publish these changes to " + shop + "?")) return;
  const result = await request(endpoint(resource), "PATCH", { ...read(), revision: live.revision });
  populate(result.settings);
  if (resource === "draft") {
    draft = result;
    versionList();
    return "Private draft saved.";
  }
  history = [live, ...history].slice(0, 20);
  live = result;
  draft = null;
  overview();
  versionList();
  return "Published v" + live.revision + ". Reload the storefront to see the changes.";
});

function orderControls() {
  const order = field("order");
  const first = order.value;
  const labels = { banner: "Banner", categories: "Categories" };
  byId("orderList").replaceChildren(...[first, first === "banner" ? "categories" : "banner"].map(key => {
    const row = node("div", "↕  " + labels[key]);
    row.draggable = true;
    row.ondragstart = event => event.dataTransfer.setData("text/plain", key);
    row.ondragover = event => event.preventDefault();
    row.ondrop = event => {
      event.preventDefault();
      const source = event.dataTransfer.getData("text/plain");
      if (source !== key && Object.hasOwn(labels, source)) {
        order.value = first === "banner" ? "categories" : "banner";
        dirty = true;
        preview();
      }
    };
    return row;
  }));
}
function preview() {
  orderControls();
  const s = read();
  const rgb = s.accent.slice(1).match(/../g).map(hex => parseInt(hex, 16) / 255);
  const [r, g, b] = rgb.map(x => x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4);
  const contrast = 1.05 / (0.2126 * r + 0.7152 * g + 0.0722 * b + 0.05);
  const warning = contrast < 4.5 ? "Choose a darker color for at least 4.5:1 contrast." : "";
  field("accent").setCustomValidity(warning);
  byId("contrast").textContent = s.accent + " · " + contrast.toFixed(2) + ":1 on white. " + warning;
  const canvas = byId("canvas");
  const device = byId("device").selectedIndex;
  const width = [390, 768, 1200][device];
  canvas.style.width = width + "px";
  canvas.style.setProperty("--brand", warning ? "#174740" : s.accent);
  canvas.style.setProperty("--radius", Math.min(32, Math.max(0, s.radius)) + "px");
  canvas.style.fontFamily = { system: "system-ui", mono: "monospace", serif: "serif" }[s.font];
  canvas.replaceChildren(node("h2", s.name));
  if (s.logo) {
    const image = node("img", null, "logo");
    image.src = s.logo;
    image.alt = "";
    canvas.prepend(image);
  }
  for (const section of s.sections) {
    if (section === "banner") {
      const banner = node("div", null, "hero");
      banner.append(node("strong", s.banner.title), node("span", s.banner.subtitle));
      canvas.append(banner);
    } else if (section === "categories") {
      const chips = node("div");
      for (const c of new Set(["All", ...summary.categories])) chips.append(node("span", c, "chip"));
      canvas.append(chips);
    } else {
      const grid = node("div", null, "grid");
      const columns = Math.max(1, Math.min(s.columns[device], Math.floor((width - 20) / 160)));
      grid.style.gridTemplateColumns = "repeat(" + columns + ",1fr)";
      canvas.append(node("h3", "All products (" + summary.total + ")"), grid);
      for (const p of products.slice(0, 12)) {
        const card = node("div", null, "tile");
        const img = node("img");
        img.alt = p.alt || p.name;
        img.loading = "lazy";
        img.src = p.image;
        card.append(img, node("div", p.category), node("strong", p.name), node("div", "★ " + p.rating), node("b", money.format(p.price)));
        grid.append(card);
      }
    }
  }
}

function renderMembers(rows) {
  byId("members").replaceChildren(...rows.map(m => {
    const line = node("div", null, "line");
    line.append(node("strong", m.email), node("span", m.role + (m.self ? " (you)" : "")));
    if (!m.self) {
      for (const role of ["staff","catalog","support","fulfillment","owner","remove"].filter(r => r !== m.role)) {
        const button = node("button", role === "remove" ? "Remove" : "Make " + role);
        button.setAttribute("aria-label", button.textContent + " · " + m.email);
        button.onclick = run(async () => {
          if (!window.confirm(button.textContent + " · " + m.email + " in " + shop + "?")) return;
          renderMembers(await request(endpoint("members"), "PATCH", { email: m.email, role }));
          return "Team updated.";
        });
        line.append(button);
      }
    }
    return line;
  }));
}
byId("add").onsubmit = run(async event => {
  const email = event.target.elements.email.value;
  renderMembers(await request(endpoint("members"), "PATCH", { email, role: "staff", add: true }));
  event.target.reset();
  return "Staff access granted.";
});

byId("activate").onsubmit = run(async event => {
  const values = Object.fromEntries(new FormData(event.target));
  await request("activate", "POST", { ...values, code: inviteCode });
  inviteCode = null;
  event.target.reset();
  event.target.hidden = true;
  byId("login").hidden = false;
  byId("login").elements.email.value = values.email;
  return "Account activated. Sign in with your new password.";
});
byId("invite").onsubmit = run(async event => {
  const email = event.target.elements.email.value;
  byId("privateLink").value = "";
  byId("inviteResult").hidden = true;
  const role = event.submitter?.value ?? "invite";
  const result = await request(endpoint("members"), "PATCH", { role, email });
  if (result.code) {
    byId("privateLink").value = window.location.origin + "/admin#invite=" + result.code;
    byId("inviteResult").hidden = false;
    return "Private link ready for " + email + ".";
  }
  return "Invitation canceled.";
});

byId("newShop").onclick=()=>{
  if(!canLeave()) return;
  byId("shopError").textContent="";
  byId("shopForm").reset();
  byId("shopDialog").showModal();
};
byId("closeShop").onclick=()=>byId("shopDialog").close();
byId("shopForm").onsubmit=run(async event=>{
  const fields=event.target.elements;
  try {
    const {id}=await request("shops","POST",{id:fields.slug.value.trim(),name:fields.name.value.trim()});
    byId("shopDialog").close();
    byId("shop").append(node("option",id));
    await load(id);
    byId("shop").value=id;
    return "Shop created. Add your first product under Products.";
  } catch(error) {
    byId("shopError").textContent=error.message;
    throw error;
  }
});
