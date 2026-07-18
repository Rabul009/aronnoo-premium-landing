import { Link } from "@tanstack/react-router";
import { Heart, ShoppingCart } from "lucide-react";
import { Product } from "../types";
import { useWishlistStore } from "../store/wishlistStore";
import { useCartStore } from "../store/cartStore";
import { useAuth } from "../lib/auth";
import { getPrimaryImage } from "../lib/imageUtils";
import { trackEvent } from "../lib/tracking";
import { toast } from "sonner";

export function Stars({ rating }: { rating: number }) {
  return (
    <div className="flex gap-0.5 text-gold">
      {[...Array(5)].map((_, i) => (
        <svg
          key={i}
          className={`h-2.5 w-2.5 sm:h-3.5 sm:w-3.5 ${i < rating ? "fill-current" : "fill-transparent stroke-current stroke-[1.5]"}`}
          viewBox="0 0 24 24"
        >
          <path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z" />
        </svg>
      ))}
    </div>
  );
}

const FALLBACK_IMAGE = "/assets/p-handbag.webp";

export function ProductCard({ product }: { product: Product }) {
  const { user } = useAuth();
  const { wishlistIds, toggleWishlist } = useWishlistStore();
  const addItem = useCartStore((state) => state.addItem);

  const isWished = wishlistIds.includes(product.id);
  const imageUrl = getPrimaryImage(product);

  return (
    <div className="group relative flex flex-col justify-between overflow-hidden rounded-2xl sm:rounded-3xl bg-white transition-all duration-300 hover:shadow-xl hover:shadow-cocoa/5 border border-border/50 hover:border-gold/30">
      <button
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          toggleWishlist(product.id, user?.id);
          if (isWished) {
            toast.info("Removed from wishlist");
          } else {
            toast.success("Added to wishlist");
          }
        }}
        className="absolute right-2 top-2 sm:right-4 sm:top-4 z-20 grid h-11 w-11 place-items-center rounded-full bg-white/90 text-mute shadow-sm backdrop-blur transition-all duration-300 hover:scale-105 active:scale-95"
        aria-label="Toggle Wishlist"
      >
        <Heart
          className={`h-3.5 w-3.5 sm:h-4 sm:w-4 transition-colors ${isWished ? "fill-gold text-gold" : "hover:text-cocoa"}`}
        />
      </button>

      {/* Product Image Area */}
      <div className="relative aspect-[4/5] overflow-hidden bg-cream/30 p-1 sm:p-2">
        <Link
          to={`/product/$id`}
          params={{ id: product.id }}
          className="block h-full w-full overflow-hidden rounded-xl sm:rounded-2xl focus-visible:outline-offset-[-3px]"
        >
          {imageUrl ? (
            <img
              src={imageUrl}
              alt={product.name}
              loading="lazy"
              decoding="async"
              onError={(e) => {
                e.currentTarget.src = FALLBACK_IMAGE;
              }}
              className="h-full w-full object-cover transition duration-700 group-hover:scale-110"
            />
          ) : (
            <div className="h-full w-full flex items-center justify-center text-mute text-sm bg-cream/50">
              No Image
            </div>
          )}
          {product.badge && (
            <span className="absolute left-2 top-2 sm:left-4 sm:top-4 z-10 rounded-full bg-gold px-2 py-1 sm:px-3 sm:py-1.5 text-[8px] sm:text-[10px] font-bold uppercase tracking-wider text-cocoa-deep shadow-sm">
              {product.badge}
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
            className="inline-flex min-h-7 max-w-full items-center text-[10px] sm:text-[11px] font-semibold uppercase tracking-[0.14em] text-mute hover:text-gold transition-colors truncate pr-1"
          >
            {product.category || "Uncategorized"}
          </Link>
          <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
            <Stars rating={product.rating || 5} />
            <span className="text-[9px] sm:text-[10px] text-mute font-medium hidden sm:inline-block">
              ({product.reviews || 0})
            </span>
          </div>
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
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              if (product.stock === 0) return;
              addItem(product);
              void trackEvent({
                eventName: "AddToCart",
                payload: {
                  content_ids: [product.id],
                  content_name: product.name,
                  content_category: product.category,
                  content_type: "product",
                  value: Number(product.price),
                  currency: "BDT",
                  quantity: 1,
                },
              });
              toast.success("Added to cart", {
                description: product.name,
              });
            }}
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
