import { remote } from "@/services/productService";
import { FlatList, Text, View } from "react-native";
import { router } from "expo-router";
import { Button, ProductImage } from "@/components/StoreUI";
import { useCart, useCartDispatch } from "@/context/CartContext";
import { useStoreTheme } from "@/store/theme";

export default function CartScreen() {
  const { store, ui } = useStoreTheme();
  const { items, totalPrice, totalQuantity, notice } = useCart();
  const dispatch = useCartDispatch();
  return (
    <FlatList style={[ui.page, { maxWidth: 720 }]} contentContainerStyle={ui.content}
      data={items} keyExtractor={item => item.product.id}
      ListHeaderComponent={notice ? <Text accessibilityRole="alert" style={ui.body}>{notice}</Text> : undefined}
      ListEmptyComponent={<View style={ui.panel}>
        <Text style={ui.heading} accessibilityLiveRegion="polite">Your cart is empty.</Text>
        <Button text="Browse products" onPress={() => router.dismissTo("/")} />
      </View>}
      renderItem={({ item: { product, quantity } }) => (
        <View style={ui.panel}>
          <View style={ui.row}>
            <View style={{ width: 72 }}><ProductImage product={product} /></View>
            <View style={{ flex: 1 }}>
              <Text style={ui.heading}>{product.name}</Text>
              <Text style={ui.price}>{store.formatPrice(product.price * quantity)}</Text>
            </View>
          </View>
          <View style={ui.row}>
            <Button outline text="−" disabled={quantity === 1} label={`Decrease quantity of ${product.name}`}
              onPress={() => dispatch({ type: "DECREMENT", id: product.id })} />
            <Text accessibilityLiveRegion="polite" style={ui.heading}>Qty {quantity}</Text>
            <Button outline text="+" disabled={quantity >= product.stock} label={`Increase quantity of ${product.name}`}
              onPress={() => dispatch({ type: "INCREMENT", id: product.id })} />
            <Button outline text="Remove" label={`Remove ${product.name}`}
              onPress={() => dispatch({ type: "REMOVE_ITEM", id: product.id })} />
          </View>
        </View>
      )}
      ListFooterComponent={items.length ? <View style={ui.panel}>
        <Text style={ui.heading} accessibilityLiveRegion="polite">Subtotal ({totalQuantity}) · {store.formatPrice(totalPrice)}</Text>
        {remote ? <Button text="Checkout" onPress={()=>router.push("/checkout")} /> :
          <Text style={ui.body}>This is a demo catalog. Connect the store API to enable checkout.</Text>}
        <Button text="Continue shopping" onPress={() => router.dismissTo("/")} />
      </View> : undefined}
    />
  );
}
