import { products } from "@/data/products";
import { defaultStore, type StoreConfig } from "@/store/config";
import type { Product } from "@/types/product";

const base = process.env.EXPO_PUBLIC_API_URL?.replace(/\/$/, "");
function selectedShop() {
  const fallback = process.env.EXPO_PUBLIC_STORE_ID || defaultStore.id;
  if (!base || typeof document === "undefined") return fallback;
  const explicit = new URLSearchParams(window.location.search).get("shop");
  const key = "zenmart:shop:" + base;
  const id = explicit ?? sessionStorage.getItem(key) ?? fallback;
  if (/^[a-z0-9][a-z0-9-]{0,62}$/.test(id)) sessionStorage.setItem(key,id);
  return id;
}
export const shopId = selectedShop();
export const remote = Boolean(base);
export const endpoint = base + "/v1/shops/" + encodeURIComponent(shopId);

async function request(path: string) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12000);
  try {
    return await fetch(endpoint + path, { signal: controller.signal });
  } finally {
    clearTimeout(timeout);
  }
}

function media(path: string) {
  return path.startsWith("/v1/") ? base + path : path;
}

function normalize(p: Product) {
  return { ...p, image: media(p.image) };
}

export async function loadStore(): Promise<StoreConfig> {
  if (!remote) {
    if (shopId !== defaultStore.id) throw new Error("Missing API URL");
    return defaultStore;
  }
  if (!/^[a-z0-9][a-z0-9-]{0,62}$/.test(shopId)) throw new Error("Invalid store ID");
  const response = await request("");
  if (!response.ok) throw new Error("Store unavailable");
  const config = await response.json();
  if (config.id !== shopId) throw new Error("Unexpected store");
  if (config.logo) config.logo = media(config.logo);
  return config;
}

export type CatalogPage = { items: Product[]; total: number; categories: string[]; page: number; limit: number };

export const productService = {
  async catalog(page: number, q: string, category: string): Promise<CatalogPage> {
    const limit = 24;
    if (!remote) {
      const matches = products.filter(p => (!category || category === p.category) &&
        p.name.toLowerCase().includes(q.toLowerCase()));
      return { items: matches.slice((page - 1) * limit, page * limit), page, limit,
        total: matches.length, categories: [...new Set(products.map(p => p.category))] };
    }
    const response = await request("/catalog?page=" + page + "&limit=" + limit +
      "&q=" + encodeURIComponent(q) + "&category=" + encodeURIComponent(category));
    if (!response.ok) throw new Error("Catalog unavailable");
    const data: CatalogPage = await response.json();
    return { ...data, items: data.items.map(normalize) };
  },
  async getProductById(id: string): Promise<Product | undefined> {
    if (!remote) return products.find(product => product.id === id);
    if (!/^[A-Za-z0-9_-]+$/.test(id)) return undefined;
    const response = await request("/products/" + id);
    if (response.status === 404) return undefined;
    if (!response.ok) throw new Error("Product unavailable");
    return normalize(await response.json());
  },
};
