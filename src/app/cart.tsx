import {
  View,
  Text,
  Image,
  Pressable,
  FlatList,
  StyleSheet,
} from "react-native";

import { useRouter } from "expo-router";
import { useCart } from "@/context/CartContext";

export default function CartScreen() {
  const router = useRouter();

  const {
    items,
    totalPrice,
    totalQuantity,
    increment,
    decrement,
    removeItem,
  } = useCart();

  return (
    <View style={styles.container}>
      <Text style={styles.heading}>
        Shopping Cart ({totalQuantity})
      </Text>

      <FlatList
        data={items}
        keyExtractor={(item) => item.product.id}
        contentContainerStyle={{ gap: 12 }}
        ListEmptyComponent={
          <View style={{ gap: 20, padding: 20 }}>
            <Text>Your cart is empty.</Text>

            <Pressable onPress={() => router.push("/")}>
              <Text>Continue Shopping</Text>
            </Pressable>
          </View>
        }
        renderItem={({ item }) => (
          <View style={styles.card}>
            <Image
              source={{ uri: item.product.image }}
              style={styles.image}
            />

            <View style={styles.details}>
              <Text style={styles.name}>
                {item.product.name}
              </Text>

              <Text>
                ₹{item.product.price.toLocaleString("en-IN")}
              </Text>

              <View style={styles.controls}>
                <Pressable
                  style={styles.quantityButton}
                  onPress={() => decrement(item.product.id)}
                >
                  <Text>−</Text>
                </Pressable>

                <Text>{item.quantity}</Text>

                <Pressable
                  style={styles.quantityButton}
                  disabled={item.quantity >= item.product.stock}
                  onPress={() => increment(item.product.id)}
                >
                  <Text>+</Text>
                </Pressable>
              </View>

              <Pressable
                onPress={() => removeItem(item.product.id)}
              >
                <Text style={styles.remove}>Remove</Text>
              </Pressable>
            </View>
          </View>
        )}
      />

      <View style={styles.footer}>
        <Text style={styles.total}>
          Total: ₹{totalPrice.toLocaleString("en-IN")}
        </Text>

        <Pressable
          disabled={!items.length}
          style={[
            styles.checkout,
            !items.length && { opacity: 0.5 },
          ]}
          onPress={() => router.push("/checkout")}
        >
          <Text style={styles.checkoutText}>
            Proceed to Checkout
          </Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    padding: 16,
    gap: 16,
    backgroundColor: "#f8fafc",
  },
  heading: {
    fontSize: 24,
    fontWeight: "bold",
  },
  card: {
    flexDirection: "row",
    padding: 12,
    gap: 16,
    backgroundColor: "#ffffff",
    borderRadius: 12,
  },
  image: {
    width: 100,
    height: 100,
    borderRadius: 8,
  },
  details: {
    flex: 1,
    gap: 8,
  },
  name: {
    fontSize: 16,
    fontWeight: "600",
  },
  controls: {
    flexDirection: "row",
    alignItems: "center",
    gap: 16,
  },
  quantityButton: {
    backgroundColor: "#e2e8f0",
    padding: 10,
    borderRadius: 6,
  },
  remove: {
    color: "#dc2626",
  },
  footer: {
    paddingVertical: 16,
    gap: 16,
  },
  total: {
    fontSize: 24,
    fontWeight: "bold",
  },
  checkout: {
    backgroundColor: "#15803d",
    padding: 16,
    borderRadius: 10,
    alignItems: "center",
  },
  checkoutText: {
    color: "#ffffff",
    fontWeight: "bold",
  },
});