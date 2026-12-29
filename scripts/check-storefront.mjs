import { enableChecks, checkPage, verifyChecks } from "./accessibility.mjs";
import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer } from "node:http";
import { resolve } from "node:path";
import { createRequire } from "node:module";
import { chromium } from "playwright-core";
import { api } from "../server/api.mjs";
import { connect } from "../server/db.mjs";
import { provision, secret } from "../server/identity.mjs";
import { defaultStore } from "../src/store/config.ts";
import { products } from "../src/data/products.ts";

const require = createRequire(import.meta.url);
const { createRequestHandler } = require("expo-server/adapter/http");
const serve = require("serve-static")(resolve(".expo/phase4/client"));
const render = createRequestHandler({ build: resolve(".expo/phase4/server") });
const web = createServer((req,res) => serve(req,res,() => render(req,res,() => res.writeHead(404).end())));
const db = await connect({ directory: "memory://" });
const base = "http://127.0.0.1:4105";
const backend = api(db, base);
let browser, page;
try {
  const variants = [{ label: "Blue", sku: "BLUE", stock: 3, price: 20 }, { label: "Red", sku: "RED", stock: 4, price: 25 }];
  const product = { ...products[0], name: "Test headphones", price: 20, stock: 7, variants };
  await provision(db, { email: "shop@example.test", password: secret(), settings: defaultStore, products: [product] });
  for (const [server, port] of [[backend,4104],[web,4105]]) {
    server.listen(port, "127.0.0.1");
    await once(server, "listening");
  }
  browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || "msedge", headless: true });
  page = await browser.newPage({ viewport: { width: 390, height: 800 } });
  await enableChecks(page);
  const checks = [];
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  page.setDefaultTimeout(12000);
  await page.route("https://**/*", route => route.abort());
  await page.goto(base);
  await page.getByLabel("Search products").fill("Test");
  checks.push(await checkPage(page, "Home"));
  await page.getByText("Search", { exact: true }).click();
  await page.getByText(product.name, { exact: true }).click();
  await page.getByText("Red", { exact: true }).click();
  checks.push(await checkPage(page, "Product details"));
  await page.getByText("Add to cart").click();
  await page.getByText("View cart").click();
  await page.getByText("Test headphones · Red", { exact: true }).waitFor();
  await page.getByLabel(/Increase quantity/).click();
  await page.getByText("Qty 2").waitFor();
  variants[1].stock = 1;
  variants[1].price = 35;
  await db.query("UPDATE products SET product=$1", [JSON.stringify(product)]);
  await page.reload();
  await page.getByText("Qty 1").waitFor();
  await page.getByText(/Subtotal.*35/).waitFor();
  checks.push(await checkPage(page, "Cart"));
  verifyChecks(checks);
  assert.deepEqual(errors, []);
  console.log("Storefront variant and cart recovery passed");
} catch (error) {
  if (page) console.error((await page.locator("body").innerText()).slice(0,500));
  throw error;
} finally {
  await browser?.close();
  web.close();
  backend.close();
  await db.close();
}
