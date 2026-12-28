import { products } from "@/data/products";

export const productService = {
  async getProducts() {
    return products;
  },

  async getProductById(id: string) {
    return products.find((product) => product.id === id);
  },

  async searchProducts(query: string) {
    return products.filter((product) =>
      product.name.toLowerCase().includes(query.toLowerCase())
    );
  },

  async getProductsByCategory(category: string) {
    return products.filter(
      (product) => product.category === category
    );
  },
};