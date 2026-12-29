import { Pressable, Text } from "react-native";
import { router } from "expo-router";
import type { Product } from "@/types/product";
import { ProductImage } from "./StoreUI";
import { useStoreTheme } from "@/store/theme";

export default function ProductCard({ product }: { product: Product }) {
  const { ui, store } = useStoreTheme();
  const price = store.formatPrice(product.price);
  return (
    <Pressable accessibilityRole="link"
      accessibilityLabel={`${product.name}, ${price}, rated ${product.rating} out of 5`}
      style={({ pressed }) => [ui.panel, { flex: 1 }, pressed && ui.pressed]}
      onPress={() => router.push({ pathname: "/product/[id]", params: { id: product.id } })}>
      <ProductImage product={product} />
      <Text style={ui.body}>{product.category}</Text>
      <Text style={ui.heading}>{product.name}</Text>
      <Text style={ui.body}>★ {product.rating}</Text>
      <Text style={ui.price}>{price}</Text>
    </Pressable>
  );
}
