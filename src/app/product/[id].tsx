import { useEffect, useState } from "react";

import {
  View,
  Text,
  Image,
  ScrollView,
  Pressable,
  StyleSheet,
  ActivityIndicator,
} from "react-native";

import {
  useLocalSearchParams,
  useRouter,
} from "expo-router";

import { Product } from "@/types/product";
import { productService } from "@/services/productService";
import { useCart } from "@/context/CartContext";

export default function ProductDetailsScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();

  const { addItem, items } = useCart();

  const [product, setProduct] = useState<Product>();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  useEffect(() => {
    let active = true;

    setLoading(true);
    setError(false);

    productService
      .getProductById(id)
      .then((data) => {
        if (active) setProduct(data);
      })
      .catch(() => {
        if (active) setError(true);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [id]);

  if (loading) {
    return <ActivityIndicator size="large" />;
  }

  if (error) {
    return <Text>Unable to load product.</Text>;
  }

  if (!product) {
    return <Text>Product not found.</Text>;
  }

  const cartQuantity =
    items.find((item) => item.product.id === id)
      ?.quantity ?? 0;

  const unavailable = cartQuantity >= product.stock;

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <Image
        source={{ uri: product.image }}
        style={styles.image}
        resizeMode="cover"
      />

      <Text style={styles.category}>
        {product.category}
      </Text>

      <Text style={styles.title}>
        {product.name}
      </Text>

      <Text style={styles.rating}>
        ★ {product.rating}
      </Text>

      <Text style={styles.price}>
        ₹{product.price.toLocaleString("en-IN")}
      </Text>

      <Text style={styles.description}>
        {product.description}
      </Text>

      <Text style={styles.stock}>
        {product.stock > 0
          ? `${product.stock} available`
          : "Out of stock"}
      </Text>

      <Pressable
        disabled={unavailable}
        style={[
          styles.button,
          unavailable && { opacity: 0.5 },
        ]}
        onPress={() => addItem(product)}
      >
        <Text style={styles.buttonText}>
          {unavailable
            ? "Maximum quantity reached"
            : "Add to Cart"}
        </Text>
      </Pressable>

      <Pressable
        style={styles.secondaryButton}
        onPress={() => router.push("/cart")}
      >
        <Text>View Cart ({cartQuantity} of this item)</Text>
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    padding: 20,
    gap: 16,
    width: "100%",
    maxWidth: 700,
    alignSelf: "center",
  },
  image: {
    width: "100%",
    aspectRatio: 1,
    borderRadius: 16,
    backgroundColor: "#f1f5f9",
  },
  category: {
    color: "#64748b",
  },
  title: {
    fontSize: 28,
    fontWeight: "bold",
  },
  rating: {
    color: "#b45309",
  },
  price: {
    fontSize: 30,
    fontWeight: "bold",
    color: "#15803d",
  },
  description: {
    fontSize: 16,
    lineHeight: 24,
    color: "#475569",
  },
  stock: {
    color: "#15803d",
  },
  button: {
    backgroundColor: "#0f172a",
    padding: 16,
    borderRadius: 10,
    alignItems: "center",
  },
  buttonText: {
    color: "#ffffff",
    fontWeight: "bold",
  },
  secondaryButton: {
    padding: 16,
    borderWidth: 1,
    borderColor: "#cbd5e1",
    borderRadius: 10,
    alignItems: "center",
  },
});