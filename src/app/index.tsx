import ProductCard from "@/components/ProductCard";
import { productService } from "@/services/productService";
import { Product } from "@/types/product";
import { useEffect, useState } from "react";
import { useRouter } from "expo-router";
import {
  View,
  Text,
  FlatList,
  StyleSheet,
  ActivityIndicator,
  useWindowDimensions,
} from "react-native";
import { useCart } from "@/context/CartContext";
import { Pressable } from "react-native";

export default function HomeScreen() {
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const router = useRouter();
  const { width } = useWindowDimensions();
  const { totalQuantity } = useCart();

  const columns =
    width >= 1200 ? 4 :
      width >= 768 ? 3 : 2;

  useEffect(() => {
    async function loadProducts() {
      try {
        const data = await productService.getProducts();
        setProducts(data);
      } catch {
        setError("Unable to load products");
      } finally {
        setLoading(false);
      }
    }

    loadProducts();
  }, []);

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" />
      </View>
    );
  }

  if (error) {
    return (
      <View style={styles.center}>
        <Text>{error}</Text>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.logo}>ZenMart</Text>

        <Text style={styles.subtitle}>
          Everything you need, in one place.
        </Text>

        <Pressable
          onPress={() => router.push("/cart")}
          style={{
            backgroundColor: "#ffffff",
            padding: 12,
            borderRadius: 8,
            marginTop: 12,
            alignSelf: "flex-start",
          }}
        >
          <Text>🛒 Cart ({totalQuantity})</Text>
        </Pressable>
      </View>

      <FlatList
        key={columns}
        data={products}
        numColumns={columns}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.grid}
        columnWrapperStyle={styles.row}
        renderItem={({ item }) => (
          <ProductCard
            product={item}
            onPress={(product) =>
              router.push({
                pathname: "/product/[id]",
                params: { id: product.id },
              })
            }
          />
        )}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#f8fafc",
  },
  header: {
    padding: 20,
    backgroundColor: "#0f172a",
  },
  logo: {
    fontSize: 28,
    fontWeight: "bold",
    color: "#ffffff",
  },
  subtitle: {
    color: "#cbd5e1",
    marginTop: 4,
  },
  grid: {
    padding: 16,
    gap: 16,
  },
  row: {
    gap: 16,
  },
  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
});