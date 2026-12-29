import type { Product, CartItem } from "../types/product";

export type CartAction =
  | { type: "ADD_ITEM"; product: Product }
  | { type: "REMOVE_ITEM" | "INCREMENT" | "DECREMENT"; id: string }
  | { type: "CLEAR_CART" };

export function cartReducer(items: CartItem[], action: CartAction): CartItem[] {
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
    totalPrice += product.price * quantity;
  }
  return { totalPrice, totalQuantity };
}
