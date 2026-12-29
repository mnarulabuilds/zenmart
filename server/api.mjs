import { createServer } from "node:http";
import { Buffer } from "node:buffer";
import { digest, login } from "./identity.mjs";
import { createStore } from "../src/store/config.ts";

class RequestError extends Error {
  constructor(status) {
    super();
    this.status = status;
  }
}

async function readJson(req) {
  if (req.headers["content-type"]?.split(";")[0] !== "application/json") throw new RequestError(415);
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 16384) throw new RequestError(413);
    chunks.push(chunk);
  }
  try {
    const value = JSON.parse(Buffer.concat(chunks).toString());
    if (value && typeof value === "object" && !Array.isArray(value)) return value;
  } catch { /* invalid JSON */ }
  throw new RequestError(400);
}

function settingsUpdate(current, changes) {
  const allowed = ["name", "accent", "radius", "banner", "sections", "columns"];
  const settings = { ...current, ...changes };
  const text = (value, max) => typeof value === "string" && value.trim() && value.length <= max;
  if (Object.keys(changes).some(k => !allowed.includes(k)) ||
      !text(settings.name, 80) || !text(settings.accent, 7) ||
      !text(settings.banner?.title, 100) || !text(settings.banner?.subtitle, 250) ||
      Object.keys(settings.banner).length !== 2 || !Array.isArray(settings.sections) ||
      new Set(settings.sections).size !== settings.sections.length || !Array.isArray(settings.columns)) {
    throw new RequestError(400);
  }
  try { createStore(settings); } catch { throw new RequestError(400); }
  return settings;
}

export function api(db, origin = "http://localhost:8081") {
  const attempts = new Map();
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
      if (req.headers.origin && req.headers.origin !== origin) throw new RequestError(403);
      res.setHeader("Access-Control-Allow-Origin", origin);
      res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
      res.setHeader("Access-Control-Allow-Methods", "GET, POST, PATCH, DELETE");
      if (req.method === "OPTIONS") return send(204);
      const path = req.url.split("?")[0];
      const method = req.method;
      if (path === "/v1/session" && method === "POST") {
        const ip = req.socket.remoteAddress;
        const now = Date.now();
        for (const [key, entry] of attempts) if (entry.until <= now) attempts.delete(key);
        const entry = attempts.get(ip) ?? { count: 0, until: now + 60000 };
        if (++entry.count > 12 || pending >= 4 || attempts.size >= 10000) throw new RequestError(429);
        attempts.set(ip, entry);
        const { email, password } = await readJson(req);
        if (typeof password !== "string" || password.length > 256) throw new RequestError(400);
        if (pending >= 4) throw new RequestError(429);
        pending++;
        try {
          const token = await login(db, email, password);
          if (!token) throw new RequestError(401);
          return send(200, { token, expiresIn: 28800 });
        } finally { pending--; }
      }

      const route = /^\/v1\/shops\/([a-z0-9-]+)(?:\/(products|settings)(?:\/([A-Za-z0-9_-]+))?)?$/.exec(path);
      const [, shop, resource, productId] = route ?? [];
      const one = async (sql, params) => (await db.query(sql, params)).rows[0];
      if (shop && method === "GET" && resource !== "settings") {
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
      if (path === "/v1/session" && method === "DELETE") {
        await db.query("DELETE FROM sessions WHERE digest=$1", [hash]);
        return send(204);
      }
      if (path === "/v1/me" && method === "GET") {
        const { rows } = await db.query("SELECT shop_id,role FROM memberships WHERE account_id=$1", [user]);
        return send(200, { memberships: rows });
      }
      if (resource !== "settings" || productId || !["GET", "PATCH"].includes(method)) throw new RequestError(404);
      const patch = method === "PATCH" ? await readJson(req) : null;
      const result = await db.transaction(async tx => {
        const { rows: [row] } = await tx.query(
          `SELECT settings,revision,role FROM shops JOIN memberships ON shop_id=id
           WHERE shop_id=$1 AND account_id=$2 FOR UPDATE`, [shop, user]);
        if (!row) throw new RequestError(403);
        if (!patch) return row;
        if (row.role !== "owner") throw new RequestError(403);
        const { revision, ...changes } = patch;
        if (revision !== row.revision) throw new RequestError(409);
        const settings = settingsUpdate(row.settings, changes);
        await tx.query("INSERT INTO settings_history(shop_id,revision,actor,previous_settings) VALUES ($1,$2,$3,$4)",
          [shop, revision, user, JSON.stringify(row.settings)]);
        await tx.query("UPDATE shops SET settings=$1, revision=revision+1 WHERE id=$2", [JSON.stringify(settings), shop]);
        return { settings, revision: revision + 1 };
      });
      return send(200, result);
    } catch (error) {
      if (!(error instanceof RequestError)) console.error("API error", error.code ?? error.name);
      const status = error instanceof RequestError ? error.status : 500;
      send(status, { status });
    }
  });
}
