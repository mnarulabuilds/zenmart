import { createContext, useContext } from "react";
import { Platform, StyleSheet } from "react-native";
import { createStore, defaultStore, type StoreConfig } from "./config";

export function createTheme(config: StoreConfig) {
  const store = createStore(config);
  const fontFamily = store.font === "serif" ? Platform.select({ ios: "Georgia", default: "serif" }) :
    store.font === "mono" ? Platform.select({ ios: "Menlo", default: "monospace" }) : undefined;
  const colors = {
    accent: store.accent, paper: "#ffffff", background: "#f3f5f4",
    ink: "#142723", muted: "#455c56", line: "#dbe3df",
  };
  const ui = StyleSheet.create({
    page: { width: "100%", maxWidth: 1240, alignSelf: "center", flex: 1 },
    content: { padding: 16, gap: 16, paddingBottom: 48 },
    panel: { backgroundColor: colors.paper, borderRadius: store.radius, padding: 16, gap: 8 },
    title: { fontFamily, fontSize: 26, fontWeight: "700", color: colors.ink },
    heading: { fontFamily, fontSize: 18, fontWeight: "700", color: colors.ink },
    body: { fontFamily, fontSize: 16, color: colors.muted },
    price: { fontFamily, fontSize: 18, fontWeight: "700", color: colors.accent },
    row: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 },
    pressed: { opacity: 0.8 },
  });
  const styles = StyleSheet.create({
    image: { width: "100%", aspectRatio: 1, backgroundColor: colors.line, borderRadius: store.radius },
    button: {
      backgroundColor: colors.accent, borderRadius: store.radius, borderWidth: 1,
      borderColor: colors.accent, minHeight: 48, minWidth: 48, padding: 10,
      justifyContent: "center", alignItems: "center", maxWidth: "100%",
    },
    light: { backgroundColor: colors.paper },
    caption: { fontFamily, color: colors.paper, fontSize: 18, fontWeight: "700" },
  });
  return { store, colors, ui, styles };
}

export const defaultTheme = createTheme(defaultStore);
export const ThemeContext = createContext(defaultTheme);
export function useStoreTheme() {
  return useContext(ThemeContext);
}
