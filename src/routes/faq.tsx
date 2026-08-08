import * as Accordion from "@radix-ui/react-accordion";
import { createFileRoute, Link } from "@tanstack/react-router";
import { ChevronDown, Mail } from "lucide-react";
import { getPublicBootstrapFromMatches, usePublicBootstrap } from "../lib/bootstrap";

export const Route = createFileRoute("/faq")({
  head: ({ matches }) => {
    const name = getPublicBootstrapFromMatches(matches)?.settings.store_name || "Online Store";
    return {
      meta: [
        { title: `Frequently Asked Questions | ${name}` },
        {
          name: "description",
          content: `Answers about ordering, delivery, accounts, and returns at ${name}.`,
        },
        { property: "og:title", content: `Frequently Asked Questions | ${name}` },
      ],
      links: [{ rel: "canonical", href: "/faq" }],
    };
  },
  component: FAQPage,
});

function FAQPage() {
  const { settings } = usePublicBootstrap();
  const questions = [
    {
      q: "Which payment method is available?",
      a: "The active checkout method is cash on delivery. Orders and delivery charges are shown in BDT before confirmation.",
    },
    {
      q: "How are delivery charges and estimates calculated?",
      a: "Checkout displays the delivery zones currently configured by the store. The selected zone determines the authoritative delivery charge; only configured estimates are shown.",
    },
    {
      q: "Do I need an account to order?",
      a: "No. Guest checkout issues a private tracking token once. Signed-in customers can also see owner-scoped order history in My Orders.",
    },
    {
      q: "Can I review a product?",
      a: "Signed-in customers can review a product only after an order containing that product is marked delivered. One verified review is allowed per product in an order.",
    },
    ...(settings.return_policy_enabled && settings.return_window_days
      ? [
          {
            q: "Can I request a return?",
            a: `A signed-in customer can request review of an eligible delivered order within the configured ${settings.return_window_days}-day window. A request does not restore inventory until the item is physically received and processed.`,
          },
        ]
      : []),
    {
      q: "How can I track a guest order?",
      a: "Use the order reference and the private guest tracking token issued after checkout. Tracking returns status information only and does not reveal delivery address or phone details.",
    },
  ];

  return (
    <div className="min-h-screen bg-cream pb-20">
      <header className="bg-cocoa-deep px-4 py-16 text-center text-cream sm:py-20">
        <h1 className="font-display text-5xl font-bold sm:text-6xl">Frequently asked questions</h1>
        <p className="mx-auto mt-3 max-w-2xl text-cream/75">
          Answers based on the features and policies currently configured in the store.
        </p>
      </header>
      <div className="mx-auto max-w-3xl px-4 py-10 sm:py-14">
        <Accordion.Root type="single" collapsible className="space-y-3">
          {questions.map((item, index) => (
            <Accordion.Item
              key={item.q}
              value={`item-${index}`}
              className="overflow-hidden rounded-2xl border border-border bg-white shadow-sm"
            >
              <Accordion.Header>
                <Accordion.Trigger className="group flex min-h-14 w-full items-center justify-between gap-4 p-4 text-left font-bold text-ink sm:p-5">
                  {item.q}
                  <ChevronDown
                    className="h-5 w-5 shrink-0 text-gold transition-transform group-data-[state=open]:rotate-180"
                    aria-hidden="true"
                  />
                </Accordion.Trigger>
              </Accordion.Header>
              <Accordion.Content className="overflow-hidden data-[state=closed]:animate-accordion-up data-[state=open]:animate-accordion-down">
                <p className="border-t border-border px-4 py-5 leading-relaxed text-mute sm:px-5">
                  {item.a}
                </p>
              </Accordion.Content>
            </Accordion.Item>
          ))}
        </Accordion.Root>
        <section className="mt-8 rounded-3xl border border-border bg-white p-6 text-center sm:p-8">
          <h2 className="font-display text-2xl font-bold text-ink">
            Need help with a specific order?
          </h2>
          <p className="mt-2 text-mute">
            Use the contact form and include your order reference. Do not send your guest tracking
            token.
          </p>
          <Link
            to="/contact"
            className="mt-5 inline-flex min-h-11 items-center gap-2 rounded-xl bg-cocoa-deep px-5 font-bold text-cream"
          >
            <Mail className="h-4 w-4" aria-hidden="true" /> Contact the store
          </Link>
        </section>
      </div>
    </div>
  );
}
