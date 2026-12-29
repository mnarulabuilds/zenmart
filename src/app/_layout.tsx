import { Stack, router } from "expo-router";
import { CartProvider, useCart } from "@/context/CartContext";
import { colors, store } from "@/store/theme";
import { Button } from "@/components/StoreUI";

function CartLink() {
  const { totalQuantity } = useCart();
  return <Button outline text={`Cart (${totalQuantity})`} onPress={() => router.push("/cart")} />;
}

export default function RootLayout() {
  return (
    <CartProvider key={store.id}>
      <Stack screenOptions={{
        headerTintColor: colors.accent,
        headerStyle: { backgroundColor: colors.paper },
        contentStyle: { backgroundColor: colors.background },
      }}>
        <Stack.Screen name="index" options={{ title: store.name, headerRight: CartLink }} />
        <Stack.Screen name="product/[id]" options={{ title: "Product details", headerRight: CartLink }} />
        <Stack.Screen name="cart" options={{ title: "Shopping cart" }} />
      </Stack>
    </CartProvider>
  );
}
