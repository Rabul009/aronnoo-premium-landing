import { createFileRoute, useNavigate, Link, notFound } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { Product } from "../types";
import {
  ChevronRight,
  Heart,
  Loader2,
  Minus,
  Plus,
  ShoppingBag,
  ShieldCheck,
  Truck,
} from "lucide-react";
import { useCartStore } from "../store/cartStore";
import { useWishlistStore } from "../store/wishlistStore";
import { useAuth } from "../lib/auth";
import { trackEvent } from "../lib/tracking";
import { toast } from "sonner";
import { ProductGallery } from "../components/ui/ProductGallery";
import { getAllImages, getPrimaryImage } from "../lib/imageUtils";
import { getProduct } from "../lib/catalog.server";
import { getPublicBootstrapFromMatches } from "../lib/bootstrap";

export const Route = createFileRoute("/product/$id")({
  loader: async ({ params }) => {
    const result = await getProduct({ data: { id: params.id } });
    if (!result.success) throw new Error(result.error);
    if (!result.product) throw notFound();
    return result.product as Product;
  },
  head: ({ loaderData, matches }) => {
    if (!loaderData) {
      return {
        meta: [
          { title: "Product Not Found | Online Store" },
          { name: "robots", content: "noindex, nofollow" },
        ],
      };
    }
    const product = loaderData as Product;
    const settings = getPublicBootstrapFromMatches(matches)?.settings;
    const storeName = settings?.store_name || "Online Store";
    const siteOrigin = settings?.site_origin || "";
    const desc = product.description
      ? product.description.substring(0, 160)
      : `View ${product.name} in the ${storeName} catalog.`;
    const relativeCanonical = `/product/${encodeURIComponent(product.id)}`;
    const canonicalUrl = siteOrigin ? `${siteOrigin}${relativeCanonical}` : relativeCanonical;
    const image = getPrimaryImage(product);
    const ogImg = image.startsWith("http")
      ? image
      : siteOrigin
        ? `${siteOrigin}${image.startsWith("/") ? image : `/${image}`}`
        : "";
    const price = Number(product.price);
    const structuredData = JSON.stringify({
      "@context": "https://schema.org",
      "@type": "Product",
      name: product.name,
      description: desc,
      image: getAllImages(product)
        .map((productImage) =>
          productImage.startsWith("http")
            ? productImage
            : siteOrigin
              ? `${siteOrigin}${productImage.startsWith("/") ? productImage : `/${productImage}`}`
              : "",
        )
        .filter(Boolean),
      sku: product.sku || product.id,
      offers: {
        "@type": "Offer",
        url: canonicalUrl,
        priceCurrency: "BDT",
        price: Number.isFinite(price) ? price.toFixed(2) : undefined,
        availability:
          product.is_active !== false && Number(product.stock) > 0
            ? "https://schema.org/InStock"
            : "https://schema.org/OutOfStock",
        itemCondition: "https://schema.org/NewCondition",
      },
    }).replace(/</g, "\\u003c");

    return {
      meta: [
        { title: `${product.name} | ${storeName}` },
        { name: "description", content: desc },
        { property: "og:title", content: product.name },
        { property: "og:description", content: desc },
        ...(ogImg ? [{ property: "og:image", content: ogImg }] : []),
        { property: "og:type", content: "product" },
        { property: "og:url", content: canonicalUrl },
        { name: "twitter:card", content: "summary_large_image" },
      ],
      links: [{ rel: "canonical", href: canonicalUrl }],
      scripts: [{ type: "application/ld+json", children: structuredData }],
    };
  },
  component: ProductPage,
});

function ProductPage() {
  const product = Route.useLoaderData() as Product;
  const [quantity, setQuantity] = useState(1);
  const [wishlistPending, setWishlistPending] = useState(false);
  const lastTrackedProductId = useRef<string | null>(null);

  const addItem = useCartStore((state) => state.addItem);
  const navigate = useNavigate();
  const { user } = useAuth();
  const { wishlistIds, toggleWishlist } = useWishlistStore();

  useEffect(() => {
    if (product && lastTrackedProductId.current !== product.id) {
      lastTrackedProductId.current = product.id;
      void trackEvent({
        eventName: "ViewContent",
        payload: {
          content_ids: [product.id],
          contents: [{ id: product.id, quantity: 1 }],
          content_name: product.name,
          content_category: product.category,
          content_type: "product",
          value: Number(product.price),
          currency: "BDT",
        },
      });
    }
  }, [product]);

  const isWished = wishlistIds.includes(product.id);
  const allImages = getAllImages(product);

  const handleAddToCart = (buyNow = false) => {
    const result = addItem(product, quantity);
    if (!result.success || result.acceptedDelta <= 0) {
      toast.error(
        result.reason === "stock_limit"
          ? "The available stock is already in your cart."
          : "This product cannot be added right now.",
      );
      return;
    }
    void trackEvent({
      eventName: "AddToCart",
      payload: {
        content_ids: [product.id],
        contents: [{ id: product.id, quantity: result.acceptedDelta }],
        content_name: product.name,
        content_type: "product",
        value: Number(product.price) * result.acceptedDelta,
        currency: "BDT",
      },
    });

    toast.success("Added to cart", {
      description: `${result.acceptedDelta} × ${product.name}`,
    });

    if (buyNow) {
      navigate({ to: "/checkout" });
    }
  };

  const handleWishlist = async () => {
    if (wishlistPending) return;
    setWishlistPending(true);
    try {
      const result = await toggleWishlist(product.id, user?.id);
      if (!result.success) {
        toast.error("Wishlist could not be updated.");
      } else if (result.acceptedDelta < 0) {
        toast.info("Removed from wishlist");
      } else {
        toast.success("Added to wishlist");
      }
    } catch {
      toast.error("Wishlist could not be updated.");
    } finally {
      setWishlistPending(false);
    }
  };

  return (
    <div className="bg-cream min-h-screen pb-20">
      {/* Breadcrumb */}
      <div className="mx-auto flex max-w-7xl items-center gap-2 overflow-hidden px-4 py-4 text-sm text-mute sm:py-6 lg:px-8">
        <Link
          to="/"
          className="inline-flex min-h-11 min-w-11 items-center justify-center px-1 transition hover:text-ink"
        >
          Home
        </Link>
        <ChevronRight className="h-4 w-4" />
        <Link
          to="/shop"
          search={{ category: "All", q: "" }}
          className="inline-flex min-h-11 min-w-11 items-center justify-center px-1 transition hover:text-ink"
        >
          Shop
        </Link>
        <ChevronRight className="h-4 w-4" />
        <span className="min-w-0 truncate font-medium text-ink">{product.name}</span>
      </div>

      <div className="mx-auto max-w-7xl px-4 lg:px-8">
        <div className="grid gap-8 lg:grid-cols-2 lg:gap-16">
          {/* Gallery */}
          <ProductGallery images={allImages} productName={product.name} badge={product.badge} />

          {/* Details */}
          <div className="flex min-w-0 flex-col py-2">
            <h1 className="font-display text-3xl sm:text-4xl text-ink mb-3 leading-tight">
              {product.name}
            </h1>

            <div className="flex flex-wrap items-center gap-3 sm:gap-4 mb-6">
              <div
                className={`text-sm font-medium flex items-center gap-1.5 ${product.stock === 0 ? "text-red-600" : "text-green-700"}`}
              >
                <span className="relative flex h-2 w-2">
                  <span
                    className={`animate-ping absolute inline-flex h-full w-full rounded-full opacity-75 ${product.stock === 0 ? "bg-red-500" : "bg-green-500"}`}
                  ></span>
                  <span
                    className={`relative inline-flex rounded-full h-2 w-2 ${product.stock === 0 ? "bg-red-600" : "bg-green-600"}`}
                  ></span>
                </span>
                {Number(product.stock) <= 0 ? "Out of Stock" : `In stock (${product.stock})`}
              </div>
            </div>

            <div className="flex items-end gap-3 mb-8">
              <span className="text-3xl font-semibold text-cocoa-deep">
                ৳{Number(product.price).toFixed(2)}
              </span>
              {product.compare_price && (
                <span className="text-lg text-mute line-through mb-1">
                  ৳{Number(product.compare_price).toFixed(2)}
                </span>
              )}
            </div>

            <p className="text-mute leading-relaxed mb-8">
              {product.description || "No description is available for this product."}
            </p>

            {/* Actions */}
            <div className="flex flex-col gap-4 mb-10 pb-10 border-b border-border">
              <div className="flex items-center gap-3 sm:gap-4">
                <div className="flex h-12 w-32 items-center rounded-full border border-border bg-white">
                  <button
                    onClick={() => setQuantity(Math.max(1, quantity - 1))}
                    className="grid flex-1 place-items-center h-full text-mute transition hover:text-ink active:scale-95"
                    aria-label="Decrease quantity"
                  >
                    <Minus className="h-4 w-4" />
                  </button>
                  <span className="font-medium text-ink w-8 text-center">{quantity}</span>
                  <button
                    onClick={() => setQuantity(Math.min(quantity + 1, product.stock ?? 999))}
                    className="grid flex-1 place-items-center h-full text-mute transition hover:text-ink active:scale-95"
                    aria-label="Increase quantity"
                  >
                    <Plus className="h-4 w-4" />
                  </button>
                </div>

                <button
                  onClick={handleWishlist}
                  disabled={wishlistPending}
                  className={`grid h-12 w-12 shrink-0 place-items-center rounded-full border border-border bg-white transition hover:border-gold hover:text-gold shadow-sm active:scale-95 ${isWished ? "text-gold border-gold bg-gold/10" : "text-mute"}`}
                  aria-label={isWished ? "Remove from wishlist" : "Add to wishlist"}
                >
                  {wishlistPending ? (
                    <Loader2 aria-hidden="true" className="h-5 w-5 animate-spin" />
                  ) : (
                    <Heart
                      aria-hidden="true"
                      className={`h-5 w-5 ${isWished ? "fill-current" : ""}`}
                    />
                  )}
                </button>
              </div>

              <div className="flex flex-col sm:flex-row gap-3 mt-2">
                <button
                  onClick={() => handleAddToCart()}
                  disabled={product.stock === 0}
                  className={`w-full sm:flex-1 flex items-center justify-center gap-2 rounded-full px-6 h-12 text-sm font-semibold transition shadow-md ${
                    product.stock === 0
                      ? "bg-slate-200 text-mute cursor-not-allowed shadow-none"
                      : "bg-cocoa-deep text-cream hover:bg-cocoa active:scale-95"
                  }`}
                >
                  <ShoppingBag className="h-4 w-4" />{" "}
                  {product.stock === 0 ? "Out of Stock" : "Add to Cart"}
                </button>
                <button
                  onClick={() => handleAddToCart(true)}
                  disabled={product.stock === 0}
                  className={`w-full sm:flex-1 rounded-full px-6 h-12 text-sm font-semibold transition shadow-md ${
                    product.stock === 0
                      ? "bg-slate-100 text-mute/50 cursor-not-allowed shadow-none"
                      : "bg-gold text-cocoa-deep hover:bg-gold-soft active:scale-95"
                  }`}
                >
                  Buy Now
                </button>
              </div>
            </div>

            {/* Verified checkout facts */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-6">
              <div className="flex items-center gap-3">
                <div className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-cream-dark text-cocoa">
                  <Truck className="h-5 w-5" />
                </div>
                <div className="text-sm font-medium text-ink leading-tight">
                  Zone-based
                  <br />
                  delivery
                </div>
              </div>
              <div className="flex items-center gap-3">
                <div className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-cream-dark text-cocoa">
                  <ShieldCheck className="h-5 w-5" />
                </div>
                <div className="text-sm font-medium text-ink leading-tight">
                  Stock checked
                  <br />
                  at checkout
                </div>
              </div>
              <div className="flex items-center gap-3">
                <div className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-cream-dark text-cocoa">
                  <ShieldCheck className="h-5 w-5" />
                </div>
                <div className="text-sm font-medium text-ink leading-tight">
                  Cash on
                  <br />
                  delivery
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
