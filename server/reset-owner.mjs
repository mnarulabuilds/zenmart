import { createInterface } from "node:readline/promises";
import { existsSync } from "node:fs";
import { createServer } from "node:net";
import { once } from "node:events";
import { openDatabase } from "./db.mjs";
import { normalize, resetOwner, secret, validEmail } from "./identity.mjs";

if (process.env.NODE_ENV === "production" || process.env.DATABASE_URL || !existsSync(".zenmart/postgres/PG_VERSION")) {
  throw new Error("Recovery requires an existing local Zenmart database.");
}
if (!process.stdin.isTTY || !process.stdout.isTTY) throw new Error("Run this command in an interactive terminal.");
const prompt = createInterface({ input: process.stdin, output: process.stdout });
const guard = createServer(socket => socket.destroy());
try {
  const email = normalize(process.argv[2] || await prompt.question("Owner email: "));
  if (!validEmail(email)) throw new Error("Enter a valid owner email.");
  const answer = await prompt.question("Reset this owner's password and revoke all their sessions? Type RESET to continue: ");
  if (answer === "RESET") {
    guard.listen(Number(process.env.PORT || 4000), process.env.HOST || "127.0.0.1");
    try { await once(guard, "listening"); }
    catch { throw new Error("Stop the Zenmart API before opening the local database."); }
    const db = await openDatabase();
    const password = secret();
    try { await resetOwner(db, email, password); }
    finally { await db.close(); }
    console.log("Save this replacement password securely. It is shown once:", password);
  } else console.log("Canceled. No change made.");
} finally {
  prompt.close();
  if (guard.listening) guard.close();
}
