import { expireOrders } from "./orders.mjs";
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { once } from "node:events";
import { api } from "./api.mjs";
import { openDatabase, seedShop } from "./db.mjs";
import { defaultStore } from "../src/store/config.ts";
import { products } from "../src/data/products.ts";

const connected = process.argv.includes("--connected");
const port = Number(process.env.PORT ?? 4000);
const webPort = Number(process.env.WEB_PORT ?? 8081);
if (connected && (process.env.NODE_ENV === "production" || process.env.DATABASE_URL)) {
  throw new Error("Use npm run api for an external database or production.");
}
const webOrigin = connected ? "http://localhost:" + webPort : process.env.STOREFRONT_ORIGIN;
const host = connected ? "127.0.0.1" : process.env.HOST ?? "127.0.0.1";
const db = await openDatabase();
// Only the embedded development database gets an automatic demo store.
if (!process.env.DATABASE_URL) {
  await db.transaction(tx => seedShop(tx, defaultStore, products));
}
const server = api(db, webOrigin);
server.listen(port, host);
try { await once(server, "listening"); }
catch (error) {
  await db.close();
  throw error;
}
console.log("Zenmart Admin: http://" + host + ":" + server.address().port + "/admin");

let sweeping = false;
async function sweep() {
  if (sweeping) return;
  sweeping = true;
  try { await expireOrders(db); }
  catch { console.error("Unable to reconcile expired orders."); }
  finally { sweeping = false; }
}
const timer = setInterval(sweep, 60000);
void sweep();
let web;
let stopping = false;
function shutdown() {
  if (stopping) return;
  stopping = true;
  clearInterval(timer);
  if (web && web.exitCode === null) web.kill();
  server.close(async () => { await db.close(); });
}
process.once("SIGINT", shutdown);
process.once("SIGTERM", shutdown);
if (connected) {
  const id = process.env.EXPO_PUBLIC_STORE_ID || defaultStore.id;
  console.log("Connected storefront: " + webOrigin + " (" + id + ")");
  const cli = createRequire(import.meta.url).resolve("expo/bin/cli");
  web = spawn(process.execPath, [cli, "start", "--localhost", "--port", String(webPort)], {
    stdio: "inherit",
    env: { ...process.env, EXPO_PUBLIC_API_URL: "http://127.0.0.1:" + server.address().port,
      EXPO_PUBLIC_STORE_ID: id, CI: "1" },
  });
  web.once("exit", code => {
    if (!stopping && code) process.exitCode = code;
    shutdown();
  });
  web.once("error", error => {
    console.error(error.message);
    process.exitCode = 1;
    shutdown();
  });
}
