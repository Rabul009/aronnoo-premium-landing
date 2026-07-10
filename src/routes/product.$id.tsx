import { createFileRoute, useNavigate, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { insforge } from "../lib/insforge";
import { Product } from "../types";
import {
  ChevronRight,
  Heart,
  Minus,
  Plus,
  ShoppingBag,
  ShieldCheck,
  Truck,
  ArrowLeftRight,
  Star,
} from "lucide-react";
import { useCartStore } from "../store/cartStore";
import { useWishlistStore } from "../store/wishlistStore";
import { useAuth } from "../lib/auth";
import { trackEvent } from "../lib/tracking";
import { toast } from "sonner";

export const Route = createFileRoute("/product/$id")({
  loader: async ({ params }) => {
    const { data, error } = await insforge.database
      .from("products")
      .select(
        "id,name,description,price,compare_price,category,image_url,images,badge,stock,is_active,sku",
      )
      .eq("id", params.id)
      .single();

    if (error) {
      console.error("Product Loader Error:", error);
      throw new Error("Product not found");
    }
    return data as Product;
  },
  head: ({ loaderData }) => {
    if (!loaderData) {
      return {
        meta: [{ title: "Product Not Found | Aronnoo Store" }],
      };
    }
    const product = loaderData as Product;
    const desc = product.description
      ? product.description.substring(0, 160)
      : `Buy ${product.name} at Aronnoo Store. Premium lifestyle products.`;
    const ogImg = product.image_url || (product.images ? product.images[0] : "");

    return {
      meta: [
        { title: `${product.name} - Aronnoo Store` },
        { name: "description", content: desc },
        { property: "og:title", content: product.name },
        { property: "og:description", content: desc },
        { property: "og:image", content: ogImg },
        { property: "og:type", content: "product" },
        { name: "twitter:card", content: "summary_large_image" },
      ],
    };
  },
  component: ProductPage,
});

export function Stars({ rating }: { rating: number }) {
  return (
    <div className="flex gap-0.5 text-gold">
      {[...Array(5)].map((_, i) => (
        <Star
          key={i}
          className={`h-4 w-4 ${i < Math.floor(rating) ? "fill-current" : "fill-transparent"}`}
        />
      ))}
    </div>
  );
}



function ProductPage() {
  const { id } = Route.useParams();
  const loaderProduct = Route.useLoaderData();
  const [product, setProduct] = useState<Product | null>(loaderProduct || null);
  const [quantity, setQuantity] = useState(1);
  const [activeImage, setActiveImage] = useState(0);

  const addItem = useCartStore((state) => state.addItem);
  const navigate = useNavigate();
  const { user } = useAuth();
  const { wishlistIds, toggleWishlist } = useWishlistStore();

  useEffect(() => {
    if (product) {
      trackEvent({
        eventName: "ViewContent",
        payload: {
          content_ids: [product.id],
          content_name: product.name,
          content_category: product.category,
          content_type: "product",
          value: Number(product.price),
          currency: "BDT",
        },
      });
    }
  }, [product]);

  if (!product) {
    return <div className="min-h-screen bg-cream py-20 text-center">Product not found.</div>;
  }

  const isWished = wishlistIds.includes(product.id);
  const allImages =
    product.images && product.images.length > 0
      ? product.images
      : product.image_url
        ? [product.image_url]
        : [];

  const handleAddToCart = (buyNow = false) => {
    addItem(product, quantity);
    trackEvent({
      eventName: "AddToCart",
      payload: {
        content_ids: [product.id],
        content_name: product.name,
        content_type: "product",
        value: Number(product.price) * quantity,
        currency: "BDT",
        quantity: quantity,
      },
    });

    toast.success("Added to cart", {
      description: `${quantity}x ${product.name}`,
    });

    if (buyNow) {
      navigate({ to: "/checkout" });
    }
  };

  return (
    <div className="bg-cream min-h-screen pb-20">
      {/* Breadcrumb */}
      <div className="mx-auto max-w-7xl px-4 py-6 lg:px-8 flex items-center gap-2 text-sm text-mute">
        <Link to="/" className="hover:text-ink transition">
          Home
        </Link>
        <ChevronRight className="h-4 w-4" />
        <Link to="/shop" search={{ category: "All", q: "" }} className="hover:text-ink transition">
          Shop
        </Link>
        <ChevronRight className="h-4 w-4" />
        <span className="text-ink font-medium truncate max-w-[200px]">{product.name}</span>
      </div>

      <div className="mx-auto max-w-7xl px-4 lg:px-8">
        <div className="grid gap-12 lg:grid-cols-2 lg:gap-16">
          {/* Gallery */}
          <div className="flex flex-col-reverse md:flex-row gap-4">
            {/* Thumbnails */}
            {allImages.length > 1 && (
              <div className="flex md:flex-col gap-3 overflow-x-auto md:overflow-y-auto md:w-20 shrink-0 hide-scrollbar">
                {allImages.map((img, idx) => (
                  <button
                    key={idx}
                    onClick={() => setActiveImage(idx)}
                    className={`aspect-square w-20 md:w-full shrink-0 overflow-hidden rounded-xl border-2 transition ${
                      activeImage === idx
                        ? "border-gold"
                        : "border-transparent opacity-70 hover:opacity-100"
                    }`}
                  >
                    <img
                      src={img}
                      alt="Thumbnail"
                      loading="lazy"
                      decoding="async"
                      onError={(e) => {
                        e.currentTarget.src = "/assets/p-handbag.webp";
                      }}
                      className="h-full w-full object-cover"
                    />
                  </button>
                ))}
              </div>
            )}

            {/* Main Image */}
            <div className="relative aspect-[4/5] flex-1 overflow-hidden rounded-2xl bg-cream-dark">
              {allImages[activeImage] ? (
                <img
                  src={allImages[activeImage]}
                  alt={product.name}
                  loading="eager"
                  fetchPriority="high"
                  decoding="async"
                  onError={(e) => {
                    e.currentTarget.src = "/assets/p-handbag.webp";
                  }}
                  className="h-full w-full object-cover"
                />
              ) : (
                <div className="h-full w-full flex items-center justify-center text-mute bg-cream/50">
                  No Image Available
                </div>
              )}
              {product.badge && (
                <span className="absolute left-4 top-4 rounded-full bg-gold px-3 py-1.5 text-xs font-bold uppercase tracking-wider text-cocoa-deep shadow-sm">
                  {product.badge}
                </span>
              )}
            </div>
          </div>

          {/* Details */}
          <div className="flex flex-col py-2">
            <h1 className="font-display text-3xl sm:text-4xl text-ink mb-3">{product.name}</h1>

            <div className="flex items-center gap-4 mb-6">
              <div className="flex items-center gap-1.5">
                <Stars rating={product.rating || 5} />
                <span className="text-sm font-medium text-ink underline decoration-mute underline-offset-4">
                  {product.reviews || 0} Reviews
                </span>
              </div>
              <div className="h-4 w-px bg-border"></div>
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
                {product.stock === 0 ? "Out of Stock" : `In Stock (${product.stock || "10+"})`}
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
              {product.description ||
                "No description provided for this product. But it is definitely a premium, curated lifestyle item."}
            </p>

            {/* Actions */}
            <div className="flex flex-col gap-4 mb-10 pb-10 border-b border-border">
              <div className="flex items-center gap-3 sm:gap-4">
                <div className="flex items-center rounded-full border border-border bg-white h-12 w-28 sm:w-32">
                  <button
                    onClick={() => setQuantity(Math.max(1, quantity - 1))}
                    className="grid flex-1 place-items-center h-full text-mute transition hover:text-ink active:scale-95"
                  >
                    <Minus className="h-4 w-4" />
                  </button>
                  <span className="font-medium text-ink w-8 text-center">{quantity}</span>
                  <button
                    onClick={() => setQuantity(Math.min(quantity + 1, product.stock ?? 999))}
                    className="grid flex-1 place-items-center h-full text-mute transition hover:text-ink active:scale-95"
                  >
                    <Plus className="h-4 w-4" />
                  </button>
                </div>

                <button
                  onClick={() => {
                    toggleWishlist(product.id, user?.id);
                    if (isWished) {
                      toast.info("Removed from wishlist");
                    } else {
                      toast.success("Added to wishlist");
                    }
                  }}
                  className={`grid h-12 w-12 shrink-0 place-items-center rounded-full border border-border bg-white transition hover:border-gold hover:text-gold shadow-sm active:scale-95 ${isWished ? "text-gold border-gold bg-gold/10" : "text-mute"}`}
                >
                  <Heart className={`h-5 w-5 ${isWished ? "fill-current" : ""}`} />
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

            {/* Benefits */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-6">
              <div className="flex items-center gap-3">
                <div className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-cream-dark text-cocoa">
                  <Truck className="h-5 w-5" />
                </div>
                <div className="text-sm font-medium text-ink leading-tight">
                  Free
                  <br />
                  Shipping
                </div>
              </div>
              <div className="flex items-center gap-3">
                <div className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-cream-dark text-cocoa">
                  <ArrowLeftRight className="h-5 w-5" />
                </div>
                <div className="text-sm font-medium text-ink leading-tight">
                  Easy
                  <br />
                  Returns
                </div>
              </div>
              <div className="flex items-center gap-3">
                <div className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-cream-dark text-cocoa">
                  <ShieldCheck className="h-5 w-5" />
                </div>
                <div className="text-sm font-medium text-ink leading-tight">
                  Secure
                  <br />
                  Payment
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
