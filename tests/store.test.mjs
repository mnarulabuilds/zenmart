import test from "node:test";
import assert from "node:assert/strict";
import { createStore, defaultStore, gridColumns } from "../src/store/config.ts";
import { reconcile, selectVariant, cartReducer, totals } from "../src/store/cart.ts";

test("branding and currency are configurable without changing the default store", () => {
  const custom = createStore({ ...defaultStore, name: "Studio", currency: "USD", locale: "en-US", sections: ["catalog"] });
  assert.equal(custom.formatPrice(25), "$25");
  assert.match(createStore(defaultStore).formatPrice(25), /₹/);
  assert.deepEqual(custom.sections, ["catalog"]);
});

test("unsafe colors and invalid layouts are rejected", () => {
  for (const values of [{ accent: "#eeeeee" }, { accent: "red" }, { columns: [0, 3, 4] },
    { sections: ["banner"] }, { sections: ["catalog", "categories"] }, { radius: -2 }]) {
    assert.throws(() => createStore({ ...defaultStore, ...values }));
  }
});

test("grid accounts for viewport and text scaling", () => {
  assert.deepEqual([320, 390, 768, 1200].map(w => gridColumns(defaultStore, w, 1)), [1, 2, 3, 4]);
  assert.equal(gridColumns(defaultStore, 390, 2), 1);
});

const product = { id: "a", stock: 2, price: 2499 };
const add = { type: "ADD_ITEM", product };
const first = cartReducer([], add);
const full = cartReducer(first, { type: "INCREMENT", id: "a" });

test("stock constraints and unchanged cart references", () => {
  assert.equal(cartReducer(full, add), full);
  assert.equal(cartReducer(full, { type: "INCREMENT", id: "a" }), full);
  assert.deepEqual(cartReducer([], { ...add, product: { ...product, stock: 0 } }), []);
  assert.equal(first[0].quantity, 1);
});

test("multiple products, totals and removal", () => {
  const both = cartReducer(full, { ...add, product: { ...product, id: "b", price: 101 } });
  assert.deepEqual(totals(both), { totalQuantity: 3, totalPrice: 5099 });
  assert.deepEqual(cartReducer(both, { type: "REMOVE_ITEM", id: "b" }), full);
  assert.deepEqual(cartReducer(full, { type: "DECREMENT", id: "a" }), first);
  assert.deepEqual(cartReducer(both, { type: "CLEAR_CART" }), []);
});

test("variant lines stay separate and resume with current prices, stock and availability", () => {
  const variants = [{ label: "S", sku: "RED-S", stock: 5, price: 12.15 }, { label: "M", sku: "RED-M", stock: 2, price: 2.10 }];
  const shirt = { ...product, name: "Shirt", variants };
  const cart = variants.reduce((items, option) => cartReducer(items,
    { type: "ADD_ITEM", product: selectVariant(shirt, option) }), []);
  assert.equal(cart.length, 2);
  assert.equal(totals(cart).totalPrice, 14.25);
  const updated = { ...shirt, variants: [{ ...variants[0], stock: 1, price: 9.90 }] };
  const restored = reconcile([{ ...cart[0], quantity: 4 }, cart[1]], [updated, updated]);
  assert.deepEqual(totals(restored), { totalQuantity: 1, totalPrice: 9.90 });
  assert.deepEqual(reconcile(cart, [undefined, undefined]), []);
});