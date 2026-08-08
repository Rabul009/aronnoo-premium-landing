import { Link } from "@tanstack/react-router";
import { Heart, Loader2, ShoppingCart } from "lucide-react";
import { memo, useState } from "react";
import { Product } from "../types";
import { useWishlistStore } from "../store/wishlistStore";
import { useCartStore } from "../store/cartStore";
import { useAuth } from "../lib/auth";
import { getPrimaryImage } from "../lib/imageUtils";
import { trackEvent } from "../lib/tracking";
import { toast } from "sonner";
import { ResponsiveProductImage } from "./ResponsiveProductImage";

const FALLBACK_IMAGE = "/assets/p-handbag.webp";

function ProductCardComponent({ product }: { product: Product }) {
  const { user } = useAuth();
  const isWished = useWishlistStore((state) => state.wishlistIds.includes(product.id));
  const toggleWishlist = useWishlistStore((state) => state.toggleWishlist);
  const addItem = useCartStore((state) => state.addItem);
  const [wishlistPending, setWishlistPending] = useState(false);

  const imageUrl = getPrimaryImage(product);
  const hasVerifiedSale =
    product.compare_price != null && Number(product.compare_price) > Number(product.price);

  async function handleWishlist(event: React.MouseEvent<HTMLButtonElement>) {
    event.preventDefault();
    event.stopPropagation();
    if (wishlistPending) return;
    setWishlistPending(true);
    try {
      const result = await toggleWishlist(product.id, user?.id);
      if (!result.success) {
        toast.error("Wishlist could not be updated.");
        return;
      }
      toast.success(result.acceptedDelta > 0 ? "Added to wishlist" : "Removed from wishlist");
    } finally {
      setWishlistPending(false);
    }
  }

  function handleAddToCart(event: React.MouseEvent<HTMLButtonElement>) {
    event.preventDefault();
    event.stopPropagation();
    const result = addItem(product);
    if (!result.success || result.acceptedDelta <= 0) {
      toast.error(
        result.reason === "stock_limit"
          ? "All available stock is already in your cart."
          : "This product could not be added.",
      );
      return;
    }
    void trackEvent({
      eventName: "AddToCart",
      payload: {
        content_ids: [product.id],
        contents: [{ id: product.id, quantity: result.acceptedDelta }],
        content_name: product.name,
        content_category: product.category,
        content_type: "product",
        value: Number(product.price) * result.acceptedDelta,
        currency: "BDT",
      },
    });
    toast.success("Added to cart", { description: product.name });
  }

  return (
    <div className="group relative flex flex-col justify-between overflow-hidden rounded-2xl sm:rounded-3xl bg-white transition-all duration-300 hover:shadow-xl hover:shadow-cocoa/5 border border-border/50 hover:border-gold/30">
      <button
        onClick={handleWishlist}
        disabled={wishlistPending}
        className="absolute right-2 top-2 sm:right-4 sm:top-4 z-20 grid h-11 w-11 place-items-center rounded-full bg-white/90 text-mute shadow-sm backdrop-blur transition-all duration-300 hover:scale-105 active:scale-95"
        aria-label={isWished ? "Remove from wishlist" : "Add to wishlist"}
        aria-pressed={isWished}
      >
        {wishlistPending ? (
          <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin" />
        ) : (
          <Heart
            className={`h-3.5 w-3.5 sm:h-4 sm:w-4 transition-colors ${isWished ? "fill-gold text-gold" : "hover:text-cocoa"}`}
          />
        )}
      </button>

      {/* Product Image Area */}
      <div className="relative aspect-[4/5] overflow-hidden bg-cream/30 p-1 sm:p-2">
        <Link
          to={`/product/$id`}
          params={{ id: product.id }}
          className="block h-full w-full overflow-hidden rounded-xl sm:rounded-2xl focus-visible:outline-offset-[-3px]"
        >
          {imageUrl ? (
            <ResponsiveProductImage
              src={imageUrl}
              alt={product.name}
              fallbackSrc={FALLBACK_IMAGE}
              className="h-full w-full object-cover transition duration-700 group-hover:scale-110"
            />
          ) : (
            <div className="h-full w-full flex items-center justify-center text-mute text-sm bg-cream/50">
              No Image
            </div>
          )}
          {hasVerifiedSale && (
            <span className="absolute left-2 top-2 sm:left-4 sm:top-4 z-10 rounded-full bg-gold px-2 py-1 sm:px-3 sm:py-1.5 text-[8px] sm:text-[10px] font-bold uppercase tracking-wider text-cocoa-deep shadow-sm">
              Sale
            </span>
          )}

          {/* Subtle gradient overlay at bottom for better contrast if image is light */}
          <div className="absolute inset-x-0 bottom-0 h-1/3 bg-gradient-to-t from-black/10 to-transparent pointer-events-none" />
        </Link>
      </div>

      {/* Product Info */}
      <div className="p-3 sm:p-5 flex flex-col flex-1">
        <div className="flex items-center justify-between mb-1 sm:mb-2">
          <Link
            to={`/product/$id`}
            params={{ id: product.id }}
            className="inline-flex min-h-11 min-w-11 max-w-full items-center text-[10px] sm:text-[11px] font-semibold uppercase tracking-[0.14em] text-mute hover:text-gold transition-colors truncate pr-1"
          >
            {product.category || "Uncategorized"}
          </Link>
        </div>

        <Link
          to={`/product/$id`}
          params={{ id: product.id }}
          className="mb-1 sm:mb-2 font-display text-[15px] sm:text-lg lg:text-xl text-ink hover:text-gold transition-colors line-clamp-2 min-h-[44px] sm:min-h-[48px] lg:min-h-[56px] leading-tight sm:leading-normal"
        >
          {product.name}
        </Link>

        <div className="flex flex-col mt-auto pt-2 sm:pt-4 gap-2 sm:gap-4">
          <div className="flex items-center gap-1.5 sm:gap-2 font-semibold flex-wrap">
            <span className="text-cocoa text-base sm:text-xl tracking-tight">
              ৳{Number(product.price).toFixed(2)}
            </span>
            {product.compare_price && (
              <span className="text-xs sm:text-sm text-mute line-through font-medium">
                ৳{Number(product.compare_price).toFixed(2)}
              </span>
            )}
          </div>

          {/* Add to Cart Button positioned below the price, clean and accessible on all screens */}
          <button
            onClick={handleAddToCart}
            disabled={product.stock === 0}
            className={`min-h-11 w-full text-xs sm:text-sm font-semibold rounded-lg sm:rounded-xl flex items-center justify-center gap-1.5 sm:gap-2 transition-all duration-300 group/btn ${
              product.stock === 0
                ? "bg-slate-100 text-mute cursor-not-allowed"
                : "bg-cream text-cocoa-deep hover:bg-cocoa hover:text-cream active:scale-95 border border-cocoa/20"
            }`}
          >
            {product.stock === 0 ? (
              "Out of Stock"
            ) : (
              <>
                <ShoppingCart className="w-3.5 h-3.5 sm:w-4 sm:h-4 transition-transform group-hover/btn:-rotate-6 hidden sm:block" />
                Add to Cart
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}

export const ProductCard = memo(ProductCardComponent);
