import type { Product } from "@/types/product";

export const products: Product[] = [
  {
    id: "1",
    name: "Wireless Headphones",
    description: "Wireless headphones with noise cancellation.",
    price: 2499,
    image: "https://picsum.photos/seed/headphones/400/400",
    category: "Electronics",
    rating: 4.5,
    stock: 20,
  },
  {
    id: "2",
    name: "Smart Watch",
    description: "Smartwatch with activity tracking.",
    price: 3999,
    image: "https://picsum.photos/seed/watch/400/400",
    category: "Electronics",
    rating: 4.3,
    stock: 15,
  },
  {
    id: "3",
    name: "Running Shoes",
    description: "Comfortable everyday running shoes.",
    price: 1999,
    image: "https://picsum.photos/seed/shoes/400/400",
    category: "Fashion",
    rating: 4.7,
    stock: 30,
  },
  {
    id: "4",
    name: "Travel Backpack",
    description: "Spacious backpack for everyday travel.",
    price: 1499,
    image: "https://picsum.photos/seed/bag/400/400",
    category: "Accessories",
    rating: 4.4,
    stock: 25,
  },
];
