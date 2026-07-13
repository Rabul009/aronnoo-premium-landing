import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { insforge } from "../lib/insforge";
import { ProductCard } from "../components/ProductCard";
import { Product } from "../types";
import { Filter, Search, SlidersHorizontal, X } from "lucide-react";
import { Input } from "../components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "../components/ui/select";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "../components/ui/sheet";
import { trackEvent } from "../lib/tracking";

export const Route = createFileRoute("/shop")({
  validateSearch: (search) => ({
    category: typeof search.category === "string" ? search.category : undefined,
    q: typeof search.q === "string" ? search.q : undefined,
  }),
  head: () => ({
    meta: [
      { title: "Shop Premium Collection | Aronnoo Store" },
      {
        name: "description",
        content:
          "Explore the full collection of Aronnoo Store's premium lifestyle products. Filter by category, price, and find your next favorite item.",
      },
      { property: "og:title", content: "Shop Premium Collection | Aronnoo Store" },
      {
        property: "og:description",
        content: "Explore the full collection of Aronnoo Store's premium lifestyle products.",
      },
    ],
  }),
  component: ShopPage,
});

// ── PERFORMANCE: Global caches for instant navigation ──
let _cachedCategories: { name: string }[] | null = null;
let _cachedProducts: Product[] | null = null;
let _cachedProductQueryStr: string = "";

function ShopPage() {
  const routeSearch = Route.useSearch();
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<{ name: string }[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeCategory, setActiveCategory] = useState(routeSearch.category || "All");
  const [searchQuery, setSearchQuery] = useState(routeSearch.q || "");
  const [sortBy, setSortBy] = useState("featured");

  // Price range state
  const [minPrice, setMinPrice] = useState<string>("");
  const [maxPrice, setMaxPrice] = useState<string>("");

  // ── PERFORMANCE: Cache categories globally ──
  useEffect(() => {
    if (_cachedCategories) {
      setCategories(_cachedCategories);
      return;
    }
    async function fetchCategories() {
      const { data } = await insforge.database
        .from("categories")
        .select("name")
        .eq("is_active", true)
        .order("name");
      if (data) {
        _cachedCategories = data;
        setCategories(data);
      }
    }
    fetchCategories();
  }, []);

  useEffect(() => {
    setActiveCategory(routeSearch.category || "All");
    setSearchQuery(routeSearch.q || "");
  }, [routeSearch.category, routeSearch.q]);

  useEffect(() => {
    async function fetchProducts(isBackground = false) {
      // Create a unique cache key for current filter state
      const queryStr = `${activeCategory}-${searchQuery}-${minPrice}-${maxPrice}-${sortBy}`;

      // If we have cached products for exactly this filter state, show them instantly
      if (!isBackground && _cachedProducts && _cachedProductQueryStr === queryStr) {
        setProducts(_cachedProducts);
        setLoading(false);
        // We still let the background fetch run to get fresh data
      } else if (!isBackground) {
        setLoading(true);
      }

      try {
        let query = insforge.database
          .from("products")
          .select(
            "id,name,price,compare_price,category,image_url,images,badge,stock,is_active,created_at",
          )
          .neq("is_active", false);

        if (activeCategory !== "All") {
          query = query.ilike("category", `%${activeCategory}%`);
        }

        if (searchQuery) {
          query = query.ilike("name", `%${searchQuery}%`);
        }

        // Validate & normalize price range: swap if min > max
        let effectiveMin = minPrice;
        let effectiveMax = maxPrice;
        if (
          effectiveMin && !isNaN(Number(effectiveMin)) &&
          effectiveMax && !isNaN(Number(effectiveMax)) &&
          Number(effectiveMin) > Number(effectiveMax)
        ) {
          effectiveMin = maxPrice;
          effectiveMax = minPrice;
        }

        if (effectiveMin && !isNaN(Number(effectiveMin))) {
          query = query.gte("price", Number(effectiveMin));
        }

        if (effectiveMax && !isNaN(Number(effectiveMax))) {
          query = query.lte("price", Number(effectiveMax));
        }

        if (sortBy === "price-asc") {
          query = query.order("price", { ascending: true });
        } else if (sortBy === "price-desc") {
          query = query.order("price", { ascending: false });
        } else {
          // featured or newest
          query = query.order("created_at", { ascending: false });
        }

        const { data, error } = await query;

        if (error) throw error;

        // Cache the result for this specific query state
        _cachedProducts = data || [];
        _cachedProductQueryStr = queryStr;

        setProducts(data || []);

        if (searchQuery) {
          trackEvent({
            eventName: "Search",
            payload: {
              search_string: searchQuery,
            },
          });
        }
      } catch (err) {
        console.error("Failed to fetch products", err);
      } finally {
        if (!isBackground) setLoading(false);
      }
    }

    const timer = setTimeout(() => {
      fetchProducts();
    }, 300);

    return () => clearTimeout(timer);
  }, [activeCategory, searchQuery, sortBy, minPrice, maxPrice]);

  const clearFilters = () => {
    setActiveCategory("All");
    setMinPrice("");
    setMaxPrice("");
    setSearchQuery("");
  };

  const hasActiveFilters =
    activeCategory !== "All" || minPrice !== "" || maxPrice !== "" || searchQuery !== "";

  const filterSidebarContent = (
    <div className="space-y-8">
      <div>
        <h3 className="font-semibold text-ink mb-4 flex items-center justify-between">
          Categories
          {activeCategory !== "All" && (
            <button
              onClick={() => setActiveCategory("All")}
              className="text-xs text-mute hover:text-gold transition"
            >
              Clear
            </button>
          )}
        </h3>
        <ul className="space-y-2">
          <li>
            <button
              onClick={() => setActiveCategory("All")}
              className={`text-sm transition flex items-center w-full text-left py-2 px-3 rounded-xl ${
                activeCategory === "All"
                  ? "bg-gold/10 text-cocoa-deep font-medium"
                  : "text-mute hover:bg-cream hover:text-ink"
              }`}
            >
              All Categories
            </button>
          </li>
          {categories.map((cat) => (
            <li key={cat.name}>
              <button
                onClick={() => setActiveCategory(cat.name)}
                className={`text-sm transition flex items-center w-full text-left py-2 px-3 rounded-xl ${
                  activeCategory === cat.name
                    ? "bg-gold/10 text-cocoa-deep font-medium"
                    : "text-mute hover:bg-cream hover:text-ink"
                }`}
              >
                {cat.name}
              </button>
            </li>
          ))}
        </ul>
      </div>

      <div>
        <h3 className="font-semibold text-ink mb-4 flex items-center justify-between">
          Price Range
          {(minPrice || maxPrice) && (
            <button
              onClick={() => {
                setMinPrice("");
                setMaxPrice("");
              }}
              className="text-xs text-mute hover:text-gold transition"
            >
              Clear
            </button>
          )}
        </h3>
        <div className="flex items-center gap-3 text-sm text-mute">
          <div className="relative w-full">
            <span className="absolute left-3 top-1/2 -translate-y-1/2 text-mute">৳</span>
            <Input
              type="number"
              value={minPrice}
              onChange={(e) => setMinPrice(e.target.value)}
              min="0"
              placeholder="Min"
              className="w-full pl-7 rounded-xl border-border focus-visible:ring-gold"
            />
          </div>
          <span>-</span>
          <div className="relative w-full">
            <span className="absolute left-3 top-1/2 -translate-y-1/2 text-mute">৳</span>
            <Input
              type="number"
              value={maxPrice}
              onChange={(e) => setMaxPrice(e.target.value)}
              min="0"
              placeholder="Max"
              className="w-full pl-7 rounded-xl border-border focus-visible:ring-gold"
            />
          </div>
        </div>
      </div>
    </div>
  );

  return (
    <div className="bg-cream min-h-screen pb-20">
      {/* Header Banner */}
      <div className="bg-gradient-to-br from-cocoa-deep to-cocoa text-cream py-12 sm:py-20 px-4 text-center relative overflow-hidden">
        <div className="absolute inset-0 opacity-20 bg-[radial-gradient(circle_at_center,_var(--tw-gradient-stops))] from-gold via-transparent to-transparent" />
        <h1 className="relative font-display text-3xl sm:text-5xl md:text-6xl tracking-tight z-10">
          Shop All
        </h1>
        <p className="relative mt-3 sm:mt-4 text-cream/80 max-w-lg mx-auto text-base sm:text-lg z-10 font-light">
          Explore our curated collection of premium lifestyle products designed for everyday
          elegance.
        </p>
      </div>

      <div className="mx-auto max-w-7xl px-4 py-12 lg:px-8">
        {/* Search Bar - Top Level */}
        <div className="mb-6 sm:mb-10 max-w-2xl mx-auto -mt-10 sm:-mt-20 relative z-20">
          <div className="relative">
            <Search className="absolute left-3.5 sm:left-4 top-1/2 -translate-y-1/2 text-mute h-4 w-4 sm:h-5 sm:w-5" />
            <Input
              type="text"
              placeholder="Search products..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-10 sm:pl-12 pr-10 sm:pr-12 py-5 sm:py-7 rounded-xl sm:rounded-2xl bg-white border-border/30 shadow-lg text-base sm:text-lg focus-visible:ring-gold transition-all duration-300 hover:shadow-xl"
            />
            {searchQuery && (
              <button
                onClick={() => setSearchQuery("")}
                className="absolute right-3.5 sm:right-4 top-1/2 -translate-y-1/2 text-mute hover:text-ink p-1.5 rounded-full hover:bg-cream transition"
              >
                <X className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
              </button>
            )}
          </div>
        </div>

        <div className="flex flex-col lg:flex-row gap-8 lg:gap-12">
          {/* Mobile Filter Sheet */}
          <div className="lg:hidden flex justify-between items-center bg-white p-3 sm:p-4 rounded-xl sm:rounded-2xl border border-border/50 shadow-sm">
            <span className="font-medium text-ink flex items-center gap-2 text-sm sm:text-base">
              <SlidersHorizontal className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-mute" />
              Refine
            </span>
            <Sheet>
              <SheetTrigger asChild>
                <button className="flex items-center gap-1.5 sm:gap-2 text-xs sm:text-sm font-medium text-cocoa-deep bg-gold/10 hover:bg-gold/20 transition-colors px-3 sm:px-4 py-2 sm:py-2.5 rounded-lg sm:rounded-xl">
                  <Filter className="h-3.5 w-3.5 sm:h-4 sm:w-4" /> Filters{" "}
                  {hasActiveFilters && <span className="w-1.5 h-1.5 sm:w-2 sm:h-2 rounded-full bg-gold ml-0.5 sm:ml-1"></span>}
                </button>
              </SheetTrigger>
              <SheetContent
                side="left"
                className="w-[85vw] max-w-[400px] overflow-y-auto bg-cream border-r-border/50 p-6"
              >
                <SheetHeader className="mb-8 text-left">
                  <SheetTitle className="font-display text-2xl">Filters</SheetTitle>
                </SheetHeader>
                {filterSidebarContent}
              </SheetContent>
            </Sheet>
          </div>

          {/* Desktop Sidebar / Filters */}
          <aside className="hidden lg:block w-72 shrink-0">
            <div className="bg-white p-6 rounded-3xl border border-border/50 shadow-sm sticky top-28">
              <div className="flex items-center justify-between mb-8 pb-4 border-b border-border/50">
                <h2 className="font-display text-xl flex items-center gap-2 text-ink">
                  <Filter className="h-5 w-5 text-gold" />
                  Filters
                </h2>
                {hasActiveFilters && (
                  <button
                    onClick={clearFilters}
                    className="text-xs font-semibold text-mute hover:text-cocoa transition underline underline-offset-4"
                  >
                    Reset All
                  </button>
                )}
              </div>
              {filterSidebarContent}
            </div>
          </aside>

          {/* Product Grid */}
          <div className="flex-1">
            <div className="mb-6 sm:mb-8 flex flex-wrap items-center justify-between gap-3 sm:gap-4">
              <div className="flex items-center gap-2 sm:gap-4">
                <h2 className="text-xl sm:text-2xl font-display text-ink hidden sm:block">
                  {searchQuery
                    ? "Search Results"
                    : activeCategory === "All"
                      ? "All Products"
                      : activeCategory}
                </h2>
                <span className="text-xs sm:text-sm font-medium bg-white text-mute px-3 sm:px-4 py-1.5 rounded-full border border-border/50 shadow-sm">
                  {products.length} {products.length === 1 ? "Product" : "Products"}
                </span>
              </div>

              <div className="flex items-center gap-2 sm:gap-3 bg-white border border-border/50 rounded-lg sm:rounded-xl p-1 sm:p-1.5 shadow-sm">
                <Select value={sortBy} onValueChange={setSortBy}>
                  <SelectTrigger className="w-[140px] sm:w-[200px] border-none shadow-none focus:ring-0 text-xs sm:text-sm font-medium bg-transparent h-8 sm:h-10">
                    <SelectValue placeholder="Sort by" />
                  </SelectTrigger>
                  <SelectContent className="rounded-xl border-border/50 shadow-lg bg-white">
                    <SelectItem value="featured" className="rounded-lg cursor-pointer">
                      Featured
                    </SelectItem>
                    <SelectItem value="newest" className="rounded-lg cursor-pointer">
                      Newest Arrivals
                    </SelectItem>
                    <SelectItem value="price-asc" className="rounded-lg cursor-pointer">
                      Price: Low to High
                    </SelectItem>
                    <SelectItem value="price-desc" className="rounded-lg cursor-pointer">
                      Price: High to Low
                    </SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            {loading ? (
              <div className="grid grid-cols-2 gap-3 sm:gap-6 lg:grid-cols-3 xl:grid-cols-3">
                {[...Array(6)].map((_, i) => (
                  <div
                    key={i}
                    className="aspect-[4/5] rounded-2xl sm:rounded-3xl bg-white border border-border/50 shadow-sm animate-pulse p-2 sm:p-4 flex flex-col"
                  >
                    <div className="flex-1 bg-cream/80 rounded-xl sm:rounded-2xl mb-2 sm:mb-4" />
                    <div className="h-3 sm:h-4 bg-cream/80 rounded w-2/3 mb-1.5 sm:mb-2" />
                    <div className="h-2 sm:h-3 bg-cream/80 rounded w-1/3 mb-2 sm:mb-4" />
                    <div className="h-8 sm:h-10 bg-cream/80 rounded-lg sm:rounded-xl w-full mt-auto" />
                  </div>
                ))}
              </div>
            ) : products.length > 0 ? (
              <div className="grid grid-cols-2 gap-3 sm:gap-6 lg:grid-cols-3 xl:grid-cols-3">
                {products.map((product) => (
                  <ProductCard key={product.id} product={product} />
                ))}
              </div>
            ) : (
              <div className="py-24 text-center bg-white rounded-3xl border border-border/50 shadow-sm mt-4">
                <div className="mx-auto w-24 h-24 mb-6 rounded-full bg-cream flex items-center justify-center">
                  <Search className="w-10 h-10 text-mute/50" />
                </div>
                <h3 className="font-display text-2xl text-ink mb-2">No products found</h3>
                <p className="text-mute max-w-md mx-auto mb-8">
                  We couldn't find any products matching your current filters. Try adjusting your
                  search or clearing your filters.
                </p>
                <button
                  onClick={clearFilters}
                  className="inline-flex items-center justify-center bg-cocoa text-cream px-8 py-3 rounded-xl font-medium hover:bg-cocoa-deep transition active:scale-95 shadow-md shadow-cocoa/20"
                >
                  Clear All Filters
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
