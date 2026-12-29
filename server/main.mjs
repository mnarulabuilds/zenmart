import { api } from "./api.mjs";
import { openDatabase, seedShop } from "./db.mjs";
import { defaultStore } from "../src/store/config.ts";
import { products } from "../src/data/products.ts";

const db = await openDatabase();
// Only the embedded development database gets an automatic demo store.
if (!process.env.DATABASE_URL) {
  await db.transaction(tx => seedShop(tx, defaultStore, products));
}
const server = api(db, process.env.STOREFRONT_ORIGIN);
server.listen(Number(process.env.PORT ?? 4000), process.env.HOST ?? "127.0.0.1", () => {
  console.log("Zenmart API listening on port", server.address().port);
});
function shutdown() {
  server.close(async () => { await db.close(); });
}
process.once("SIGINT", shutdown);
process.once("SIGTERM", shutdown);
