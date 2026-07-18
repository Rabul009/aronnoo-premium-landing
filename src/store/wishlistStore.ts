import { create } from "zustand";
import { persist } from "zustand/middleware";
import { insforge } from "../lib/insforge";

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
      fetchWishlist: async (userId) => {
        const guestIds = [...get().wishlistIds];
        try {
          const { data, error } = await insforge.database
            .from("wishlists")
            .select("product_id")
            .eq("user_id", userId);
          if (error) throw error;

          const serverIds = (data || []).map(
            (row: Record<string, unknown>) => row.product_id as string,
          );
          const candidates = [...new Set([...serverIds, ...guestIds])];
          if (candidates.length === 0) {
            set({ wishlistIds: [] });
            return { success: true, acceptedDelta: 0, quantity: 0 };
          }

          const { data: activeProducts, error: productError } = await insforge.database
            .from("products")
            .select("id")
            .eq("is_active", true)
            .in("id", candidates);
          if (productError) throw productError;
          const validIds = (activeProducts || []).map(
            (row: Record<string, unknown>) => row.id as string,
          );
          const serverIdSet = new Set(serverIds);
          const toMerge = validIds.filter((id) => !serverIdSet.has(id));
          if (toMerge.length > 0) {
            const { error: mergeError } = await insforge.database
              .from("wishlists")
              .insert(toMerge.map((productId) => ({ user_id: userId, product_id: productId })));
            if (mergeError) throw mergeError;
          }
          set({ wishlistIds: validIds });
          return {
            success: true,
            acceptedDelta: validIds.length - serverIds.length,
            quantity: validIds.length,
          };
        } catch {
          console.error("Failed to fetch or merge wishlist");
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
          if (isWished) {
            const { error } = await insforge.database
              .from("wishlists")
              .delete()
              .eq("user_id", userId)
              .eq("product_id", productId);
            if (error) throw error;
          } else {
            const { error } = await insforge.database
              .from("wishlists")
              .insert([{ user_id: userId, product_id: productId }]);
            if (error) throw error;
          }
          return {
            success: true,
            acceptedDelta: isWished ? -1 : 1,
            quantity: get().wishlistIds.length,
          };
        } catch {
          console.error("Wishlist update failed; reverting local state");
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
