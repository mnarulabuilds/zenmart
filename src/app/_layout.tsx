import { useEffect, useState } from "react";
import { ActivityIndicator, Text, View } from "react-native";
import { Stack, router, usePathname } from "expo-router";
import { CartProvider, useCart } from "@/context/CartContext";
import { createTheme, ThemeContext, defaultTheme } from "@/store/theme";
import { loadStore, remote, shopId } from "@/services/productService";
import { Button } from "@/components/StoreUI";

function CartLink() {
  const { totalQuantity } = useCart();
  return <Button outline text={`Cart (${totalQuantity})`} onPress={() => router.push("/cart")} />;
}

const local = !remote && shopId === defaultTheme.store.id;

export default function RootLayout() {
  const pathname = usePathname();
  const [theme, setTheme] = useState(local ? defaultTheme : undefined);
  useEffect(() => {
    if (typeof document === "undefined") return;
    const page = pathname === "/orders" ? "My orders" : pathname === "/checkout" ? "Checkout" : pathname === "/cart" ? "Shopping cart" :
      pathname.startsWith("/product/") ? "Product details" : "Shop";
    document.title = page + " · " + (theme?.store.name ?? "Zenmart");
  }, [theme, pathname]);
  const [failed, setFailed] = useState(false);
  const [attempt, retry] = useState(0);
  useEffect(() => {
    if (local) return;
    let active = true;
    loadStore().then(createTheme)
      .then(result => { if (active) setTheme(result); })
      .catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, [attempt]);
  if (failed) return <View style={defaultTheme.ui.content}>
    <Text accessibilityRole="alert" style={defaultTheme.ui.body}>Unable to open this store.</Text>
    <Button text="Retry" onPress={() => { setFailed(false); retry(attempt + 1); }} />
  </View>;
  if (!theme) return <ActivityIndicator accessibilityLabel="Loading store" />;
  const { colors, store } = theme;
  return (
    <ThemeContext.Provider value={theme}>
      <CartProvider key={store.id}>
        <Stack screenOptions={{
          headerTintColor: colors.accent,
          headerStyle: { backgroundColor: colors.paper },
          contentStyle: { backgroundColor: colors.background },
        }}>
          <Stack.Screen name="index" options={{ title: store.name, headerRight: () => <CartLink /> }} />
          <Stack.Screen name="product/[id]" options={{ title: "Product details", headerRight: () => <CartLink /> }} />
          <Stack.Screen name="cart" options={{ title: "Shopping cart" }} />
          <Stack.Screen name="checkout" options={{ title:"Checkout" }}/>
          <Stack.Screen name="orders" options={{ title:"My orders" }}/>
        </Stack>
      </CartProvider>
    </ThemeContext.Provider>
  );
}
