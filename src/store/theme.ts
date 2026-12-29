import { StyleSheet } from "react-native";
import { createStore, defaultStore } from "./config";

// Swap this preset to brand the entire storefront.
export const store = createStore(defaultStore);
export const colors = {
  accent: store.accent, paper: "#ffffff", background: "#f3f5f4",
  ink: "#142723", muted: "#455c56", line: "#dbe3df",
};
export const ui = StyleSheet.create({
  page: { width: "100%", maxWidth: 1240, alignSelf: "center", flex: 1 },
  content: { padding: 16, gap: 16, paddingBottom: 48 },
  panel: { backgroundColor: colors.paper, borderRadius: store.radius, padding: 16, gap: 8 },
  title: { fontSize: 26, fontWeight: "700", color: colors.ink },
  heading: { fontSize: 18, fontWeight: "700", color: colors.ink },
  body: { fontSize: 16, color: colors.muted },
  price: { fontSize: 18, fontWeight: "700", color: colors.accent },
  row: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 },
  pressed: { opacity: 0.8 },
});
