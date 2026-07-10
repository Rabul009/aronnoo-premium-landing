import { create } from "zustand";
import { insforge } from "../lib/insforge";

interface WishlistState {
  wishlistIds: string[]; // Store just the product IDs for quick lookups
  setWishlist: (ids: string[]) => void;
  toggleWishlist: (productId: string, userId?: string) => Promise<void>;
  fetchWishlist: (userId: string) => Promise<void>;
}

export const useWishlistStore = create<WishlistState>((set, get) => ({
  wishlistIds: [],
  setWishlist: (ids) => set({ wishlistIds: ids }),
  fetchWishlist: async (userId) => {
    try {
      const { data, error } = await insforge.database
        .from("wishlists")
        .select("product_id")
        .eq("user_id", userId);
      if (error) throw error;
      set({
        wishlistIds: (data || []).map((d: Record<string, unknown>) => d.product_id as string),
      });
    } catch (err) {
      console.error("Failed to fetch wishlist", err);
    }
  },
  toggleWishlist: async (productId, userId) => {
    if (!userId) {
      // If not logged in, we could just store in local state, but for now we'll alert or ignore
      // Let's allow local-only wishlist if no user is provided
      set((state) => {
        const exists = state.wishlistIds.includes(productId);
        return {
          wishlistIds: exists
            ? state.wishlistIds.filter((id) => id !== productId)
            : [...state.wishlistIds, productId],
        };
      });
      return;
    }

    const currentState = get().wishlistIds;
    const isWished = currentState.includes(productId);

    // Optimistic Update
    set({
      wishlistIds: isWished
        ? currentState.filter((id) => id !== productId)
        : [...currentState, productId],
    });

    try {
      if (isWished) {
        // Remove from DB
        const { error } = await insforge.database
          .from("wishlists")
          .delete()
          .match({ user_id: userId, product_id: productId });
        if (error) throw error;
      } else {
        // Add to DB
        const { error } = await insforge.database
          .from("wishlists")
          .insert([{ user_id: userId, product_id: productId }]);
        if (error) throw error;
      }
    } catch (err) {
      console.error("Wishlist toggle failed, reverting...", err);
      // Revert optimistic update
      set({ wishlistIds: currentState });
    }
  },
}));
