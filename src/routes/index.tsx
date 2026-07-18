import { createFileRoute, Link } from "@tanstack/react-router";
import { useCallback, useEffect, useState } from "react";
import { AlertCircle, ArrowRight, LayoutGrid, RefreshCw } from "lucide-react";
import { ProductCard } from "../components/ProductCard";
import { insforge } from "../lib/insforge";
import type { Product } from "../types";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Aronnoo Store | Home" },
      {
        name: "description",
        content: "Browse the current Aronnoo Store catalog and discover newly added products.",
      },
      { property: "og:title", content: "Aronnoo Store" },
      {
        property: "og:description",
        content: "Browse the current Aronnoo Store catalog and discover newly added products.",
      },
      { property: "og:type", content: "website" },
      { property: "og:url", content: "https://aronnoo.store/" },
    ],
    links: [{ rel: "canonical", href: "https://aronnoo.store/" }],
  }),
  component: Index,
});

type Category = {
  id: string;
  name: string;
  image_url: string | null;
};

type HomeCatalog = {
  categories: Category[];
  products: Product[];
};

const HOME_CACHE_TTL_MS = 60_000;
let homeCache: { value: HomeCatalog; fetchedAt: number } | null = null;

function CategoryCard({ category }: { category: Category }) {
  return (
    <Link
      to="/shop"
      search={{ category: category.name, q: undefined }}
      className="group relative flex min-h-40 overflow-hidden rounded-2xl border border-border/60 bg-beige shadow-sm transition hover:-translate-y-1 hover:border-gold/40 hover:shadow-lg"
    >
      {category.image_url ? (
        <img
          src={category.image_url}
          alt=""
          loading="lazy"
          decoding="async"
          className="absolute inset-0 h-full w-full object-cover transition duration-500 group-hover:scale-105"
        />
      ) : (
        <div className="absolute inset-0 grid place-items-center bg-beige text-cocoa/40">
          <LayoutGrid aria-hidden="true" className="h-10 w-10" />
        </div>
      )}
      <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/25 to-transparent" />
      <span className="relative mt-auto p-4 font-display text-xl text-white">{category.name}</span>
    </Link>
  );
}

function CatalogError({ onRetry }: { onRetry: () => void }) {
  return (
    <div
      role="alert"
      className="rounded-3xl border border-red-200 bg-white px-6 py-12 text-center shadow-sm"
    >
      <AlertCircle aria-hidden="true" className="mx-auto h-9 w-9 text-red-500" />
      <h2 className="mt-4 font-display text-2xl text-ink">The catalog is unavailable</h2>
      <p className="mx-auto mt-2 max-w-lg text-sm text-mute">
        We could not load live products from the store. No substitute products have been shown.
      </p>
      <button
        type="button"
        onClick={onRetry}
        className="mt-6 inline-flex min-h-11 items-center justify-center gap-2 rounded-full bg-cocoa px-6 text-sm font-semibold text-cream transition hover:bg-cocoa-deep"
      >
        <RefreshCw aria-hidden="true" className="h-4 w-4" />
        Try again
      </button>
    </div>
  );
}

function Index() {
  const cached = homeCache && Date.now() - homeCache.fetchedAt < HOME_CACHE_TTL_MS
    ? homeCache.value
    : null;
  const [catalog, setCatalog] = useState<HomeCatalog>(cached || { categories: [], products: [] });
  const [loading, setLoading] = useState(!cached);
  const [error, setError] = useState(false);

  const loadCatalog = useCallback(async () => {
    setLoading(true);
    setError(false);

    try {
      const [categoryResult, productResult] = await Promise.all([
        insforge.database
          .from("categories")
          .select("id,name,image_url")
          .eq("is_active", true)
          .order("name")
          .limit(8),
        insforge.database
          .from("products")
          .select(
            "id,name,price,compare_price,stock,image_url,images,created_at,category,is_active,is_featured",
          )
          .eq("is_active", true)
          .order("created_at", { ascending: false })
          .limit(8),
      ]);

      if (categoryResult.error || productResult.error) {
        throw categoryResult.error || productResult.error;
      }

      const nextCatalog: HomeCatalog = {
        categories: (categoryResult.data || []).map((category) => ({
          id: String(category.id),
          name: String(category.name),
          image_url: category.image_url ? String(category.image_url) : null,
        })),
        products: (productResult.data || []).map((product) => ({
          ...product,
          id: String(product.id),
          name: String(product.name),
          price: Number(product.price),
          compare_price:
            product.compare_price === null || product.compare_price === undefined
              ? undefined
              : Number(product.compare_price),
          stock: Number(product.stock) || 0,
        })) as Product[],
      };

      homeCache = { value: nextCatalog, fetchedAt: Date.now() };
      setCatalog(nextCatalog);
    } catch {
      setError(true);
      setCatalog({ categories: [], products: [] });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!cached) void loadCatalog();
  }, [cached, loadCatalog]);

  return (
    <div className="overflow-x-hidden bg-cream">
      <section className="relative overflow-hidden bg-cocoa-deep text-cream">
        <img
          src="/assets/hero-bg-custom.webp"
          alt=""
          fetchPriority="high"
          className="absolute inset-0 h-full w-full object-cover object-[80%_center] opacity-55"
        />
        <div className="absolute inset-0 bg-gradient-to-r from-cocoa-deep via-cocoa-deep/90 to-cocoa-deep/20" />
        <div className="relative mx-auto flex min-h-[500px] max-w-7xl items-center px-4 py-16 lg:px-8">
          <div className="max-w-2xl">
            <p className="text-xs font-semibold uppercase tracking-[0.25em] text-gold-soft">
              Aronnoo Store
            </p>
            <h1 className="mt-5 font-display text-4xl leading-tight sm:text-6xl">
              Browse what is available now.
            </h1>
            <p className="mt-5 max-w-xl text-sm leading-relaxed text-cream/85 sm:text-base">
              Explore our current catalog, check live availability, and place a cash-on-delivery
              order in BDT.
            </p>
            <div className="mt-8 flex flex-col gap-3 sm:flex-row">
              <Link
                to="/shop"
                search={{ category: undefined, q: undefined }}
                className="inline-flex min-h-12 items-center justify-center gap-2 rounded-full bg-gold px-7 text-sm font-semibold text-cocoa-deep transition hover:bg-gold-soft"
              >
                Shop current catalog <ArrowRight aria-hidden="true" className="h-4 w-4" />
              </Link>
              <Link
                to="/categories"
                className="inline-flex min-h-12 items-center justify-center rounded-full border border-cream/40 px-7 text-sm font-semibold text-cream transition hover:bg-cream/10"
              >
                Browse categories
              </Link>
            </div>
          </div>
        </div>
      </section>

      <div className="mx-auto max-w-7xl space-y-20 px-4 py-16 lg:px-8 lg:py-24">
        {error ? (
          <CatalogError onRetry={() => void loadCatalog()} />
        ) : (
          <>
            <section aria-labelledby="home-categories-title">
              <div className="flex items-end justify-between gap-4">
                <div>
                  <h2 id="home-categories-title" className="font-display text-3xl text-ink sm:text-4xl">
                    Shop by category
                  </h2>
                  <p className="mt-2 text-sm text-mute">Only active store categories are shown.</p>
                </div>
                <Link to="/categories" className="text-sm font-semibold text-cocoa hover:text-gold">
                  View all
                </Link>
              </div>
              {loading ? (
                <div className="mt-8 grid grid-cols-2 gap-4 md:grid-cols-4">
                  {Array.from({ length: 4 }).map((_, index) => (
                    <div key={index} className="min-h-40 animate-pulse rounded-2xl bg-beige" />
                  ))}
                </div>
              ) : catalog.categories.length ? (
                <div className="mt-8 grid grid-cols-2 gap-4 md:grid-cols-4">
                  {catalog.categories.map((category) => (
                    <CategoryCard key={category.id} category={category} />
                  ))}
                </div>
              ) : (
                <p className="mt-8 rounded-2xl border border-border bg-white p-6 text-sm text-mute">
                  No active categories are configured yet.
                </p>
              )}
            </section>

            <section aria-labelledby="new-arrivals-title">
              <div className="flex items-end justify-between gap-4">
                <div>
                  <h2 id="new-arrivals-title" className="font-display text-3xl text-ink sm:text-4xl">
                    New arrivals
                  </h2>
                  <p className="mt-2 text-sm text-mute">Recently added active products.</p>
                </div>
                <Link
                  to="/shop"
                  search={{ category: undefined, q: undefined }}
                  className="text-sm font-semibold text-cocoa hover:text-gold"
                >
                  View catalog
                </Link>
              </div>
              {loading ? (
                <div className="mt-8 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
                  {Array.from({ length: 8 }).map((_, index) => (
                    <div key={index} className="h-80 animate-pulse rounded-2xl bg-beige" />
                  ))}
                </div>
              ) : catalog.products.length ? (
                <div className="mt-8 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
                  {catalog.products.map((product) => (
                    <ProductCard key={product.id} product={product} />
                  ))}
                </div>
              ) : (
                <p className="mt-8 rounded-2xl border border-border bg-white p-6 text-sm text-mute">
                  No active products are available right now.
                </p>
              )}
            </section>
          </>
        )}
      </div>
    </div>
  );
}
