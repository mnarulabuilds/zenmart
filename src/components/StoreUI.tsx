import { Image } from "expo-image";
import { Pressable, Text } from "react-native";
import { useStoreTheme } from "@/store/theme";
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
  const { styles, ui } = useStoreTheme();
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
  const { styles } = useStoreTheme();
  return <Image source={product.image} accessible={!!product.alt} accessibilityLabel={product.alt} contentFit="cover"
    recyclingKey={product.id} style={styles.image} />;
}
