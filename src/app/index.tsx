import { useEffect, useState } from "react";
import { ActivityIndicator, FlatList, Text, View, useWindowDimensions } from "react-native";
import ProductCard from "@/components/ProductCard";
import { Button } from "@/components/StoreUI";
import { productService } from "@/services/productService";
import type { Product } from "@/types/product";
import { gridColumns } from "@/store/config";
import { useStoreTheme } from "@/store/theme";

export default function HomeScreen() {
  const { colors, store, ui } = useStoreTheme();
  const { width, fontScale } = useWindowDimensions();
  const columns = gridColumns(store, width, fontScale);
  const [products, setProducts] = useState<Product[]>();
  const [category, setCategory] = useState("");
  const [failed, setFailed] = useState(false);
  const [attempt, retry] = useState(0);

  useEffect(() => {
    let active = true;
    productService.getProducts()
      .then(data => { if (active) setProducts(data); })
      .catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, [attempt]);

  if (failed) return <View style={ui.content}>
    <Text accessibilityRole="alert" style={ui.body}>Unable to load products.</Text>
    <Button text="Retry" onPress={() => { setFailed(false); retry(attempt + 1); }} />
  </View>;
  if (!products) return <ActivityIndicator accessibilityLabel="Loading products" />;
  const choices = ["", ...new Set(products.map(p => p.category))];
  const visible = category ? products.filter(p => p.category === category) : products;

  return (
    <FlatList style={ui.page} contentContainerStyle={ui.content}
      key={columns} numColumns={columns} columnWrapperStyle={columns > 1 ? { gap: 12 } : undefined}
      data={visible} keyExtractor={item => item.id}
      ListHeaderComponent={<View style={{ gap: 16 }}>
        {store.sections.map(section => {
          if (section === "banner") return (
            <View key={section} style={[ui.panel, { backgroundColor: colors.accent, padding: 24 }]}>
              <Text accessibilityRole="header" style={[ui.title, { color: colors.paper }]}>{store.banner.title}</Text>
              <Text style={[ui.body, { color: colors.paper }]}>{store.banner.subtitle}</Text>
            </View>
          );
          if (section === "categories") return (
            <View key={section} style={ui.row}>
              {choices.map(choice => <Button key={choice} text={choice || "All"}
                selected={category === choice} outline={category !== choice}
                onPress={() => setCategory(choice)} />)}
            </View>
          );
          return <Text key={section} accessibilityRole="header" accessibilityLiveRegion="polite"
            style={ui.heading}>{category || "All products"} ({visible.length})</Text>;
        })}
      </View>}
      ListEmptyComponent={<Text style={ui.body}>No products available.</Text>}
      renderItem={({ item }) => (
        <View style={{ flex: 1 / columns }}><ProductCard product={item} /></View>
      )}
    />
  );
}
