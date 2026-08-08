import { createFileRoute, Link, defer, Await } from "@tanstack/react-router";
import { Suspense } from "react";
import { ArrowRight, LayoutGrid } from "lucide-react";
import { ProductCard } from "../components/ProductCard";
import { ResponsiveProductImage } from "../components/ResponsiveProductImage";
import { FeatureRouteError } from "../components/FeatureRouteError";
import { getPublicBootstrapFromMatches, usePublicBootstrap } from "../lib/bootstrap";
import { homeCatalogQueryOptions } from "../lib/queryOptions";
import type { Product } from "../types";

export const Route = createFileRoute("/")({
  errorComponent: FeatureRouteError,
  head: ({ matches }) => {
    const settings = getPublicBootstrapFromMatches(matches)?.settings;
    const storeName = settings?.store_name || "Online Store";
    const origin = settings?.site_origin || "";
    const description = `Browse the current ${storeName} catalog and discover newly added products.`;
    return {
      meta: [
        { title: `${storeName} | Home` },
        { name: "description", content: description },
        { property: "og:title", content: storeName },
        { property: "og:description", content: description },
        { property: "og:type", content: "website" },
        ...(origin ? [{ property: "og:url", content: `${origin}/` }] : []),
      ],
      links: [{ rel: "canonical", href: origin ? `${origin}/` : "/" }],
    };
  },
  loader: ({ context }) => {
    const catalogPromise = context.queryClient
      .ensureQueryData(homeCatalogQueryOptions())
      .then((result) => {
        return {
          categories: result.categories.map((c) => ({
            id: String(c.id),
            name: String(c.name),
            image_url: c.image_url ? String(c.image_url) : null,
          })),
          products: result.products,
        };
      });

    return {
      catalogPromise: defer(catalogPromise),
    };
  },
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

function Index() {
  const { catalogPromise } = Route.useLoaderData() as unknown as {
    catalogPromise: Promise<HomeCatalog>;
  };
  const { settings } = usePublicBootstrap();
  const storeName = settings.store_name || "Online Store";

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
              {storeName}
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
        <Suspense
          fallback={
            <>
              <section aria-labelledby="home-categories-title">
                <div className="flex items-end justify-between gap-4">
                  <div>
                    <h2
                      id="home-categories-title"
                      className="font-display text-3xl text-ink sm:text-4xl"
                    >
                      Shop by category
                    </h2>
                    <p className="mt-2 text-sm text-mute">
                      Only active store categories are shown.
                    </p>
                  </div>
                </div>
                <div className="mt-8 grid grid-cols-2 gap-4 md:grid-cols-4">
                  {Array.from({ length: 4 }).map((_, index) => (
                    <div key={index} className="min-h-40 animate-pulse rounded-2xl bg-beige" />
                  ))}
                </div>
              </section>
              <section aria-labelledby="new-arrivals-title">
                <div className="flex items-end justify-between gap-4">
                  <div>
                    <h2
                      id="new-arrivals-title"
                      className="font-display text-3xl text-ink sm:text-4xl"
                    >
                      New arrivals
                    </h2>
                    <p className="mt-2 text-sm text-mute">Recently added active products.</p>
                  </div>
                </div>
                <div className="mt-8 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
                  {Array.from({ length: 8 }).map((_, index) => (
                    <div key={index} className="h-80 animate-pulse rounded-2xl bg-beige" />
                  ))}
                </div>
              </section>
            </>
          }
        >
          <Await promise={catalogPromise}>
            {(catalog) => (
              <>
                <section aria-labelledby="home-categories-title">
                  <div className="flex items-end justify-between gap-4">
                    <div>
                      <h2
                        id="home-categories-title"
                        className="font-display text-3xl text-ink sm:text-4xl"
                      >
                        Shop by category
                      </h2>
                      <p className="mt-2 text-sm text-mute">
                        Only active store categories are shown.
                      </p>
                    </div>
                    <Link
                      to="/categories"
                      className="inline-flex min-h-11 min-w-11 items-center justify-center px-2 text-sm font-semibold text-cocoa transition hover:text-gold"
                    >
                      View all
                    </Link>
                  </div>
                  {catalog.categories.length ? (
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
                      <h2
                        id="new-arrivals-title"
                        className="font-display text-3xl text-ink sm:text-4xl"
                      >
                        New arrivals
                      </h2>
                      <p className="mt-2 text-sm text-mute">Recently added active products.</p>
                    </div>
                    <Link
                      to="/shop"
                      search={{ category: undefined, q: undefined }}
                      className="inline-flex min-h-11 min-w-11 items-center justify-center px-2 text-sm font-semibold text-cocoa transition hover:text-gold"
                    >
                      View catalog
                    </Link>
                  </div>
                  {catalog.products.length ? (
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
          </Await>
        </Suspense>
      </div>
    </div>
  );
}

function CategoryCard({ category }: { category: Category }) {
  return (
    <Link
      to="/shop"
      search={{ category: category.name, q: undefined }}
      className="group relative overflow-hidden rounded-2xl bg-beige"
    >
      <div className="aspect-square w-full">
        {category.image_url ? (
          <ResponsiveProductImage
            src={category.image_url}
            alt={category.name}
            widths={[320, 480, 640]}
            sizes="(max-width: 767px) 50vw, 25vw"
            className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center bg-cocoa-deep/5">
            <LayoutGrid className="h-10 w-10 text-mute/30" />
          </div>
        )}
      </div>
      <div className="absolute inset-0 flex items-end bg-gradient-to-t from-black/60 to-transparent p-4">
        <h3 className="font-display text-lg text-white">{category.name}</h3>
      </div>
    </Link>
  );
}
