import { createFileRoute, useNavigate, Link } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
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
import { ProductGallery } from "../components/ui/ProductGallery";
import { getAllImages, getPrimaryImage } from "../lib/imageUtils";

const FALLBACK_PRODUCTS: Record<string, Product> = {
  "fb-1": {
    id: "fb-1",
    name: "Luxe Leather Handbag",
    description: "A luxurious and spacious handbag crafted from premium quality leather.",
    price: 89.99,
    compare_price: 119.99,
    category: "Women Fashion",
    image_url: "/assets/p-handbag.webp",
    images: ["/assets/p-handbag.webp"],
    stock: 10,
    is_active: true,
    rating: 4.5,
    reviews: 128,
  },
  "fb-2": {
    id: "fb-2",
    name: "Minimalist Watch",
    description: "A clean, modern watch with a minimalist face and premium leather strap.",
    price: 59.99,
    compare_price: 79.99,
    category: "Men Fashion",
    image_url: "/assets/p-watch.webp",
    images: ["/assets/p-watch.webp"],
    stock: 10,
    is_active: true,
    rating: 5,
    reviews: 96,
  },
  "fb-3": {
    id: "fb-3",
    name: "Aurora Eau de Parfum",
    description: "A captivating, long-lasting fragrance with floral and warm amber notes.",
    price: 49.99,
    compare_price: 69.99,
    category: "Beauty & Skincare",
    image_url: "/assets/p-perfume.webp",
    images: ["/assets/p-perfume.webp"],
    stock: 10,
    is_active: true,
    rating: 4.5,
    reviews: 213,
  },
  "fb-4": {
    id: "fb-4",
    name: "Wireless Over-Ear Headphones",
    description:
      "Premium sound experience with active noise cancellation and 40-hour battery life.",
    price: 79.99,
    compare_price: 99.99,
    category: "Tech & Gadgets",
    image_url: "/assets/p-headphones.webp",
    images: ["/assets/p-headphones.webp"],
    stock: 10,
    is_active: true,
    rating: 4.8,
    reviews: 89,
  },
  "fb-5": {
    id: "fb-5",
    name: "Ceramic Home Vase",
    description: "Elegant handcrafted ceramic vase that complements any modern home decor.",
    price: 34.99,
    compare_price: 49.99,
    category: "Home & Decor",
    image_url: "/assets/p-vase.webp",
    images: ["/assets/p-vase.webp"],
    stock: 10,
    is_active: true,
    rating: 4.5,
    reviews: 74,
  },
  "fb-6": {
    id: "fb-6",
    name: "Revive Face Serum",
    description: "Rejuvenating serum formulated to hydrate, brighten, and restore youthful skin.",
    price: 27.99,
    compare_price: 39.99,
    category: "Beauty & Skincare",
    image_url: "/assets/p-serum.webp",
    images: ["/assets/p-serum.webp"],
    stock: 10,
    is_active: true,
    rating: 4.5,
    reviews: 155,
  },
  "fb-7": {
    id: "fb-7",
    name: "Smart LED Lamp",
    description: "Smart LED lamp with customizable colors, schedule settings, and voice control.",
    price: 29.99,
    compare_price: 39.99,
    category: "More Categories",
    image_url: "/assets/p-lamp.webp",
    images: ["/assets/p-lamp.webp"],
    stock: 10,
    is_active: true,
    rating: 4.5,
    reviews: 201,
  },
  "fb-8": {
    id: "fb-8",
    name: "Stainless Steel Bottle",
    description: "Double-walled vacuum insulated water bottle keeping drinks cold or hot all day.",
    price: 19.99,
    compare_price: 29.99,
    category: "Daily Essentials",
    image_url: "/assets/p-bottle.webp",
    images: ["/assets/p-bottle.webp"],
    stock: 10,
    is_active: true,
    rating: 4.5,
    reviews: 88,
  },
};

export const Route = createFileRoute("/product/$id")({
  loader: async ({ params }) => {
    if (params.id.startsWith("fb-")) {
      return FALLBACK_PRODUCTS[params.id] || FALLBACK_PRODUCTS["fb-2"];
    }

    try {
      const { data, error } = await insforge.database
        .from("products")
        .select(
          "id,name,description,price,compare_price,category,image_url,images,badge,stock,is_active,sku",
        )
        .eq("id", params.id)
        .maybeSingle();

      if (error) {
        throw new Error("Product lookup failed.");
      }
      return data ? (data as Product) : null;
    } catch {
      console.warn("Product details could not be loaded");
      throw new Error("Product details could not be loaded. Please try again.");
    }
  },
  head: ({ loaderData }) => {
    if (!loaderData) {
      return {
        meta: [
          { title: "Product Not Found | Aronnoo Store" },
          { name: "robots", content: "noindex, nofollow" },
        ],
      };
    }
    const product = loaderData as Product;
    const desc = product.description
      ? product.description.substring(0, 160)
      : `Buy ${product.name} at Aronnoo Store. Premium lifestyle products.`;
    const canonicalUrl = `https://aronnoo.store/product/${encodeURIComponent(product.id)}`;
    const image = getPrimaryImage(product);
    const ogImg = image.startsWith("http")
      ? image
      : `https://aronnoo.store${image.startsWith("/") ? image : `/${image}`}`;
    const price = Number(product.price);
    const structuredData = JSON.stringify({
      "@context": "https://schema.org",
      "@type": "Product",
      name: product.name,
      description: desc,
      image: getAllImages(product).map((productImage) =>
        productImage.startsWith("http")
          ? productImage
          : `https://aronnoo.store${productImage.startsWith("/") ? productImage : `/${productImage}`}`,
      ),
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
        { title: `${product.name} - Aronnoo Store` },
        { name: "description", content: desc },
        { property: "og:title", content: product.name },
        { property: "og:description", content: desc },
        { property: "og:image", content: ogImg },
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
  const allImages = getAllImages(product);

  const handleAddToCart = (buyNow = false) => {
    addItem(product, quantity);
    void trackEvent({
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
      <div className="mx-auto flex max-w-7xl items-center gap-2 overflow-hidden px-4 py-4 text-sm text-mute sm:py-6 lg:px-8">
        <Link to="/" className="inline-flex min-h-10 items-center hover:text-ink transition">
          Home
        </Link>
        <ChevronRight className="h-4 w-4" />
        <Link
          to="/shop"
          search={{ category: "All", q: "" }}
          className="inline-flex min-h-10 items-center hover:text-ink transition"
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
                  onClick={() => {
                    toggleWishlist(product.id, user?.id);
                    if (isWished) {
                      toast.info("Removed from wishlist");
                    } else {
                      toast.success("Added to wishlist");
                    }
                  }}
                  className={`grid h-12 w-12 shrink-0 place-items-center rounded-full border border-border bg-white transition hover:border-gold hover:text-gold shadow-sm active:scale-95 ${isWished ? "text-gold border-gold bg-gold/10" : "text-mute"}`}
                  aria-label={isWished ? "Remove from wishlist" : "Add to wishlist"}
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
