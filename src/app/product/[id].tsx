import { useEffect, useState } from "react";
import { ActivityIndicator, ScrollView, Text, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { Button, ProductImage } from "@/components/StoreUI";
import { useCart, useCartDispatch } from "@/context/CartContext";
import { productService } from "@/services/productService";
import { useStoreTheme } from "@/store/theme";
import type { Product } from "@/types/product";

export default function ProductDetailsScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <Details key={id} id={id} />;
}

function Details({ id }: { id: string }) {
  const { store, ui } = useStoreTheme();
  const [product, setProduct] = useState<Product | null>();
  const [failed, setFailed] = useState(false);
  const { items } = useCart();
  const dispatch = useCartDispatch();
  useEffect(() => {
    let active = true;
    productService.getProductById(id)
      .then(data => { if (active) setProduct(data ?? null); })
      .catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, [id]);
  if (failed || product === null) return <View style={ui.content}>
    <Text accessibilityRole="alert" style={ui.body}>{failed ? "Unable to load product." : "Product not found."}</Text>
    <Button text="Browse products" onPress={() => router.replace("/")} />
  </View>;
  if (!product) return <ActivityIndicator accessibilityLabel="Loading product" />;
  const quantity = items.find(item => item.product.id === id)?.quantity ?? 0;
  const full = quantity >= product.stock;
  return (
    <ScrollView style={[ui.page, { maxWidth: 560 }]} contentContainerStyle={ui.content}>
      <ProductImage product={product} />
      <Text style={ui.body}>{product.category} · Rated {product.rating} out of 5</Text>
      <Text accessibilityRole="header" style={ui.title}>{product.name}</Text>
      <Text style={ui.price}>{store.formatPrice(product.price)}</Text>
      <Text style={ui.body}>{product.description}</Text>
      <Text accessibilityLiveRegion="polite" style={ui.body}>{product.stock} available · {quantity} in cart</Text>
      <Button text={!product.stock ? "Out of stock" : full ? "Maximum quantity reached" : "Add to cart"}
        disabled={full} onPress={() => dispatch({ type: "ADD_ITEM", product })} />
      <Button outline text="View cart" onPress={() => router.push("/cart")} />
    </ScrollView>
  );
}
