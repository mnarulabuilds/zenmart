import { randomUUID } from "node:crypto";
import { check, RequestError } from "./errors.mjs";
import { exportCsv, readCsv } from "./catalog-csv.mjs";
import { imagePath } from "./media.mjs";

function text(value, max, field, required = true) {
  check(typeof value === "string" && (!required || value.trim()) && value.length <= max && !value.includes("\0"),
    "Check " + field + " (maximum " + max + " characters).");
  return value.trim();
}

function variants(input) {
  check(Array.isArray(input) && input.length && input.length <= 50, "Provide 1 to 50 variants.");
  const labels = new Set();
  return input.map(v => {
    const label = text(v?.label, 80, "variant name");
    check(!labels.has(label.toLowerCase()), "Variant names must be unique.");
    labels.add(label.toLowerCase());
    const sku = text(v.sku, 48, "SKU").toUpperCase();
    check(/^[A-Z0-9][A-Z0-9._-]*$/.test(sku), "SKU must use letters, digits, dots, underscores or hyphens.");
    check(["number","string"].includes(typeof v.price) && /^\d{1,8}(\.\d{1,2})?$/.test(String(v.price)), "Invalid price.");
    check(["number","string"].includes(typeof v.stock) && /^\d{1,6}$/.test(String(v.stock)), "Stock must be 0 to 999999.");
    return { label, sku, price: Number(v.price), stock: Number(v.stock) };
  });
}

export function aggregate(product, options) {
  return { ...product, variants: options, price: Math.min(...options.map(v => v.price)),
    stock: options.reduce((n, v) => n + v.stock, 0), low: options.some(v => v.stock <= 5) };
}

export function normalizeProduct(p) {
  if (p.variants) return p;
  return aggregate({ ...p, alt: p.name }, [{ label: "Default", sku: "ITEM-" + p.id, price: p.price, stock: p.stock }]);
}

async function rows(tx, sql, params) {
  return (await tx.query(sql, params)).rows;
}

export async function catalogPage(db, shop, params) {
  const page = Number(params.get("page") ?? 1);
  const limit = Number(params.get("limit") ?? 12);
  check(Number.isInteger(page) && page > 0 && page <= 1000000 && Number.isInteger(limit) &&
    limit > 0 && limit <= 60, "Invalid pagination.");
  const q = text(params.get("q") ?? "", 100, "search", false);
  const category = text(params.get("category") ?? "", 80, "category", false);
  const filter = params.get("stock") ?? "";
  check(["","low","out"].includes(filter), "Invalid stock filter.");
  return db.transaction(async tx => {
    const [store] = await rows(tx, "SELECT catalog_revision AS revision FROM shops WHERE id=$1 FOR SHARE", [shop]);
    check(store, "Unknown store.", 404);
    const where = `FROM products WHERE shop_id=$1
      AND ($2='' OR strpos(lower(product->>'name'),lower($2))>0 OR strpos(lower(id),lower($2))>0
        OR EXISTS(SELECT 1 FROM jsonb_array_elements(product->'variants') v WHERE strpos(lower(v->>'sku'),lower($2))>0))
      AND ($3='' OR product->>'category'=$3)
      AND ($4='' OR ($4='low' AND (product->>'low')::boolean) OR ($4='out' AND (product->>'stock')::int=0))`;
    const args = [shop,q,category,filter];
    const [stats] = await rows(tx, "SELECT count(*)::int AS total,coalesce(sum((product->>'stock')::int),0)::float8 AS units " + where, args);
    const result = await rows(tx, "SELECT product " + where + " ORDER BY lower(product->>'name'),id LIMIT $5 OFFSET $6",
      [...args,limit,(page-1)*limit]);
    const names = await rows(tx, "SELECT name FROM categories WHERE shop_id=$1 ORDER BY name", [shop]);
    return { ...store, ...stats, page, limit, categories: names.map(c => c.name), items: result.map(r => r.product) };
  });
}

async function prepare(tx, shop, input, existing, upload) {
  check(input && typeof input === "object", "Product required.");
  const id = input.id || randomUUID();
  check(!input.id || existing, "Product not found in this shop.");
  const category = text(input.category, 80, "category");
  const product = {
    id, category, name: text(input.name, 120, "name"),
    description: text(input.description ?? "", 2000, "description", false),
    alt: text(input.alt, 180, "image description"), rating: existing?.rating ?? 0,
    image: await imagePath(tx, shop, input.image, upload),
  };
  return aggregate(product, variants(input.variants));
}

async function protectReserved(tx, shop, id, next) {
  const active = await rows(tx, `SELECT line->>'sku' AS sku FROM orders,jsonb_array_elements(data->'lines') line
    WHERE shop_id=$1 AND line->>'id'=$2 AND data->>'status' NOT IN ('Cancelled','Expired','Returned','Delivered')`, [shop,id]);
  check(active.every(row => next.some(v => v.sku === row.sku)), "A current order still needs this SKU.", 409);
}

export async function writeProduct(tx, shop, product, reason = "Catalog edit") {
  const [current] = await rows(tx,"SELECT product FROM products WHERE shop_id=$1 AND id=$2",[shop,product.id]);
  const previous = current?.product.variants ?? [];
  if (previous.some(v => !product.variants.some(n => v.sku === n.sku))) await protectReserved(tx,shop,product.id,product.variants);
  for (const sku of new Set([...previous,...product.variants].map(v => v.sku))) {
    const before = previous.find(v => v.sku === sku)?.stock ?? 0;
    const balance = product.variants.find(v => v.sku === sku)?.stock ?? 0;
    if (before !== balance) await tx.query("INSERT INTO inventory_events(shop_id,sku,delta,balance,reason) VALUES ($1,$2,$3,$4,$5)",
      [shop,sku,balance-before,balance,reason]);
  }
  await tx.query("INSERT INTO categories VALUES ($1,$2) ON CONFLICT DO NOTHING", [shop, product.category]);
  await tx.query(`INSERT INTO products VALUES ($1,$2,$3)
    ON CONFLICT(shop_id,id) DO UPDATE SET product=excluded.product`, [shop, product.id, JSON.stringify(product)]);
}

async function productChanges(tx, shop, body) {
  const single = body.action === "save";
  const inputs = single ? [body.product] : readCsv(body.csv);
  const preview = [], updates = [], seen = new Set(), ids = new Set();
  for (const input of inputs) {
    try {
      check(input && !input.error, input?.error || "Invalid product.");
      check(!input.id || (typeof input.id === "string" && !ids.has(input.id)), "Duplicate or invalid product ID.");
      if (input.id) ids.add(input.id);
      const [old] = input.id ? await rows(tx, "SELECT product FROM products WHERE shop_id=$1 AND id=$2", [shop,input.id]) : [];
      const p = await prepare(tx, shop, input, old?.product, single);
      const skus = p.variants.map(v => v.sku);
      for (const sku of skus) {
        check(!seen.has(sku), "Duplicate SKU " + sku);
        seen.add(sku);
      }
      const [duplicate] = await rows(tx, `SELECT sku FROM unnest($3::text[]) sku
        WHERE EXISTS (SELECT 1 FROM products WHERE shop_id=$1 AND id<>$2
          AND (product->'variants') @> jsonb_build_array(jsonb_build_object('sku',sku))) LIMIT 1`,
      [shop,p.id,skus]);
      check(!duplicate, "SKU already used: " + duplicate?.sku, 409);
      updates.push(p);
      preview.push({ row: input.row, name: p.name, stock: p.stock, change: old ? "Update" : "Create" });
    } catch (error) {
      if (single || !(error instanceof RequestError)) throw error;
      preview.push({ row: input.row, error: error.message });
    }
  }
  if (body.action === "preview") return { preview };
  check(!preview.some(p => p.error), "Fix all invalid rows before importing.");
  for (const p of updates) await writeProduct(tx, shop, p);
  return { ids: updates.map(p => p.id) };
}

async function categoryChange(tx, shop, body) {
  const name = text(body.name, 80, "category");
  const previous = body.previous && text(body.previous, 80, "previous category");
  if (previous || body.action === "deleteCategory") {
    const old = previous || name;
    const [removed] = await rows(tx, "DELETE FROM categories WHERE shop_id=$1 AND name=$2 RETURNING name", [shop,old]);
    check(removed, "Category not found.", 404);
    if (body.action === "deleteCategory") {
      const [used] = await rows(tx, "SELECT 1 FROM products WHERE shop_id=$1 AND product->>'category'=$2 LIMIT 1", [shop,old]);
      check(!used, "Reassign products before removing a category.", 409);
      return { name: old };
    }
    await tx.query("UPDATE products SET product=jsonb_set(product,'{category}',to_jsonb($3::text)) WHERE shop_id=$1 AND product->>'category'=$2",
      [shop,old,name]);
  }
  const [added] = await rows(tx, "INSERT INTO categories VALUES ($1,$2) ON CONFLICT DO NOTHING RETURNING name", [shop,name]);
  check(added, "Category already exists.", 409);
  return { name, previous };
}

async function inventory(tx, shop, body) {
  const id = text(body.id, 64, "product ID");
  const [record] = await rows(tx, "SELECT product FROM products WHERE shop_id=$1 AND id=$2", [shop,id]);
  check(record, "Product not found.", 404);
  if (body.action === "delete") {
    await protectReserved(tx,shop,id,[]);
    for (const v of record.product.variants) await tx.query("INSERT INTO inventory_events(shop_id,sku,delta,balance,reason) VALUES ($1,$2,$3,0,'Deleted')",[shop,v.sku,-v.stock]);
    await tx.query("DELETE FROM products WHERE shop_id=$1 AND id=$2", [shop,id]);
    return { id, name: record.product.name };
  }
  const { sku, delta } = body;
  const reason = text(body.reason, 180, "adjustment reason");
  const variant = record.product.variants.find(v => v.sku === sku);
  check(variant && Number.isInteger(delta) && delta && variant.stock + delta >= 0 &&
    variant.stock + delta <= 999999, "Invalid SKU or stock adjustment.");
  variant.stock += delta;
  await writeProduct(tx, shop, aggregate(record.product, record.product.variants), reason);
  return { id, sku, delta, reason, stock: variant.stock };
}

export async function catalogAction(db, shop, user, body) {
  return db.transaction(async tx => {
    const [member] = await rows(tx, `SELECT role,catalog_revision AS revision FROM shops JOIN memberships ON id=shop_id
      WHERE shop_id=$1 AND account_id=$2 FOR UPDATE`, [shop,user]);
    check(member && ["catalog","owner"].includes(member.role), "Catalog permission required.", 403);
    const { action } = body;
    if (action === "export") {
      const data = await rows(tx, "SELECT product FROM products WHERE shop_id=$1 ORDER BY id", [shop]);
      return { csv: exportCsv(data.map(r => r.product)) };
    }
    if (action === "log") return rows(tx,
      "SELECT revision,action,changes,changed_at FROM catalog_log WHERE shop_id=$1 ORDER BY revision DESC LIMIT 30", [shop]);
    check(member.revision === body.revision, "Catalog changed. Refresh before editing.", 409);
    let changes;
    if (["category","deleteCategory"].includes(action)) changes = await categoryChange(tx, shop, body);
    else if (["delete","adjust"].includes(action)) changes = await inventory(tx, shop, body);
    else if (["save","preview","import"].includes(action)) changes = await productChanges(tx, shop, body);
    else throw new RequestError(400, "Unknown catalog operation.");
    if (action === "preview") return changes;
    const revision = member.revision + 1;
    await tx.query("UPDATE shops SET catalog_revision=$2 WHERE id=$1", [shop,revision]);
    await tx.query("INSERT INTO catalog_log(shop_id,revision,actor,action,changes) VALUES ($1,$2,$3,$4,$5)",
      [shop,revision,user,action,JSON.stringify(changes)]);
    return { ...changes, revision };
  });
}
