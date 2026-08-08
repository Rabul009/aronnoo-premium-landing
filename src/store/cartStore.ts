import { create } from "zustand";
import { persist } from "zustand/middleware";
import { CartItem, Product } from "../types";

export type CartMutationResult = {
  success: boolean;
  acceptedDelta: number;
  quantity: number;
  reason?: "inactive" | "invalid_quantity" | "not_found" | "out_of_stock" | "stock_limit";
};

export type CartReconciliationResult = {
  removed: Array<{ productId: string; name: string; reason: "unavailable" | "out_of_stock" }>;
  adjusted: Array<{ productId: string; name: string; from: number; to: number }>;
};

interface CartState {
  items: CartItem[];
  hasHydrated: boolean;
  setHasHydrated: (value: boolean) => void;
  addItem: (product: Product, quantity?: number) => CartMutationResult;
  removeItem: (productId: string) => CartMutationResult;
  updateQuantity: (productId: string, quantity: number) => CartMutationResult;
  reconcileCatalog: (products: Product[]) => CartReconciliationResult;
  clearCart: () => void;
  totalItems: () => number;
  totalAmount: () => number;
}

export const useCartStore = create<CartState>()(
  persist(
    (set, get) => ({
      items: [],
      hasHydrated: false,
      setHasHydrated: (value) => set({ hasHydrated: value }),
      addItem: (product, quantity = 1) => {
        const current = get().items.find((item) => item.product.id === product.id)?.quantity ?? 0;
        if (!Number.isInteger(quantity) || quantity < 1) {
          return {
            success: false,
            acceptedDelta: 0,
            quantity: current,
            reason: "invalid_quantity",
          };
        }
        if (product.is_active === false) {
          return { success: false, acceptedDelta: 0, quantity: current, reason: "inactive" };
        }

        const stock = Math.max(0, Math.floor(product.stock ?? Number.MAX_SAFE_INTEGER));
        if (stock === 0) {
          return { success: false, acceptedDelta: 0, quantity: current, reason: "out_of_stock" };
        }

        const nextQuantity = Math.min(current + quantity, stock);
        const acceptedDelta = nextQuantity - current;
        if (acceptedDelta === 0) {
          return { success: false, acceptedDelta: 0, quantity: current, reason: "stock_limit" };
        }

        set((state) => {
          const existing = state.items.some((item) => item.product.id === product.id);
          return {
            items: existing
              ? state.items.map((item) =>
                  item.product.id === product.id
                    ? { product: { ...item.product, ...product }, quantity: nextQuantity }
                    : item,
                )
              : [...state.items, { product, quantity: nextQuantity }],
          };
        });
        return {
          success: true,
          acceptedDelta,
          quantity: nextQuantity,
          reason: acceptedDelta < quantity ? "stock_limit" : undefined,
        };
      },
      removeItem: (productId) => {
        const existing = get().items.find((item) => item.product.id === productId);
        if (!existing) {
          return { success: false, acceptedDelta: 0, quantity: 0, reason: "not_found" };
        }
        set((state) => ({
          items: state.items.filter((item) => item.product.id !== productId),
        }));
        return { success: true, acceptedDelta: -existing.quantity, quantity: 0 };
      },
      updateQuantity: (productId, quantity) => {
        const existing = get().items.find((item) => item.product.id === productId);
        if (!existing) {
          return { success: false, acceptedDelta: 0, quantity: 0, reason: "not_found" };
        }
        if (!Number.isInteger(quantity) || quantity < 1) {
          return {
            success: false,
            acceptedDelta: 0,
            quantity: existing.quantity,
            reason: "invalid_quantity",
          };
        }
        const stock = Math.max(0, Math.floor(existing.product.stock ?? Number.MAX_SAFE_INTEGER));
        if (stock === 0) {
          return {
            success: false,
            acceptedDelta: 0,
            quantity: existing.quantity,
            reason: "out_of_stock",
          };
        }
        const nextQuantity = Math.min(quantity, stock);
        set((state) => ({
          items: state.items.map((item) =>
            item.product.id === productId ? { ...item, quantity: nextQuantity } : item,
          ),
        }));
        return {
          success: true,
          acceptedDelta: nextQuantity - existing.quantity,
          quantity: nextQuantity,
          reason: nextQuantity < quantity ? "stock_limit" : undefined,
        };
      },
      reconcileCatalog: (products) => {
        const byId = new Map(products.map((product) => [product.id, product]));
        const removed: CartReconciliationResult["removed"] = [];
        const adjusted: CartReconciliationResult["adjusted"] = [];
        const items: CartItem[] = [];

        for (const item of get().items) {
          const current = byId.get(item.product.id);
          if (!current || current.is_active === false) {
            removed.push({
              productId: item.product.id,
              name: item.product.name,
              reason: "unavailable",
            });
            continue;
          }
          const stock = Math.max(0, Math.floor(current.stock ?? 0));
          if (stock === 0) {
            removed.push({
              productId: item.product.id,
              name: item.product.name,
              reason: "out_of_stock",
            });
            continue;
          }
          const nextQuantity = Math.min(item.quantity, stock);
          if (nextQuantity !== item.quantity) {
            adjusted.push({
              productId: item.product.id,
              name: current.name,
              from: item.quantity,
              to: nextQuantity,
            });
          }
          items.push({ product: current, quantity: nextQuantity });
        }

        set({ items });
        return { removed, adjusted };
      },
      clearCart: () => set({ items: [] }),
      totalItems: () => {
        return get().items.reduce((total, item) => total + item.quantity, 0);
      },
      totalAmount: () => {
        const total = get().items.reduce(
          (total, item) => total + item.product.price * item.quantity,
          0,
        );
        return Math.round(total * 100) / 100;
      },
    }),
    {
      name: "aronnoo-cart-storage",
      skipHydration: true,
      partialize: (state) => ({ items: state.items }),
      onRehydrateStorage: () => (state) => state?.setHasHydrated(true),
    },
  ),
);
