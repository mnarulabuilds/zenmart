import { check } from "./errors.mjs";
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

export const validEmail = email => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) && email.length <= 254;

export async function passwordHash(password) {
  const salt = secret();
  const hash = await derive(password, salt, 64, options);
  return salt + ":" + hash.toString("hex");
}

export async function activate(db, email, password, code) {
  email = normalize(email);
  check(typeof code === "string" && code.length === 43 && validEmail(email) && password.length >= 15,
    "Check the invitation, email and password (at least 15 characters).");
  const key = digest(code);
  const result = await db.query("SELECT 1 FROM invitations WHERE email=$1 AND digest=$2 AND expires_at>now()", [email,key]);
  check(result.rows.length, "Invalid or expired invitation.");
  const hash = await passwordHash(password);
  await db.transaction(async tx => {
    const { rows: [invite] } = await tx.query(`DELETE FROM invitations WHERE email=$1 AND digest=$2 AND expires_at>now()
      RETURNING shop_id,creator`, [email,key]);
    check(invite, "Invalid or expired invitation.");
    const id = randomUUID();
    const added = await tx.query("INSERT INTO accounts VALUES ($1,$2,$3) ON CONFLICT DO NOTHING RETURNING id", [id,email,hash]);
    check(added.rows.length, "Account exists. Ask an owner to add it as staff.", 409);
    await tx.query("INSERT INTO memberships VALUES ($1,$2,'staff')", [invite.shop_id,id]);
    await tx.query("INSERT INTO access_history(shop_id,actor,target_email,operation) VALUES ($1,$2,$3,'activated')",
      [invite.shop_id,id,email]);
  });
}

export async function provision(db, { email, password, settings, products = [], role = "owner" }) {
  email = normalize(email);
  if (!validEmail(email) ||
      !validShop(settings.id) || password.length < 15 || password.length > 256) {
    throw new Error("Invalid email, shop slug or password length");
  }
  createStore(settings);
  const hash = await passwordHash(password);
  const id = randomUUID();
  await db.transaction(async tx => {
    await seedShop(tx, settings, products, role);
    await tx.query("INSERT INTO accounts VALUES ($1,$2,$3)", [id, email, hash]);
    await tx.query("INSERT INTO memberships VALUES ($1,$2,$3)", [settings.id, id, role]);
  });
}

// Operator-only recovery. Never expose this function through a public route.
export async function resetOwner(db, email, password) {
  check(typeof password === "string" && password.length >= 15 && password.length <= 256, "Invalid password length.");
  const hash = await passwordHash(password);
  await db.transaction(async tx => {
    const { rows: [account] } = await tx.query(
      `UPDATE accounts SET password_hash=$1 WHERE email=$2 AND EXISTS
        (SELECT 1 FROM memberships WHERE account_id=accounts.id AND role='owner')
        RETURNING id`, [hash, normalize(email)]);
    check(account, "No local owner account matches this email.");
    await tx.query("DELETE FROM sessions WHERE account_id=$1", [account.id]);
  });
}

export async function matchesPassword(hash, password) {
  const [salt, expected] = hash?.split(":") ?? [secret(), "00".repeat(64)];
  const supplied = await derive(password, salt, 64, options);
  return timingSafeEqual(supplied, Buffer.from(expected, "hex")) && !!hash;
}

export async function login(db, email, password) {
  const { rows: [user] } = await db.query("SELECT id,password_hash FROM accounts WHERE email=$1", [normalize(email)]);
  if (!await matchesPassword(user?.password_hash, password)) return null;
  const token = secret();
  await db.query("DELETE FROM sessions WHERE expires_at <= now()");
  await db.query("INSERT INTO sessions VALUES ($1,$2,now()+interval '8 hours')", [digest(token), user.id]);
  return token;
}
