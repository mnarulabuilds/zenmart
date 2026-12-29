export type Section = "banner" | "categories" | "catalog";

export interface StoreConfig {
  id: string;
  name: string;
  locale: string;
  currency: string;
  accent: string;
  logo?: string;
  font?: "system" | "serif" | "mono";
  radius: number;
  banner: { title: string; subtitle: string };
  sections: Section[];
  columns: [number, number, number];
}

export const defaultStore: StoreConfig = {
  id: "sportszone",
  name: "SportsZone",
  locale: "en-IN",
  currency: "INR",
  accent: "#0d521e",
  radius: 16,
  banner: { title: "Fitness and Sports", subtitle: "Explore fitness , health and sports accessories." },
  sections: ["banner", "categories", "catalog"],
  columns: [2, 3, 4],
};

export function contrastOnWhite(hex: string) {
  if (!/^#[0-9a-f]{6}$/i.test(hex)) return 0;
  const [r, g, b] = [1, 3, 5].map(i => {
    const v = parseInt(hex.slice(i, i + 2), 16) / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 1.05 / (0.2126 * r + 0.7152 * g + 0.0722 * b + 0.05);
}

export function createStore(config: StoreConfig) {
  const sections = [...new Set(config.sections)];
  if (!config.id.trim() || !config.name.trim() || sections.at(-1) !== "catalog" ||
      sections.some(s => !["banner", "categories", "catalog"].includes(s)) ||
      config.columns.length !== 3 || config.columns.some(n => !Number.isInteger(n) || n < 1 || n > 6) ||
      !Number.isInteger(config.radius) || config.radius < 0 || config.radius > 32 ||
      contrastOnWhite(config.accent) < 4.5) {
    throw new Error("Invalid store identity, layout or accent contrast");
  }
  const money = new Intl.NumberFormat(config.locale, {
    style: "currency", currency: config.currency, minimumFractionDigits: 0,
  });
  return { ...config, sections, formatPrice: money.format };
}

export function gridColumns(store: StoreConfig, width: number, fontScale: number) {
  const requested = store.columns[width >= 1200 ? 2 : width >= 768 ? 1 : 0];
  return Math.max(1, Math.min(requested, Math.floor((width - 20) / (160 * Math.max(1, fontScale)))));
}
