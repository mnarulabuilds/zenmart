import { Product } from "@/types/product";
import {
  View,
  Text,
  Image,
  Pressable,
  StyleSheet,
} from "react-native";

interface ProductCardProps {
  product: Product;
  onPress: (product: Product) => void;
}

export default function ProductCard({
  product,
  onPress,
}: ProductCardProps) {
  return (
    <Pressable
      style={styles.card}
      onPress={() => onPress(product)}
    >
      <Image
        source={{ uri: product.image }}
        style={styles.image}
        resizeMode="cover"
      />

      <View style={styles.content}>
        <Text style={styles.category}>
          {product.category}
        </Text>

        <Text style={styles.name}>
          {product.name}
        </Text>

        <Text style={styles.rating}>
          ★ {product.rating}
        </Text>

        <Text style={styles.price}>
          ₹{product.price.toLocaleString("en-IN")}
        </Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    flex: 1,
    backgroundColor: "#ffffff",
    borderRadius: 12,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: "#e5e7eb",
  },
  image: {
    width: "100%",
    aspectRatio: 1,
    backgroundColor: "#f3f4f6",
  },
  content: {
    padding: 12,
    gap: 6,
  },
  category: {
    color: "#64748b",
    fontSize: 12,
  },
  name: {
    fontSize: 16,
    fontWeight: "600",
  },
  rating: {
    color: "#b45309",
    fontSize: 14,
  },
  price: {
    fontSize: 20,
    fontWeight: "bold",
    color: "#15803d",
  },
});