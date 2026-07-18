import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { insforge } from "../lib/insforge";
import { LayoutGrid, ArrowRight } from "lucide-react";

export const Route = createFileRoute("/categories")({
  head: () => ({
    meta: [
      { title: "Browse Categories | Aronnoo Store" },
      {
        name: "description",
        content:
          "Browse Aronnoo Store by category. From Women Fashion and Beauty & Skincare to Tech Gadgets and Home Decor, find exactly what you need.",
      },
      { property: "og:title", content: "Browse Categories | Aronnoo Store" },
      { property: "og:description", content: "Browse Aronnoo Store by category." },
    ],
    links: [{ rel: "canonical", href: "https://aronnoo.store/categories" }],
  }),
  component: CategoriesPage,
});

type Category = {
  id: string;
  name: string;
  slug: string;
  image_url: string;
  is_active: boolean;
};

// Skeleton Loader Component
function CategorySkeleton() {
  return (
    <div className="relative overflow-hidden rounded-3xl bg-white/50 border border-border/40 aspect-square sm:aspect-[4/5] animate-pulse">
      <div className="absolute inset-0 bg-mute/10" />
      <div className="absolute inset-x-0 bottom-0 p-4 sm:p-6">
        <div className="h-8 w-3/4 bg-mute/20 rounded-lg mb-2" />
        <div className="h-4 w-1/2 bg-mute/20 rounded-md" />
      </div>
    </div>
  );
}

function CategoriesPage() {
  const [categories, setCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    async function load() {
      try {
        // simulate artificial delay for smooth skeleton demonstration (optional)
        // await new Promise(r => setTimeout(r, 800));
        const { data } = await insforge.database
          .from("categories")
          .select("id,name,slug,image_url,is_active")
          .eq("is_active", true)
          .order("name");
        if (data) setCategories(data);
      } catch (err) {
        console.error("Failed to fetch categories");
        setError("Something went wrong while loading categories. Please try again later.");
      } finally {
        setLoading(false);
      }
    }
    load();
  }, []);

  return (
    <div className="bg-cream min-h-screen pb-24">
      {/* Premium Hero Section */}
      <div className="bg-gradient-to-br from-cocoa-deep to-cocoa text-cream py-14 sm:py-20 px-4 text-center relative overflow-hidden">
        <div className="absolute inset-0 opacity-20 bg-[radial-gradient(circle_at_top,_var(--tw-gradient-stops))] from-gold via-transparent to-transparent" />
        <div className="absolute inset-0 opacity-15 [background:radial-gradient(circle_at_20%_20%,rgba(212,175,55,0.45),transparent_28%),radial-gradient(circle_at_80%_0%,rgba(255,255,255,0.18),transparent_24%)]" />
        <div className="relative z-10">
          <h1 className="font-display text-4xl sm:text-5xl md:text-6xl tracking-tight mb-4">
            Our Collections
          </h1>
          <p className="text-cream/80 max-w-lg mx-auto text-sm sm:text-base font-medium">
            Find exactly what you're looking for by browsing our carefully curated premium
            collections.
          </p>
        </div>
      </div>

      <div className="mx-auto max-w-7xl px-4 py-8 sm:py-12 lg:px-8 -mt-8 relative z-20">
        {error ? (
          <div className="col-span-full py-24 px-4 flex flex-col items-center justify-center text-center bg-white rounded-3xl border border-red-200 shadow-sm">
            <div className="w-20 h-20 bg-red-50 rounded-full flex items-center justify-center mb-6">
              <LayoutGrid className="w-8 h-8 text-red-400" />
            </div>
            <h2 className="font-display text-3xl text-ink mb-2">Failed to Load</h2>
            <p className="text-mute max-w-md mx-auto">{error}</p>
          </div>
        ) : loading ? (
          <div className="grid grid-cols-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3 sm:gap-6">
            {/* Render 8 skeletons for grid fill */}
            {[...Array(8)].map((_, i) => (
              <CategorySkeleton key={i} />
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3 sm:gap-6">
            {categories.map((cat) => (
              <Link
                key={cat.id}
                to="/shop"
                search={{ category: cat.name, q: undefined }}
                className="group relative overflow-hidden rounded-2xl sm:rounded-3xl shadow-sm hover:shadow-2xl hover:shadow-cocoa/20 transition-all duration-500 aspect-square sm:aspect-[4/5] flex flex-col justify-end text-white border border-border/30 bg-white"
              >
                <img
                  src={cat.image_url || "/images/categories/accessories.webp"}
                  alt={cat.name}
                  loading="lazy"
                  decoding="async"
                  onError={(e) => {
                    e.currentTarget.src = "/images/categories/accessories.webp";
                  }}
                  className="absolute inset-0 h-full w-full object-cover transition-transform duration-700 ease-out group-hover:scale-110"
                />

                {/* Enhanced Gradient Overlay for readability */}
                <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/40 to-transparent opacity-80 transition-opacity duration-500 group-hover:opacity-95" />

                {/* Content Area with Glassmorphism */}
                <div className="relative z-10 p-2.5 sm:p-6 pb-3 sm:pb-8">
                  <div className="backdrop-blur-md bg-black/20 p-3 sm:p-4 rounded-xl sm:rounded-2xl border border-white/10 transform transition-transform duration-500 group-hover:-translate-y-2">
                    <h3 className="font-display text-base sm:text-2xl md:text-3xl font-semibold mb-1 tracking-normal leading-tight">
                      {cat.name}
                    </h3>
                    <p className="text-xs sm:text-sm text-white/80 font-medium flex items-center gap-1.5 opacity-0 -translate-x-4 transition-all duration-300 group-hover:opacity-100 group-hover:translate-x-0">
                      Explore Collection <ArrowRight className="w-3.5 h-3.5" />
                    </p>
                  </div>
                </div>
              </Link>
            ))}

            {/* Empty State */}
            {categories.length === 0 && (
              <div className="col-span-full py-24 px-4 flex flex-col items-center justify-center text-center bg-white rounded-3xl border border-border/50 shadow-sm">
                <div className="w-20 h-20 bg-cream rounded-full flex items-center justify-center mb-6">
                  <LayoutGrid className="w-8 h-8 text-mute/50" />
                </div>
                <h2 className="font-display text-3xl text-ink mb-2">No Categories Found</h2>
                <p className="text-mute max-w-md mx-auto">
                  We couldn't find any active collections at the moment. Please check back later.
                </p>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
