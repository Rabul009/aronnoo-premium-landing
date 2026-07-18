import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useWishlistStore } from "../store/wishlistStore";
import { insforge } from "../lib/insforge";
import { Product } from "../types";
import { ProductCard } from "../components/ProductCard";
import { useAuth } from "../lib/auth";

export const Route = createFileRoute("/wishlist")({
  head: () => ({
    meta: [
      { title: "Your Wishlist | Aronnoo Store" },
      { name: "robots", content: "noindex, nofollow, noarchive" },
    ],
  }),
  component: WishlistPage,
});

function WishlistPage() {
  const { wishlistIds } = useWishlistStore();
  const { user } = useAuth();
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    async function fetchWishedProducts() {
      if (wishlistIds.length === 0) {
        setProducts([]);
        return;
      }
      setLoading(true);
      try {
        const { data, error } = await insforge.database
          .from("products")
          .select("id,name,price,compare_price,category,image_url,images,badge,stock,is_active")
          .neq("is_active", false)
          .in("id", wishlistIds);

        if (error) throw error;
        setProducts(data || []);
      } catch (err) {
        console.error("Failed to fetch wishlist products");
      } finally {
        setLoading(false);
      }
    }

    fetchWishedProducts();
  }, [wishlistIds]);

  return (
    <div className="bg-cream min-h-screen pb-20">
      <div className="bg-cocoa-deep text-cream py-12 sm:py-16 px-4 text-center">
        <h1 className="font-display text-4xl sm:text-5xl">Your Wishlist</h1>
        <p className="mt-4 text-cream/70 max-w-lg mx-auto">
          {wishlistIds.length > 0
            ? "Items you've loved and saved for later."
            : "You haven't saved any items yet."}
        </p>
      </div>

      <div className="mx-auto max-w-7xl px-4 py-10 sm:py-16 lg:px-8">
        {!user && wishlistIds.length > 0 && (
          <div className="mb-8 rounded-xl bg-gold/10 p-4 text-sm text-cocoa-deep text-center">
            Sign in to save your wishlist across devices!
          </div>
        )}

        {wishlistIds.length === 0 ? (
          <div className="text-center py-20">
            <h2 className="text-2xl font-display text-ink mb-6">Your wishlist is empty</h2>
            <Link
              to="/shop"
              search={{ category: undefined, q: undefined }}
              className="inline-block rounded-full bg-gold px-8 py-4 text-sm font-semibold text-cocoa-deep transition hover:bg-gold-soft"
            >
              Discover Products
            </Link>
          </div>
        ) : loading ? (
          <div className="grid grid-cols-2 gap-3 sm:gap-6 lg:grid-cols-4">
            {[...Array(wishlistIds.length)].map((_, i) => (
              <div key={i} className="aspect-[4/5] rounded-2xl bg-border/40 animate-pulse" />
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-3 sm:gap-6 lg:grid-cols-4">
            {products.map((product) => (
              <ProductCard key={product.id} product={product} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
