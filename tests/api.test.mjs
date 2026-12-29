import sharp from "sharp";
import { test } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { api } from "../server/api.mjs";
import { connect } from "../server/db.mjs";
import { login, provision, resetOwner, secret } from "../server/identity.mjs";
import { defaultStore } from "../src/store/config.ts";
import { products } from "../src/data/products.ts";

test("PostgreSQL storefront and management API", async t => {
  const directory = await mkdtemp(join(tmpdir(), "zenmart-test-"));
  let db = await connect({ directory });
  let server;
  t.after(async () => {
    if (server) await new Promise(resolve => server.close(resolve));
    await db.close();
    await rm(directory, { recursive: true, force: true });
  });
  const password = secret();
  const owner = "owner@example.test";
  const staff = "staff@example.test";
  const settings = { ...defaultStore, id: "first" };
  await provision(db, { email: owner, password, settings, products });
  await provision(db, { email: staff, password, settings, role: "staff" });
  await provision(db, { email: "other@example.test", password, settings: { ...settings, id: "second" },
    products: [{ ...products[0], name: "Other shop" }] });
  await db.close();
  db = await connect({ directory });
  server = api(db);
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const request = async (path, status, method = "GET", token, body) => {
    const res = await fetch("http://127.0.0.1:" + server.address().port + "/v1/" + path, {
      method, headers: { "Content-Type": "application/json", ...(token && { Authorization: "Bearer " + token }) },
      body: JSON.stringify(body),
    });
    assert.equal(res.status, status, method + " " + path);
    if (status !== 204) return res.json();
  };
  await t.test("stores survive restart and overlapping product IDs stay isolated", async () => {
    assert.equal((await request("shops/first/products/1", 200)).name, products[0].name);
    assert.equal((await request("shops/second/products", 200)).length, 1);
    assert.equal((await request("shops/second/products/1", 200)).name, "Other shop");
    await request("shops/second/products/2", 404);
    await request("shops/missing", 404);
  });
  const signIn = async email => (await request("session", 200, "POST", null, { email, password })).token;
  const path = "shops/first/settings";
  const token = await signIn(owner);
  await t.test("membership and owner permissions", async () => {
    await request("session", 401, "POST", null, { email: owner, password: "wrong" });
    await request(path, 401);
    await request("shops/second/settings", 403, "GET", token);
    await request("shops/second/settings", 403, "PATCH", token, { revision: 1, name: "Test" });
    assert.equal((await request("me", 200, "GET", token)).memberships.length, 1);
    const limited = await signIn(staff);
    await request(path, 200, "GET", limited);
    await request(path, 403, "PATCH", limited, { revision: 1, name: "Test" });
  });
  await t.test("settings validation, stale writes and audit trail", async () => {
    for (const patch of [{ id: "second" }, { accent: "#ffffff" }, { sections: [] }]) {
      await request(path, 400, "PATCH", token, { revision: 1, ...patch });
    }
    await request(path, 200, "PATCH", token, { revision: 1, name: "Updated" });
    await request(path, 409, "PATCH", token, { revision: 1, name: "Stale" });
    assert.equal((await request("shops/first", 200)).name, "Updated");
    assert.equal((await request("shops/second", 200)).name, settings.name);
    assert.equal((await db.query("SELECT * FROM settings_history")).rows.length, 1);
  });
  await t.test("dashboard assets and private drafts", async () => {
    for (const asset of ["/admin", "/admin/app.js", "/admin/admin.css"]) {
      const res = await fetch("http://127.0.0.1:" + server.address().port + asset);
      assert.equal(res.status, 200);
      assert.match(res.headers.get("content-security-policy"), /frame-ancestors 'none'/);
    }
    const limited = await signIn(staff);
    for (const resource of ["members", "draft", "history"]) {
      await request("shops/first/" + resource, 401);
      await request("shops/first/" + resource, 403, "GET", limited);
      await request("shops/first/" + resource, 403, "PATCH", limited, {});
      await request("shops/second/" + resource, 403, "GET", token);
    }
    const draft = "shops/first/draft";
    await request(draft, 409, "PATCH", token, { revision: 1 });
    await request(draft, 200, "PATCH", token, { revision: 2, name: "Private" });
    assert.equal((await request(draft, 200, "GET", token)).settings.name, "Private");
    assert.equal((await request("shops/first", 200)).name, "Updated");
    const [previous] = await request("shops/first/history", 200, "GET", token);
    await request(path, 200, "PATCH", token, { revision: 2, name: previous.settings.name });
    assert.equal((await request("shops/first", 200)).name, settings.name);
    assert.equal(await request(draft, 200, "GET", token), null);
  });
  await t.test("team changes apply to active sessions only in the selected shop", async () => {
    const email = "other@example.test";
    const other = await signIn(email);
    const members = "shops/first/members";
    const change = (role, status = 200, add = false) =>
      request(members, status, "PATCH", token, { email, role, add });
    await request(members, 403, "PATCH", token, { email: owner, role: "remove" });
    await change("staff", 200, true);
    await request(path, 200, "GET", other);
    await request(members, 403, "GET", other);
    await change("owner");
    await request(members, 200, "GET", other);
    await change("staff");
    await request(members, 403, "GET", other);
    await change("remove");
    await request(path, 403, "GET", other);
    await request("shops/second/settings", 200, "GET", other);
  });
  await t.test("catalog isolation, image conversion, stock, CSV and categories", async () => {
    const send = (body, status = 200, shop = "first") => request("shops/" + shop + "/catalog", status, "POST", token, body);
    const query = q => request("shops/first/catalog?" + q, 200);
    const initial = await query("limit=1");
    assert.equal(initial.items.length, 1);
    assert.equal(initial.total, products.length);
    const image = await sharp({ create: { width: 12, height: 12, channels: 3, background: "blue" } }).png().toBuffer();
    const product = { name: "Training shoe", alt: "Blue trainers", category: "Running",
      image: "data:image/png;base64," + image.toString("base64"),
      variants: [{ sku: "BLUE8", label: "Size 8", price: 100.95, stock: 8 },
        { sku: "BLUE9", label: "Size 9", price: 99, stock: 2 }] };
    const body = { action: "save", revision: 1, product };
    await send(body, 403, "second");
    await request("shops/first/catalog", 403, "POST", await signIn(staff), body);
    await send({ ...body, product: { ...product, image: "data:image/png;base64,aaaa" } }, 400);
    const { ids: [id] } = await send(body);
    await send(body, 409);
    await send({ ...body, revision: 2 }, 409);
    const [item] = (await query("stock=low&q=blue8&category=Running")).items;
    assert.equal(item.stock, 10);
    assert.equal(item.price, 99);
    const url = "http://127.0.0.1:" + server.address().port + item.image;
    assert.equal((await fetch(url)).headers.get("content-type"), "image/webp");
    assert.equal((await fetch(url.replace("/first/", "/second/"))).status, 404);
    const adjust = { action: "adjust", revision: 2, id, sku: "BLUE9", delta: -3, reason: "Count" };
    await send(adjust, 400);
    await send({ ...adjust, delta: -2 });
    await send({ action: "deleteCategory", revision: 3, name: "Running" }, 409);
    await send({ action: "category", revision: 3, previous: "Running", name: "Track" });
    const { csv } = await send({ action: "export" });
    assert.match(csv, /Track/);
    const preview = { action: "preview", revision: 4, csv };
    assert.ok((await send(preview)).preview.every(r => !r.error));
    const invalid = csv.replace("BLUE8", "BAD SKU");
    assert.ok((await send({ ...preview, csv: invalid })).preview.some(r => r.error));
    await send({ action: "import", revision: 4, csv: invalid }, 400);
    await send({ action: "import", revision: 4, csv: csv.replace("Training shoe","Track shoe") });
    assert.equal((await query("q=Track%20shoe")).items[0].stock, 8);
    await send({ action: "delete", id, revision: 5 });
    await request("shops/first/products/" + id, 404);
    await send({ action: "deleteCategory", revision: 6, name: "Track" });
    assert.equal((await send({ action: "log" })).length, 6);
  });
  await t.test("single-use invitation and limited catalog editor access", async () => {
    const email = "editor@example.test";
    const members = "shops/first/members";
    const invite = () => request(members, 200, "PATCH", token, { role: "invite", email });
    const initial = await invite();
    await request(members, 200, "PATCH", token, { role: "revoke", email });
    await request("activate", 400, "POST", null, { ...initial, email, password });
    const expired = await invite();
    await db.query("UPDATE invitations SET expires_at=now() WHERE email=$1", [email]);
    await request("activate", 400, "POST", null, { ...expired, email, password });
    const activation = { ...await invite(), email, password };
    await request("activate", 204, "POST", null, activation);
    await request("activate", 400, "POST", null, activation);
    const editor = await signIn(email);
    await request("shops/first/catalog", 403, "POST", editor, { action: "export" });
    await request(members, 200, "PATCH", token, { email, role: "catalog" });
    await request("shops/first/catalog", 200, "POST", editor, { action: "export" });
    await request("shops/second/catalog", 403, "POST", editor, { action: "export" });
    await request(path, 403, "PATCH", editor, { revision: 3, name: "Forbidden" });
    await request(members, 403, "GET", editor);
  });
  await t.test("logout and expiration", async () => {
    await request("session", 204, "DELETE", token);
    await request("me", 401, "GET", token);
    const expired = await signIn(owner);
    await db.query("UPDATE sessions SET expires_at=now()");
    await request("me", 401, "GET", expired);
  });
  await t.test("local password recovery preserves shop access and revokes sessions", async () => {
    const before = (await db.query("SELECT * FROM memberships ORDER BY account_id,shop_id")).rows;
    const oldSession = await login(db, owner, password);
    const replacement = secret();
    await assert.rejects(resetOwner(db, staff, replacement), /No local owner/);
    await resetOwner(db, owner, replacement);
    await request("me", 401, "GET", oldSession);
    assert.equal(await login(db, owner, password), null);
    const newSession = await login(db, owner, replacement);
    assert.equal((await request(path, 200, "GET", newSession)).role, "owner");
    assert.deepEqual((await db.query("SELECT * FROM memberships ORDER BY account_id,shop_id")).rows, before);
  });
});
