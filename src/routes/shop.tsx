import { createFileRoute, useNavigate, defer, Await } from "@tanstack/react-router";
import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { Filter, Search, SlidersHorizontal, X } from "lucide-react";
import { ProductCard } from "../components/ProductCard";
import { Input } from "../components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "../components/ui/select";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "../components/ui/sheet";
import type { CatalogSort } from "../lib/catalog.server";
import { catalogCategoriesQueryOptions, productListQueryOptions } from "../lib/queryOptions";
import { trackEvent } from "../lib/tracking";
import type { Product } from "../types";
import { FeatureRouteError } from "../components/FeatureRouteError";

const PAGE_SIZE = 24;
const SORTS: CatalogSort[] = ["featured", "newest", "price-asc", "price-desc"];

function optionalSearchText(value: unknown) {
  return typeof value === "string" && value.trim() ? value.trim().slice(0, 100) : undefined;
}

function optionalPrice(value: unknown) {
  const number = Number(value);
  return value !== undefined && value !== "" && Number.isFinite(number) && number >= 0
    ? number
    : undefined;
}

export type ShopSearch = {
  category?: string;
  q?: string;
  minPrice?: number;
  maxPrice?: number;
  sort?: CatalogSort;
  page?: number;
};

export const Route = createFileRoute("/shop")({
  validateSearch: (search: Record<string, unknown>): ShopSearch => ({
    category: optionalSearchText(search.category),
    q: optionalSearchText(search.q),
    minPrice: optionalPrice(search.minPrice),
    maxPrice: optionalPrice(search.maxPrice),
    sort:
      SORTS.includes(search.sort as CatalogSort) && search.sort !== "featured"
        ? (search.sort as CatalogSort)
        : undefined,
    page:
      Number.isFinite(Number(search.page)) && Number(search.page) > 1
        ? Math.floor(Number(search.page))
        : undefined,
  }),
  loaderDeps: ({ search }) => search,
  loader: ({ deps, context }) => {
    const categoriesPromise = context.queryClient
      .ensureQueryData(catalogCategoriesQueryOptions())
      .then((categories) => ({ success: true as const, categories }));
    const productsPromise = context.queryClient.ensureQueryData(
      productListQueryOptions({
        q: deps.q,
        category: deps.category,
        minPrice: deps.minPrice,
        maxPrice: deps.maxPrice,
        sort: deps.sort || "featured",
        page: deps.page || 1,
        pageSize: PAGE_SIZE,
      }),
    );

    return {
      categoriesPromise: defer(categoriesPromise),
      productsPromise: defer(productsPromise),
    };
  },
  head: () => ({
    meta: [
      { title: "Shop | Online Store" },
      {
        name: "description",
        content: "Browse active products by category, price, and newest arrival.",
      },
      { property: "og:title", content: "Shop | Online Store" },
      {
        property: "og:description",
        content: "Browse the current active product catalog.",
      },
      { property: "og:type", content: "website" },
      { property: "og:url", content: "/shop" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
    links: [{ rel: "canonical", href: "/shop" }],
  }),
  component: ShopPage,
  errorComponent: FeatureRouteError,
});

function ShopPage() {
  const search = Route.useSearch();
  const { categoriesPromise, productsPromise } = Route.useLoaderData();
  const navigate = useNavigate({ from: "/shop" });
  const [searchDraft, setSearchDraft] = useState(search.q || "");
  const [minPriceDraft, setMinPriceDraft] = useState(
    search.minPrice === undefined ? "" : String(search.minPrice),
  );
  const [maxPriceDraft, setMaxPriceDraft] = useState(
    search.maxPrice === undefined ? "" : String(search.maxPrice),
  );
  const lastTrackedSearch = useRef<string | null>(null);

  const updateSearch = useCallback(
    (updates: Partial<typeof search>, options: { replace?: boolean } = {}) =>
      navigate({
        search: (prev) => ({ ...prev, ...updates }),
        replace: options.replace,
      }),
    [navigate],
  );

  // We no longer need local state for loading/categories/products.
  // The search inputs still use local drafts for debouncing.

  useEffect(() => {
    const frame = window.requestAnimationFrame(() => {
      setSearchDraft(search.q || "");
      setMinPriceDraft(search.minPrice === undefined ? "" : String(search.minPrice));
      setMaxPriceDraft(search.maxPrice === undefined ? "" : String(search.maxPrice));
    });
    return () => window.cancelAnimationFrame(frame);
  }, [search.q, search.minPrice, search.maxPrice]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      const q = optionalSearchText(searchDraft);
      const minPrice = optionalPrice(minPriceDraft);
      const maxPrice = optionalPrice(maxPriceDraft);
      if (q !== search.q || minPrice !== search.minPrice || maxPrice !== search.maxPrice) {
        void updateSearch({ q, minPrice, maxPrice, page: 1 }, { replace: true });
      }
    }, 300);
    return () => window.clearTimeout(timer);
  }, [
    searchDraft,
    minPriceDraft,
    maxPriceDraft,
    search.q,
    search.minPrice,
    search.maxPrice,
    updateSearch,
  ]);

  // Handle tracking only when products change
  useEffect(() => {
    if (search.q && lastTrackedSearch.current !== search.q) {
      lastTrackedSearch.current = search.q;
      void trackEvent({ eventName: "Search", payload: { search_string: search.q } });
    }
  }, [search.q]);

  const clearFilters = () => {
    setSearchDraft("");
    setMinPriceDraft("");
    setMaxPriceDraft("");
    void updateSearch({
      category: undefined,
      q: undefined,
      minPrice: undefined,
      maxPrice: undefined,
      page: 1,
    });
  };

  const activeCategory = search.category || "All";
  const hasActiveFilters = Boolean(
    search.category || search.q || search.minPrice !== undefined || search.maxPrice !== undefined,
  );

  const filterSidebarContent = (
    <div className="space-y-8">
      <div>
        <h3 className="mb-4 flex items-center justify-between font-semibold text-ink">
          Categories
          {search.category && (
            <button
              onClick={() => void updateSearch({ category: undefined, page: 1 })}
              className="text-xs text-mute transition hover:text-gold"
            >
              Clear
            </button>
          )}
        </h3>
        <Suspense fallback={<div className="h-40 animate-pulse bg-beige rounded-xl" />}>
          <Await promise={categoriesPromise}>
            {(categoriesResult) => {
              const categoriesList = categoriesResult.success ? categoriesResult.categories : [];
              return (
                <ul className="space-y-2">
                  {[{ name: "All" }, ...categoriesList].map((category) => (
                    <li key={category.name}>
                      <button
                        onClick={() =>
                          void updateSearch({
                            category: category.name === "All" ? undefined : category.name,
                            page: 1,
                          })
                        }
                        className={`flex min-h-11 w-full items-center rounded-xl px-3 text-left text-sm transition ${
                          activeCategory === category.name
                            ? "bg-gold/10 font-medium text-cocoa-deep"
                            : "text-mute hover:bg-cream hover:text-ink"
                        }`}
                      >
                        {category.name === "All" ? "All Categories" : category.name}
                      </button>
                    </li>
                  ))}
                </ul>
              );
            }}
          </Await>
        </Suspense>
      </div>
      <div>
        <h3 className="mb-4 flex items-center justify-between font-semibold text-ink">
          Price Range
          {(minPriceDraft || maxPriceDraft) && (
            <button
              onClick={() => {
                setMinPriceDraft("");
                setMaxPriceDraft("");
              }}
              className="text-xs text-mute transition hover:text-gold"
            >
              Clear
            </button>
          )}
        </h3>
        <div className="flex items-center gap-3 text-sm text-mute">
          <Input
            type="number"
            value={minPriceDraft}
            onChange={(event) => setMinPriceDraft(event.target.value)}
            min="0"
            placeholder="Min ৳"
            className="w-full rounded-xl border-border focus-visible:ring-gold"
          />
          <span>–</span>
          <Input
            type="number"
            value={maxPriceDraft}
            onChange={(event) => setMaxPriceDraft(event.target.value)}
            min="0"
            placeholder="Max ৳"
            className="w-full rounded-xl border-border focus-visible:ring-gold"
          />
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-cream pb-20">
      <div className="relative overflow-hidden bg-gradient-to-br from-cocoa-deep to-cocoa px-4 py-12 text-center text-cream sm:py-20">
        <h1 className="relative z-10 font-display text-3xl tracking-tight sm:text-5xl md:text-6xl">
          Shop
        </h1>
        <p className="relative z-10 mx-auto mt-3 max-w-lg text-base font-light text-cream/80 sm:text-lg">
          Browse products currently available from the store.
        </p>
      </div>

      <div className="mx-auto max-w-7xl px-4 py-8 sm:py-12 lg:px-8">
        <div className="relative z-20 mx-auto -mt-10 mb-6 max-w-2xl sm:-mt-20 sm:mb-10">
          <Search className="absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-mute" />
          <Input
            type="search"
            placeholder="Search products..."
            value={searchDraft}
            onChange={(event) => setSearchDraft(event.target.value)}
            className="w-full rounded-2xl border-border/30 bg-white py-7 pl-12 pr-12 text-base shadow-lg focus-visible:ring-gold sm:text-lg"
          />
          {searchDraft && (
            <button
              onClick={() => setSearchDraft("")}
              className="absolute right-3 top-1/2 grid h-10 w-10 -translate-y-1/2 place-items-center rounded-full text-mute hover:bg-cream hover:text-ink"
              aria-label="Clear search"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        <div className="flex flex-col gap-8 lg:flex-row lg:gap-12">
          <div className="flex items-center justify-between gap-3 rounded-xl border border-border/50 bg-white p-3 shadow-sm lg:hidden">
            <span className="flex items-center gap-2 text-sm font-medium text-ink">
              <SlidersHorizontal className="h-4 w-4 text-mute" /> Refine
            </span>
            <Sheet>
              <SheetTrigger asChild>
                <button className="flex min-h-11 items-center gap-2 rounded-xl bg-gold/10 px-4 text-sm font-medium text-cocoa-deep hover:bg-gold/20">
                  <Filter className="h-4 w-4" /> Filters
                  {hasActiveFilters && <span className="h-2 w-2 rounded-full bg-gold" />}
                </button>
              </SheetTrigger>
              <SheetContent
                side="left"
                className="w-[85vw] max-w-[400px] overflow-y-auto bg-cream p-6"
              >
                <SheetHeader className="mb-8 text-left">
                  <SheetTitle className="font-display text-2xl">Filters</SheetTitle>
                </SheetHeader>
                {filterSidebarContent}
              </SheetContent>
            </Sheet>
          </div>

          <aside className="hidden w-72 shrink-0 lg:block">
            <div className="sticky top-28 rounded-3xl border border-border/50 bg-white p-6 shadow-sm">
              <div className="mb-8 flex items-center justify-between border-b border-border/50 pb-4">
                <h2 className="flex items-center gap-2 font-display text-xl text-ink">
                  <Filter className="h-5 w-5 text-gold" /> Filters
                </h2>
                {hasActiveFilters && (
                  <button
                    onClick={clearFilters}
                    className="text-xs font-semibold text-mute underline hover:text-cocoa"
                  >
                    Reset all
                  </button>
                )}
              </div>
              {filterSidebarContent}
            </div>
          </aside>

          <div className="min-w-0 flex-1">
            <div className="mb-6 flex flex-wrap items-center justify-between gap-3 sm:mb-8">
              <div>
                <h2 className="font-display text-xl text-ink sm:text-2xl">
                  {search.q
                    ? "Search Results"
                    : activeCategory === "All"
                      ? "All Products"
                      : activeCategory}
                </h2>
              </div>
              <Select
                value={search.sort || "featured"}
                onValueChange={(sort) => void updateSearch({ sort: sort as CatalogSort, page: 1 })}
              >
                <SelectTrigger className="h-11 w-[180px] rounded-xl bg-white">
                  <SelectValue placeholder="Sort by" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="featured">Featured</SelectItem>
                  <SelectItem value="newest">New Arrivals</SelectItem>
                  <SelectItem value="price-asc">Price: Low to High</SelectItem>
                  <SelectItem value="price-desc">Price: High to Low</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <Suspense
              fallback={
                <div className="grid grid-cols-2 gap-3 sm:gap-6 lg:grid-cols-3">
                  {Array.from({ length: 6 }, (_, index) => (
                    <div key={index} className="aspect-[4/5] animate-pulse rounded-2xl bg-white" />
                  ))}
                </div>
              }
            >
              <Await promise={productsPromise}>
                {(result) => {
                  if (!result.success) {
                    return (
                      <div
                        role="alert"
                        className="rounded-3xl border border-red-200 bg-white px-6 py-20 text-center"
                      >
                        <h3 className="font-display text-2xl text-ink">
                          The catalog could not be loaded
                        </h3>
                        <p className="mx-auto mt-3 max-w-md text-mute">{result.error}</p>
                        <button
                          onClick={() => window.location.reload()}
                          className="mt-6 min-h-11 rounded-xl bg-cocoa px-7 font-medium text-cream hover:bg-cocoa-deep"
                        >
                          Try again
                        </button>
                      </div>
                    );
                  }

                  const { products, totalPages } = result;

                  if (products.length === 0) {
                    return (
                      <div className="rounded-3xl border border-border/50 bg-white py-20 text-center shadow-sm">
                        <Search className="mx-auto h-10 w-10 text-mute/50" />
                        <h3 className="mt-5 font-display text-2xl text-ink">No products found</h3>
                        <p className="mx-auto mt-2 max-w-md text-mute">
                          Try adjusting or clearing the current filters.
                        </p>
                        {hasActiveFilters && (
                          <button
                            onClick={clearFilters}
                            className="mt-6 min-h-11 rounded-xl bg-cocoa px-7 font-medium text-cream"
                          >
                            Clear filters
                          </button>
                        )}
                      </div>
                    );
                  }

                  return (
                    <>
                      <div className="grid grid-cols-2 gap-3 sm:gap-6 lg:grid-cols-3">
                        {products.map((product) => (
                          <ProductCard key={product.id} product={product} />
                        ))}
                      </div>
                      {totalPages > 1 && (
                        <nav
                          className="mt-10 flex items-center justify-center gap-3"
                          aria-label="Catalog pages"
                        >
                          <button
                            disabled={(search.page || 1) <= 1}
                            onClick={() => void updateSearch({ page: (search.page || 1) - 1 })}
                            className="min-h-11 rounded-xl border border-border bg-white px-5 text-sm font-medium disabled:opacity-40"
                          >
                            Previous
                          </button>
                          <span className="text-sm text-mute">
                            Page {search.page || 1} of {totalPages}
                          </span>
                          <button
                            disabled={(search.page || 1) >= totalPages}
                            onClick={() => void updateSearch({ page: (search.page || 1) + 1 })}
                            className="min-h-11 rounded-xl border border-border bg-white px-5 text-sm font-medium disabled:opacity-40"
                          >
                            Next
                          </button>
                        </nav>
                      )}
                    </>
                  );
                }}
              </Await>
            </Suspense>
          </div>
        </div>
      </div>
    </div>
  );
}
