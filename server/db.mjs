import { normalizeProduct } from "./catalog.mjs";
import { mkdir, readFile } from "node:fs/promises";

export async function connect({ url, directory = ".zenmart/postgres" } = {}) {
  const schema = await readFile(new URL("./schema.sql", import.meta.url), "utf8");
  if (!url) {
    const { PGlite } = await import("@electric-sql/pglite");
    if (directory !== "memory://") await mkdir(directory, { recursive: true });
    const db = new PGlite(directory);
    await db.exec(schema);
    return db;
  }

  const { Pool } = await import("pg");
  const pool = new Pool({ connectionString: url, connectionTimeoutMillis: 5000 });
  pool.on("error", () => console.error("Idle database connection lost"));
  await pool.query(schema);
  return {
    query: (sql, params) => pool.query(sql, params),
    close: () => pool.end(),
    async transaction(fn) {
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        const result = await fn(client);
        await client.query("COMMIT");
        return result;
      } catch (error) {
        await client.query("ROLLBACK");
        throw error;
      } finally {
        client.release();
      }
    },
  };
}

export function openDatabase() {
  if (process.env.NODE_ENV === "production" && !process.env.DATABASE_URL) {
    throw new Error("DATABASE_URL required in production");
  }
  return connect({ url: process.env.DATABASE_URL });
}

export async function seedShop(tx, settings, products, role = "owner") {
  const added = await tx.query(
    "INSERT INTO shops(id,settings) VALUES ($1,$2) ON CONFLICT DO NOTHING RETURNING id",
    [settings.id, JSON.stringify(settings)]);
  if (added.rows.length) {
    if (role !== "owner") throw new Error("First member must be an owner");
    for (const product of products) {
      await tx.query("INSERT INTO categories VALUES ($1,$2) ON CONFLICT DO NOTHING", [settings.id, product.category]);
      await tx.query("INSERT INTO products(shop_id,id,product) VALUES ($1,$2,$3)",
        [settings.id, product.id, JSON.stringify(normalizeProduct(product))]);
    }
  }
}
