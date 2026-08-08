import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowRight, BadgeCheck, PackageSearch, ReceiptText, Truck } from "lucide-react";
import { getPublicBootstrapFromMatches, usePublicBootstrap } from "../lib/bootstrap";

export const Route = createFileRoute("/about")({
  head: ({ matches }) => {
    const name = getPublicBootstrapFromMatches(matches)?.settings.store_name || "Online Store";
    return {
      meta: [
        { title: `About | ${name}` },
        {
          name: "description",
          content: `Learn how ${name} presents its live catalog and cash-on-delivery ordering experience.`,
        },
        { property: "og:title", content: `About | ${name}` },
        { property: "og:type", content: "website" },
      ],
      links: [{ rel: "canonical", href: "/about" }],
    };
  },
  component: AboutPage,
});

const capabilities = [
  {
    title: "Live catalog",
    description: "Product availability and prices are read from the store catalog when you browse.",
    icon: PackageSearch,
  },
  {
    title: "Verified checkout",
    description:
      "Stock, delivery zone, discounts, and totals are checked again before an order is committed.",
    icon: BadgeCheck,
  },
  {
    title: "Cash on delivery",
    description: "The active checkout method is cash on delivery, with totals shown in BDT.",
    icon: ReceiptText,
  },
  {
    title: "Order progress",
    description:
      "Signed-in customers can review their orders, while guests can use the private token issued at checkout.",
    icon: Truck,
  },
];

function AboutPage() {
  const { settings } = usePublicBootstrap();
  const storeName = settings.store_name || "Online Store";
  return (
    <div className="min-h-screen bg-cream pb-20">
      <section className="overflow-hidden rounded-b-3xl bg-cocoa-deep px-4 py-20 text-cream sm:py-28">
        <div className="mx-auto max-w-5xl">
          <p className="text-sm font-bold uppercase tracking-[0.2em] text-gold">About the store</p>
          <h1 className="mt-5 max-w-4xl font-display text-5xl font-bold leading-[0.95] sm:text-7xl">
            A straightforward way to browse and order from {storeName}.
          </h1>
          <p className="mt-7 max-w-2xl text-base leading-relaxed text-cream/75 sm:text-lg">
            This storefront shows the products, delivery options, and store details currently
            configured by its administrators. Information that has not been configured is not
            invented or displayed as a promise.
          </p>
          <Link
            to="/shop"
            search={{ category: "All", q: "" }}
            className="mt-8 inline-flex min-h-12 items-center gap-2 rounded-xl bg-gold px-6 font-bold text-cocoa-deep"
          >
            Browse the catalog <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>
      </section>

      <section
        className="mx-auto max-w-6xl px-4 py-14 sm:py-20"
        aria-labelledby="store-capabilities"
      >
        <div className="max-w-2xl">
          <h2
            id="store-capabilities"
            className="font-display text-4xl font-bold text-ink sm:text-5xl"
          >
            What the storefront supports
          </h2>
          <p className="mt-3 leading-relaxed text-mute">
            These descriptions reflect implemented customer journeys, not promotional guarantees.
          </p>
        </div>
        <div className="mt-9 grid gap-4 sm:grid-cols-2">
          {capabilities.map(({ title, description, icon: Icon }) => (
            <article
              key={title}
              className="rounded-2xl border border-border/70 bg-white p-6 shadow-sm"
            >
              <span className="grid h-12 w-12 place-items-center rounded-2xl bg-gold/15 text-cocoa-deep">
                <Icon className="h-5 w-5" aria-hidden="true" />
              </span>
              <h3 className="mt-5 font-display text-2xl font-bold text-ink">{title}</h3>
              <p className="mt-2 leading-relaxed text-mute">{description}</p>
            </article>
          ))}
        </div>
      </section>
    </div>
  );
}
