import { Pressable, Text } from "react-native";
import { router } from "expo-router";
import type { Product } from "@/types/product";
import { ProductImage } from "./StoreUI";
import { useStoreTheme } from "@/store/theme";

export default function ProductCard({ product }: { product: Product }) {
  const { ui, store } = useStoreTheme();
  const price = ((product.variants?.length ?? 0) > 1 ? "From " : "") + store.formatPrice(product.price);
  return (
    <Pressable accessibilityRole="link"
      style={({ pressed }) => [ui.panel, { flex: 1 }, pressed && ui.pressed]}
      onPress={() => router.push({ pathname: "/product/[id]", params: { id: product.id } })}>
      <ProductImage product={product} />
      <Text style={ui.body}>{product.category}</Text>
      <Text style={ui.heading}>{product.name}</Text>
      {product.rating > 0 && <Text style={ui.body}>★ {product.rating}</Text>}
      {!product.stock && <Text style={ui.body}>Sold out</Text>}
      <Text style={ui.price}>{price}</Text>
    </Pressable>
  );
}
