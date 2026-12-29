import { createContext, useContext, useMemo, useReducer, useState, useEffect, useRef, type ReactNode, type Dispatch } from "react";
import type { CartItem } from "@/types/product";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { ActivityIndicator, AppState, Text, View } from "react-native";
import { productService, shopId } from "@/services/productService";
import { Button } from "@/components/StoreUI";
import { useStoreTheme } from "@/store/theme";
import { cartReducer, reconcile, totals, type CartAction } from "@/store/cart";

const storageKey = "zenmart:cart:v1:" + (process.env.EXPO_PUBLIC_API_URL || "fixtures") + ":" + shopId;

async function recheck(items: CartItem[]) {
  const ids = [...new Set(items.map(i => i.product.sourceId ?? i.product.id))];
  const products = new Map();
  for (let i = 0; i < ids.length; i += 6) {
    await Promise.all(ids.slice(i, i + 6).map(async id => {
      products.set(id, await productService.getProductById(id));
    }));
  }
  return reconcile(items, items.map(i => products.get(i.product.sourceId ?? i.product.id)));
}

type Cart = ReturnType<typeof totals> & { items: CartItem[]; notice: string };
const State = createContext<Cart | null>(null);
const Actions = createContext<Dispatch<CartAction> | null>(null);

function changed(before: CartItem[], after: CartItem[]) {
  return before.length !== after.length || before.some((item, i) =>
    item.product.price !== after[i].product.price || item.quantity !== after[i].quantity);
}

export function CartProvider({ children }: { children: ReactNode }) {
  const [items, dispatch] = useReducer(cartReducer, []);
  const { ui } = useStoreTheme();
  const [ready, setReady] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState(false);
  const [attempt, retry] = useState(0);
  const saved = useRef(Promise.resolve());
  useEffect(() => {
    let active = true;
    async function restore() {
      const raw = await AsyncStorage.getItem(storageKey);
      const stored = JSON.parse(raw ?? "[]") as CartItem[];
      const restored = await recheck(stored);
      if (!active) return;
      if (changed(stored, restored)) setNotice("Your cart was updated to reflect current prices and availability.");
      dispatch({ type: "RESTORE", items: restored });
      setReady(true);
    }
    restore().catch(() => { if (active) setError(true); });
    return () => { active = false; };
  }, [attempt]);

  useEffect(() => {
    if (!ready) return;
    const packed = JSON.stringify(items.map(({ product, quantity }) => ({
      quantity, product: { id: product.id, sourceId: product.sourceId, selectedSku: product.selectedSku, price: product.price },
    })));
    saved.current = saved.current.then(() => AsyncStorage.setItem(storageKey, packed))
      .catch(() => setNotice("Your cart could not be saved on this device."));
    let current = true;
    const subscription = AppState.addEventListener("change", state => {
      if (state !== "active" || !items.length) return;
      recheck(items).then(fresh => {
        if (!current) return;
        if (changed(items, fresh)) setNotice("Prices or quantities changed. Review your cart.");
        dispatch({ type: "RESTORE", items: fresh });
      }).catch(() => { if (current) setNotice("Unable to confirm current availability."); });
    });
    return () => { current = false; subscription.remove(); };
  }, [items, ready]);
  const value = useMemo(() => ({ items, ...totals(items), notice }), [items, notice]);
  if (!ready && error) return <View style={ui.content}>
    <Text accessibilityRole="alert" style={ui.body}>Unable to restore the saved cart.</Text>
    <Button text="Retry" onPress={() => { setError(false); retry(n => n + 1); }} />
    <Button outline text="Discard saved cart" onPress={() => setReady(true)} />
  </View>;
  if (!ready) return <ActivityIndicator accessibilityLabel="Restoring cart" />;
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
