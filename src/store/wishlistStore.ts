import { create } from "zustand";
import { persist } from "zustand/middleware";
import { clientLogger } from "../lib/logger";
import { syncWishlist, toggleWishlist as toggleServerWishlist } from "../lib/wishlist.server";

export type WishlistMutationResult = {
  success: boolean;
  acceptedDelta: number;
  quantity: number;
  reason?: "invalid_product" | "not_found" | "request_failed";
};

interface WishlistState {
  wishlistIds: string[]; // Store just the product IDs for quick lookups
  setWishlist: (ids: string[]) => void;
  toggleWishlist: (productId: string, userId?: string) => Promise<WishlistMutationResult>;
  fetchWishlist: (userId: string) => Promise<WishlistMutationResult>;
  removeInvalidIds: (validIds: string[]) => void;
}

export const useWishlistStore = create<WishlistState>()(
  persist(
    (set, get) => ({
      wishlistIds: [],
      setWishlist: (ids) => set({ wishlistIds: [...new Set(ids)] }),
      removeInvalidIds: (validIds) => {
        const valid = new Set(validIds);
        set((state) => ({ wishlistIds: state.wishlistIds.filter((id) => valid.has(id)) }));
      },
      fetchWishlist: async (_userId) => {
        const guestIds = [...get().wishlistIds];
        try {
          const result = await syncWishlist({ data: { guestProductIds: guestIds } });
          if (!result.success) throw new Error(result.error);
          const productIds = result.productIds || [];
          set({ wishlistIds: productIds });
          return {
            success: true,
            acceptedDelta: result.acceptedDelta,
            quantity: result.quantity,
          };
        } catch {
          clientLogger.error("wishlist.fetch_merge_failed");
          return {
            success: false,
            acceptedDelta: 0,
            quantity: get().wishlistIds.length,
            reason: "request_failed",
          };
        }
      },
      toggleWishlist: async (productId, userId) => {
        if (!productId) {
          return {
            success: false,
            acceptedDelta: 0,
            quantity: get().wishlistIds.length,
            reason: "invalid_product",
          };
        }
        if (!userId) {
          const exists = get().wishlistIds.includes(productId);
          set((state) => ({
            wishlistIds: exists
              ? state.wishlistIds.filter((id) => id !== productId)
              : [...state.wishlistIds, productId],
          }));
          return {
            success: true,
            acceptedDelta: exists ? -1 : 1,
            quantity: get().wishlistIds.length,
          };
        }

        const currentState = get().wishlistIds;
        const isWished = currentState.includes(productId);

        set({
          wishlistIds: isWished
            ? currentState.filter((id) => id !== productId)
            : [...currentState, productId],
        });

        try {
          const result = await toggleServerWishlist({ data: { productId } });
          if (!result.success) throw new Error(result.error);
          return {
            success: true,
            acceptedDelta: result.acceptedDelta,
            quantity: result.quantity,
          };
        } catch {
          clientLogger.error("wishlist.mutation_failed");
          set({ wishlistIds: currentState });
          return {
            success: false,
            acceptedDelta: 0,
            quantity: currentState.length,
            reason: "request_failed",
          };
        }
      },
    }),
    {
      name: "aronnoo-wishlist-storage",
      partialize: (state) => ({ wishlistIds: state.wishlistIds }),
    },
  ),
);
