import { seedShop } from "./db.mjs";
import { createHash, randomBytes, randomUUID, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { Buffer } from "node:buffer";
import { createStore } from "../src/store/config.ts";

const derive = promisify(scrypt);
const options = { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 };
export const secret = () => randomBytes(32).toString("base64url");
export const digest = token => createHash("sha256").update(token).digest("hex");
export const validShop = id => /^[a-z0-9][a-z0-9-]{0,62}$/.test(id);
export const normalize = email => typeof email === "string" ? email.trim().toLowerCase() : "";

export async function provision(db, { email, password, settings, products = [], role = "owner" }) {
  email = normalize(email);
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || email.length > 254 ||
      !validShop(settings.id) || password.length < 15 || password.length > 256) {
    throw new Error("Invalid email, shop slug or password length");
  }
  createStore(settings);
  const salt = secret();
  const hash = await derive(password, salt, 64, options);
  const id = randomUUID();
  await db.transaction(async tx => {
    await seedShop(tx, settings, products, role);
    await tx.query("INSERT INTO accounts VALUES ($1,$2,$3)", [id, email, salt + ":" + hash.toString("hex")]);
    await tx.query("INSERT INTO memberships VALUES ($1,$2,$3)", [settings.id, id, role]);
  });
}

export async function login(db, email, password) {
  const { rows: [user] } = await db.query("SELECT id,password_hash FROM accounts WHERE email=$1", [normalize(email)]);
  const [salt, expected] = user?.password_hash.split(":") ?? [secret(), "00".repeat(64)];
  const supplied = await derive(password, salt, 64, options);
  if (!timingSafeEqual(supplied, Buffer.from(expected, "hex")) || !user) return null;
  const token = secret();
  await db.query("DELETE FROM sessions WHERE expires_at <= now()");
  await db.query("INSERT INTO sessions VALUES ($1,$2,now()+interval '8 hours')", [digest(token), user.id]);
  return token;
}
