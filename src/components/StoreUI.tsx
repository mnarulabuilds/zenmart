import { Image } from "expo-image";
import { Pressable, Text, StyleSheet } from "react-native";
import { colors, store, ui } from "@/store/theme";
import type { Product } from "@/types/product";

type ButtonProps = {
  text: string;
  label?: string;
  disabled?: boolean;
  selected?: boolean;
  outline?: boolean;
  onPress: () => void;
};

export function Button({ text, label, disabled, selected, outline, onPress }: ButtonProps) {
  const light = outline || disabled;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label ?? text}
      accessibilityState={{ disabled: !!disabled, selected }}
      disabled={disabled} onPress={onPress}
      style={({ pressed }) => [styles.button, light && styles.light, pressed && ui.pressed]}>
      <Text style={[styles.caption, light && ui.price]}>{text}</Text>
    </Pressable>
  );
}

export function ProductImage({ product }: { product: Product }) {
  return <Image source={product.image} accessible={false} contentFit="cover"
    recyclingKey={product.id} style={styles.image} />;
}

const styles = StyleSheet.create({
  image: { width: "100%", aspectRatio: 1, backgroundColor: colors.line, borderRadius: store.radius },
  button: {
    backgroundColor: colors.accent, borderRadius: store.radius, borderWidth: 1,
    borderColor: colors.accent, minHeight: 48, minWidth: 48, padding: 10,
    justifyContent: "center", alignItems: "center", maxWidth: "100%",
  },
  light: { backgroundColor: colors.paper },
  caption: { color: colors.paper, fontSize: 18, fontWeight: "700" },
});
