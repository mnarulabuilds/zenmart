import type { Product, CartItem, Variant } from "../types/product";

export type CartAction =
  | { type: "ADD_ITEM"; product: Product }
  | { type: "REMOVE_ITEM" | "INCREMENT" | "DECREMENT"; id: string }
  | { type: "RESTORE"; items: CartItem[] }
  | { type: "CLEAR_CART" };

export function cartReducer(items: CartItem[], action: CartAction): CartItem[] {
  if (action.type === "RESTORE") return action.items;
  if (action.type === "CLEAR_CART") return [];
  const id = action.type === "ADD_ITEM" ? action.product.id : action.id;
  const index = items.findIndex(item => item.product.id === id);
  if (index < 0) {
    return action.type === "ADD_ITEM" && action.product.stock > 0
      ? [...items, { product: action.product, quantity: 1 }] : items;
  }
  const current = items[index];
  const product = action.type === "ADD_ITEM" ? action.product : current.product;
  const next = action.type === "REMOVE_ITEM" ? 0 :
    Math.min(product.stock, current.quantity + (action.type === "DECREMENT" ? -1 : 1));
  if (next <= 0) return items.filter(item => item !== current);
  if (next === current.quantity && product === current.product) return items;
  return items.map(item => item === current ? { product, quantity: next } : item);
}

export function totals(items: CartItem[]) {
  let totalQuantity = 0;
  let totalPrice = 0;
  for (const { product, quantity } of items) {
    totalQuantity += quantity;
    totalPrice += Math.round(product.price * 100) * quantity;
  }
  return { totalPrice: totalPrice / 100, totalQuantity };
}

export function selectVariant(product: Product, option?: Variant): Product {
  if (!option) return product;
  return { ...product, id: product.id + ":" + option.sku, sourceId: product.id,
    selectedSku: option.sku, variants: undefined, name: product.name + " · " + option.label,
    price: option.price, stock: option.stock };
}

export function reconcile(items: CartItem[], fresh: (Product | undefined)[]) {
  return items.flatMap(({ product, quantity }, i) => {
    const current = fresh[i];
    if (!current || !Number.isSafeInteger(quantity) || quantity < 1) return [];
    const variant = current.variants?.find(v => v.sku === product.selectedSku);
    if (product.selectedSku && !variant) return [];
    const updated = selectVariant(current, variant);
    if (!updated.stock) return [];
    return [{ product: updated, quantity: Math.min(quantity, updated.stock) }];
  });
}
