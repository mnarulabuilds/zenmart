import { products } from "@/data/products";
import { defaultStore, type StoreConfig } from "@/store/config";
import type { Product } from "@/types/product";

const base = process.env.EXPO_PUBLIC_API_URL?.replace(/\/$/, "");
export const shopId = process.env.EXPO_PUBLIC_STORE_ID || defaultStore.id;
export const remote = Boolean(base);
const endpoint = base + "/v1/shops/" + encodeURIComponent(shopId);

async function request(path: string) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12000);
  try {
    return await fetch(endpoint + path, { signal: controller.signal });
  } finally {
    clearTimeout(timeout);
  }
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
  return config;
}

async function getProducts(): Promise<Product[]> {
  if (!remote) return products;
  const response = await request("/products");
  if (!response.ok) throw new Error("Products unavailable");
  return response.json();
}

export const productService = {
  getProducts,
  async getProductById(id: string): Promise<Product | undefined> {
    if (!remote) return products.find(product => product.id === id);
    if (!/^[A-Za-z0-9_-]+$/.test(id)) return undefined;
    const response = await request("/products/" + id);
    if (response.status === 404) return undefined;
    if (!response.ok) throw new Error("Product unavailable");
    return response.json();
  },
  async searchProducts(query: string) {
    return (await getProducts()).filter(p => p.name.toLowerCase().includes(query.toLowerCase()));
  },
  async getProductsByCategory(category: string) {
    return (await getProducts()).filter(p => p.category === category);
  },
};
