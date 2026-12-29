import { openDatabase } from "./db.mjs";
import { provision, secret } from "./identity.mjs";
import { defaultStore } from "../src/store/config.ts";
import { products } from "../src/data/products.ts";

const [email, id = defaultStore.id, name = id === defaultStore.id ? defaultStore.name : id, role = "owner"] = process.argv.slice(2);
if (!email || !["staff", "catalog", "owner", "fulfillment", "support"].includes(role)) throw new Error("Usage: npm run provision -- email [slug] [name] [role]");
const db = await openDatabase();
try {
  const password = secret();
  await provision(db, { email, password, settings: { ...defaultStore, id, name }, role,
    products: process.env.NODE_ENV === "production" ? [] : products });
  console.log("Save this generated password securely. It is shown once:", password);
} catch (error) {
  if (error.code !== "23505") throw error;
  console.error("Account already exists. No changes made.");
  process.exitCode = 1;
} finally {
  await db.close();
}
