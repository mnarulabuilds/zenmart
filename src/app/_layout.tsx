import { Stack } from "expo-router";
import { CartProvider } from "@/context/CartContext";

export default function RootLayout() {
  return (
    <CartProvider>
      <Stack>
        <Stack.Screen
          name="index"
          options={{ title: "ZenMart" }}
        />

        <Stack.Screen
          name="product/[id]"
          options={{ title: "Product Details" }}
        />

        <Stack.Screen
          name="cart"
          options={{ title: "Shopping Cart" }}
        />
      </Stack>
    </CartProvider>
  );
}