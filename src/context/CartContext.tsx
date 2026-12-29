import { createContext, useContext, useMemo, useReducer, type ReactNode, type Dispatch } from "react";
import type { CartItem } from "@/types/product";
import { cartReducer, totals, type CartAction } from "@/store/cart";

type Cart = ReturnType<typeof totals> & { items: CartItem[] };
const State = createContext<Cart | null>(null);
const Actions = createContext<Dispatch<CartAction> | null>(null);

export function CartProvider({ children }: { children: ReactNode }) {
  const [items, dispatch] = useReducer(cartReducer, []);
  const value = useMemo(() => ({ items, ...totals(items) }), [items]);
  return (
    <Actions.Provider value={dispatch}>
      <State.Provider value={value}>{children}</State.Provider>
    </Actions.Provider>
  );
}

export function useCart() {
  const state = useContext(State);
  if (!state) throw new Error("CartProvider missing");
  return state;
}

export function useCartDispatch() {
  const dispatch = useContext(Actions);
  if (!dispatch) throw new Error("CartProvider missing");
  return dispatch;
}
