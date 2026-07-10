import { create } from "zustand";
import { persist } from "zustand/middleware";
import { CartItem, Product } from "../types";

interface CartState {
  items: CartItem[];
  addItem: (product: Product, quantity?: number) => void;
  removeItem: (productId: string) => void;
  updateQuantity: (productId: string, quantity: number) => void;
  clearCart: () => void;
  totalItems: () => number;
  totalAmount: () => number;
}

export const useCartStore = create<CartState>()(
  persist(
    (set, get) => ({
      items: [],
      addItem: (product, quantity = 1) => {
        if (quantity < 1) return;
        if ((product.stock ?? Infinity) === 0) return;
        set((state) => {
          const existing = state.items.find((item) => item.product.id === product.id);
          if (existing) {
            const newQuantity = Math.min(existing.quantity + quantity, product.stock ?? Infinity);
            return {
              items: state.items.map((item) =>
                item.product.id === product.id ? { ...item, quantity: newQuantity } : item,
              ),
            };
          }
          const initialQuantity = Math.min(quantity, product.stock ?? Infinity);
          return { items: [...state.items, { product, quantity: initialQuantity }] };
        });
      },
      removeItem: (productId) => {
        set((state) => ({
          items: state.items.filter((item) => item.product.id !== productId),
        }));
      },
      updateQuantity: (productId, quantity) => {
        if (quantity < 1) return;
        set((state) => ({
          items: state.items.map((item) => {
            if (item.product.id === productId) {
              const maxQty = item.product.stock ?? Infinity;
              return { ...item, quantity: Math.min(quantity, maxQty) };
            }
            return item;
          }),
        }));
      },
      clearCart: () => set({ items: [] }),
      totalItems: () => {
        return get().items.reduce((total, item) => total + item.quantity, 0);
      },
      totalAmount: () => {
        const total = get().items.reduce((total, item) => total + item.product.price * item.quantity, 0);
        return Math.round(total * 100) / 100;
      },
    }),
    {
      name: "aronnoo-cart-storage",
    },
  ),
);
