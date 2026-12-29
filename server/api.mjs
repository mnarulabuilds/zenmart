import { commerce, paymentEvent } from "./orders.mjs";
import { customerAuth } from "./checkout.mjs";
import { signedEvent } from "./providers.mjs";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { team } from "./team.mjs";
import { Buffer } from "node:buffer";
import { activate, digest, login, validShop } from "./identity.mjs";
import { createStore, defaultStore } from "../src/store/config.ts";

import { RequestError } from "./errors.mjs";
import { catalogAction, catalogPage } from "./catalog.mjs";
import { imagePath } from "./media.mjs";

async function readJson(req, maximum = 16384, raw = false) {
  if (req.headers["content-type"]?.split(";")[0] !== "application/json") throw new RequestError(415);
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > maximum) throw new RequestError(413);
    chunks.push(chunk);
  }
  if (raw) return Buffer.concat(chunks);
  try {
    const value = JSON.parse(Buffer.concat(chunks).toString());
    if (value && typeof value === "object" && !Array.isArray(value)) return value;
  } catch { /* invalid JSON */ }
  throw new RequestError(400);
}

function settingsUpdate(current, changes) {
  const allowed = ["name", "accent", "radius", "banner", "sections", "columns", "logo", "font"];
  const settings = { ...current, ...changes };
  const text = (value, max) => typeof value === "string" && value.trim() && value.length <= max;
  if (Object.keys(changes).some(k => !allowed.includes(k)) ||
      !["system","serif","mono"].includes(settings.font ?? "system") ||
      !text(settings.name, 80) || !text(settings.accent, 7) ||
      !text(settings.banner?.title, 100) || !text(settings.banner?.subtitle, 250) ||
      Object.keys(settings.banner).length !== 2 || !Array.isArray(settings.sections) ||
      new Set(settings.sections).size !== settings.sections.length || !Array.isArray(settings.columns)) {
    throw new RequestError(400);
  }
  try { createStore(settings); } catch { throw new RequestError(400); }
  return settings;
}

const assets = new Map([
  ["/admin", ["index.html", "text/html"]],
  ["/admin/", ["index.html", "text/html"]],
  ["/admin/orders.js", ["orders.js", "text/javascript"]],
  ["/admin/catalog.js", ["catalog.js", "text/javascript"]],
  ["/admin/app.js", ["app.js", "text/javascript"]],
  ["/admin/admin.css", ["admin.css", "text/css"]],
]);

export function api(db, origin = "http://localhost:8081") {
  const attempts = new Map();
  const checkoutRequests = new Map();
  let pending = 0;
  return createServer({ requestTimeout: 15000 }, async (req, res) => {
    res.setHeader("Content-Type", "application/json");
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");
    const send = (status, value) => {
      res.writeHead(status);
      res.end(JSON.stringify(value));
    };
    try {
      const adminOrigin = process.env.ADMIN_ORIGIN ?? "http://127.0.0.1:" + req.socket.localPort;
      const allowed = [origin, adminOrigin];
      if (!process.env.ADMIN_ORIGIN && process.env.NODE_ENV !== "production") {
        allowed.push("http://localhost:" + req.socket.localPort);
      }
      if (req.headers.origin && !allowed.includes(req.headers.origin)) throw new RequestError(403);
      res.setHeader("Access-Control-Allow-Origin", origin);
      res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
      res.setHeader("Access-Control-Allow-Methods", "GET, POST, PATCH, DELETE");
      if (req.method === "OPTIONS") return send(204);
      const path = req.url.split("?")[0];
      const method = req.method;
      if (method === "GET" && assets.has(path)) {
        const [file, mime] = assets.get(path);
        res.setHeader("Content-Type", mime + "; charset=utf-8");
        res.setHeader("Content-Security-Policy", "default-src 'self'; img-src 'self' https: data:; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'");
        res.setHeader("Referrer-Policy", "no-referrer");
        return res.end(await readFile(new URL("../admin/" + file, import.meta.url)));
      }
      const route = /^\/v1\/shops\/([a-z0-9-]+)(?:\/(products|settings|members|draft|history|catalog|media|shopper|commerce|orders|stripe)(?:\/([A-Za-z0-9_-]+))?)?$/.exec(path);
      const [, shop, resource, productId] = route ?? [];
      if (resource==="stripe" && method==="POST" && !productId) {
        const event=signedEvent(shop,await readJson(req,512000,true),req.headers["stripe-signature"]);
        await paymentEvent(db,shop,event);
        return send(200,{received:true});
      }
      if (resource==="commerce" && method==="POST" && !productId) {
        const body = await readJson(req,65536);
        if (body.action==="place") {
          const ip=req.socket.remoteAddress;
          const time=Date.now();
          for (const [id,entry] of checkoutRequests) if(entry.until<=time) checkoutRequests.delete(id);
          const entry=checkoutRequests.get(ip) ?? {count:0,until:time+60000};
          if (++entry.count>15 || checkoutRequests.size>=10000) throw new RequestError(429,"Too many orders. Try again in a minute.");
          checkoutRequests.set(ip,entry);
        }
        return send(200,await commerce(db,shop,body,null,origin));
      }
      if ((["/v1/session", "/v1/activate"].includes(path) || resource==="shopper" && !productId) && method === "POST") {
        const ip = req.socket.remoteAddress;
        const now = Date.now();
        for (const [key, entry] of attempts) if (entry.until <= now) attempts.delete(key);
        const entry = attempts.get(ip) ?? { count: 0, until: now + 60000 };
        if (++entry.count > 12 || pending >= 4 || attempts.size >= 10000) throw new RequestError(429);
        attempts.set(ip, entry);
        const body = await readJson(req);
        const { email, password, code } = body;
        if (typeof password !== "string" || password.length > 256) throw new RequestError(400);
        if (pending >= 4) throw new RequestError(429);
        pending++;
        try {
          if (resource==="shopper") return send(200,await customerAuth(db,shop,body));
          if (path === "/v1/activate") {
            await activate(db,email,password,code);
            return send(204);
          }
          const token = await login(db, email, password);
          if (!token) throw new RequestError(401);
          return send(200, { token, expiresIn: 28800 });
        } finally { pending--; }
      }

      const one = async (sql, params) => (await db.query(sql, params)).rows[0];
      if (resource === "media" && method === "GET" && productId) {
        const asset = await one("SELECT bytes FROM shop_media WHERE shop_id=$1 AND id=$2", [shop,productId]);
        if (!asset) throw new RequestError(404);
        res.setHeader("Content-Type","image/webp");
        res.setHeader("Cache-Control","public,max-age=31536000,immutable");
        return res.end(asset.bytes);
      }
      if (resource === "catalog" && !productId && method === "GET") {
        return send(200, await catalogPage(db, shop, new URL(req.url,"http://localhost").searchParams));
      }
      if (shop && method === "GET" && (!resource || resource === "products")) {
        const record = await one("SELECT settings FROM shops WHERE id=$1", [shop]);
        if (!record) throw new RequestError(404);
        if (!resource) return send(200, record.settings);
        if (productId) {
          const row = await one("SELECT product FROM products WHERE shop_id=$1 AND id=$2", [shop, productId]);
          if (!row) throw new RequestError(404);
          return send(200, row.product);
        }
        const { rows } = await db.query("SELECT product FROM products WHERE shop_id=$1 ORDER BY id", [shop]);
        return send(200, rows.map(row => row.product));
      }

      const token = /^Bearer ([\w-]{43})$/.exec(req.headers.authorization ?? "")?.[1];
      if (!token) throw new RequestError(401);
      const hash = digest(token);
      const session = await one("SELECT account_id FROM sessions WHERE digest=$1 AND expires_at>now()", [hash]);
      if (!session) throw new RequestError(401);
      const user = session.account_id;
      if (resource==="orders" && !productId && method==="POST") {
        return send(200,await commerce(db,shop,await readJson(req,65536),user,origin));
      }
      if (resource === "catalog" && !productId && method === "POST") {
        return send(200, await catalogAction(db, shop, user, await readJson(req, 5 * 1024 * 1024)));
      }
      if (path === "/v1/session" && method === "DELETE") {
        await db.query("DELETE FROM sessions WHERE digest=$1", [hash]);
        return send(204);
      }
      if (path === "/v1/shops" && method === "POST") {
        const { id,name }=await readJson(req);
        if(typeof id!=="string" || !validShop(id) || typeof name!=="string" || !name.trim() || name.length>80)
          throw new RequestError(400,"Choose a store name and a lowercase store ID with letters, digits or hyphens.");
        await db.transaction(async tx=>{
          const ownership=await tx.query("SELECT 1 FROM memberships WHERE account_id=$1 AND role='owner' LIMIT 1 FOR UPDATE",[user]);
          if(!ownership.rows.length) throw new RequestError(403);
          const settings={...defaultStore,id,name:name.trim(),banner:{title:name.trim(),subtitle:"Explore our collection."}};
          const added=await tx.query("INSERT INTO shops(id,settings) VALUES ($1,$2) ON CONFLICT DO NOTHING RETURNING id",[id,JSON.stringify(settings)]);
          if (!added.rows.length) throw new RequestError(409,"Store ID already in use.");
          await tx.query("INSERT INTO memberships VALUES ($1,$2,'owner')",[id,user]);
        });
        return send(201,{id});
      }
      if (path === "/v1/me" && method === "GET") {
        const { rows } = await db.query("SELECT shop_id,role FROM memberships WHERE account_id=$1", [user]);
        return send(200, { memberships: rows, storefront: origin });
      }
      if (!["settings", "members", "draft", "history"].includes(resource) || productId ||
          !["GET", "PATCH"].includes(method)) throw new RequestError(404);
      const patch = method === "PATCH" ? await readJson(req, resource === "members" ? 16384 : 5 * 1024 * 1024) : null;
      const result = await db.transaction(async tx => {
        const { rows: [row] } = await tx.query(
          `SELECT settings,revision,role FROM shops JOIN memberships ON shop_id=id
           WHERE shop_id=$1 AND account_id=$2 FOR UPDATE`, [shop, user]);
        if (!row) throw new RequestError(403);
        if (!patch && resource === "settings") return row;
        if (row.role !== "owner") throw new RequestError(403);
        if (resource === "members") return team(tx, shop, user, patch);
        if (resource === "history" && !patch) {
          return (await tx.query(
            "SELECT revision,previous_settings AS settings,changed_at FROM settings_history WHERE shop_id=$1 ORDER BY revision DESC LIMIT 20",
            [shop])).rows;
        }
        if (resource === "draft" && !patch) {
          const draft = await tx.query("SELECT revision,settings FROM shop_drafts WHERE shop_id=$1 AND account_id=$2", [shop, user]);
          return draft.rows[0] ?? null;
        }
        if (!patch || resource === "history") throw new RequestError(405);
        const { revision, ...changes } = patch;
        if (revision !== row.revision) throw new RequestError(409);
        const settings = settingsUpdate(row.settings, changes);
        if (settings.logo !== undefined && settings.logo !== "") {
          settings.logo = await imagePath(tx, shop, settings.logo, true);
        }
        if (resource === "draft") {
          await tx.query(`INSERT INTO shop_drafts VALUES ($1,$2,$3,$4)
            ON CONFLICT (shop_id,account_id) DO UPDATE SET revision=excluded.revision,settings=excluded.settings`,
          [shop, user, revision, JSON.stringify(settings)]);
          return { settings, revision };
        }
        await tx.query("DELETE FROM shop_drafts WHERE shop_id=$1 AND account_id=$2", [shop, user]);
        await tx.query("INSERT INTO settings_history(shop_id,revision,actor,previous_settings) VALUES ($1,$2,$3,$4)",
          [shop, revision, user, JSON.stringify(row.settings)]);
        await tx.query("UPDATE shops SET settings=$1, revision=revision+1 WHERE id=$2", [JSON.stringify(settings), shop]);
        return { settings, revision: revision + 1 };
      });
      return send(200, result);
    } catch (error) {
      if (!(error instanceof RequestError)) console.error("API error", error.code ?? error.name);
      const status = error instanceof RequestError ? error.status : 500;
      send(status, { status, message: error instanceof RequestError ? error.message : undefined });
    }
  });
}
