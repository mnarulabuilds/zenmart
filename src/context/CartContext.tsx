import {
  createContext,
  useContext,
  useReducer,
  ReactNode,
} from "react";

import { Product, CartItem } from "@/types/product";

type CartAction =
  | { type: "ADD_ITEM"; product: Product }
  | { type: "REMOVE_ITEM"; id: string }
  | { type: "INCREMENT"; id: string }
  | { type: "DECREMENT"; id: string }
  | { type: "CLEAR_CART" };

interface CartContextType {
  items: CartItem[];
  totalPrice: number;
  totalQuantity: number;
  addItem: (product: Product) => void;
  removeItem: (id: string) => void;
  increment: (id: string) => void;
  decrement: (id: string) => void;
  clearCart: () => void;
}

const CartContext = createContext<CartContextType | null>(
  null
);

function cartReducer(
  state: CartItem[],
  action: CartAction
): CartItem[] {
  switch (action.type) {
    case "ADD_ITEM": {
      const existing = state.find(
        (item) => item.product.id === action.product.id
      );

      if (existing) {
        return state.map((item) =>
          item.product.id === action.product.id
            ? {
                ...item,
                quantity: Math.min(
                  item.quantity + 1,
                  item.product.stock
                ),
              }
            : item
        );
      }

      if (action.product.stock <= 0) {
        return state;
      }

      return [
        ...state,
        { product: action.product, quantity: 1 },
      ];
    }

    case "REMOVE_ITEM":
      return state.filter(
        (item) => item.product.id !== action.id
      );

    case "INCREMENT":
      return state.map((item) =>
        item.product.id === action.id
          ? {
              ...item,
              quantity: Math.min(
                item.quantity + 1,
                item.product.stock
              ),
            }
          : item
      );

    case "DECREMENT":
      return state
        .map((item) =>
          item.product.id === action.id
            ? { ...item, quantity: item.quantity - 1 }
            : item
        )
        .filter((item) => item.quantity > 0);

    case "CLEAR_CART":
      return [];

    default:
      return state;
  }
}

export function CartProvider({
  children,
}: {
  children: ReactNode;
}) {
  const [items, dispatch] = useReducer(cartReducer, []);

  const totalPrice = items.reduce(
    (total, item) =>
      total + item.product.price * item.quantity,
    0
  );

  const totalQuantity = items.reduce(
    (total, item) => total + item.quantity,
    0
  );

  return (
    <CartContext.Provider
      value={{
        items,
        totalPrice,
        totalQuantity,

        addItem: (product) =>
          dispatch({ type: "ADD_ITEM", product }),

        removeItem: (id) =>
          dispatch({ type: "REMOVE_ITEM", id }),

        increment: (id) =>
          dispatch({ type: "INCREMENT", id }),

        decrement: (id) =>
          dispatch({ type: "DECREMENT", id }),

        clearCart: () =>
          dispatch({ type: "CLEAR_CART" }),
      }}
    >
      {children}
    </CartContext.Provider>
  );
}

export function useCart() {
  const context = useContext(CartContext);

  if (!context) {
    throw new Error(
      "useCart must be used within CartProvider"
    );
  }

  return context;
}