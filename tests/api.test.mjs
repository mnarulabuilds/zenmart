import { test } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { api } from "../server/api.mjs";
import { connect } from "../server/db.mjs";
import { provision, secret } from "../server/identity.mjs";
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
  await t.test("logout and expiration", async () => {
    await request("session", 204, "DELETE", token);
    await request("me", 401, "GET", token);
    const expired = await signIn(owner);
    await db.query("UPDATE sessions SET expires_at=now()");
    await request("me", 401, "GET", expired);
  });
});
