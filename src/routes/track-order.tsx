import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import type { FormEvent } from "react";
import { getClientAccessToken } from "../lib/insforge";
import { trackOrder } from "../lib/order-tracking.server";

export const Route = createFileRoute("/track-order")({
  head: () => ({
    meta: [
      { title: "Track order | Aronnoo Store" },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  component: TrackOrderPage,
});

type PublicOrderStatus = {
  reference: string;
  status: string;
  trackingId: string | null;
  courierStatus: string;
  updatedAt: string;
};

function TrackOrderPage() {
  const [reference, setReference] = useState("");
  const [guestToken, setGuestToken] = useState("");
  const [result, setResult] = useState<PublicOrderStatus | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setLoading(true);
    setError("");
    setResult(null);
    try {
      const response = await trackOrder({
        data: {
          authToken: getClientAccessToken(),
          orderReference: reference.trim(),
          guestToken: guestToken.trim() || undefined,
        },
      });
      if (!response.success) throw new Error(response.error);
      setResult(response.order);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Order tracking is unavailable.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="min-h-[70vh] bg-cream px-4 py-14 sm:py-20">
      <section className="mx-auto max-w-xl rounded-3xl border border-border/60 bg-white p-6 shadow-sm sm:p-9">
        <h1 className="font-display text-3xl text-ink sm:text-4xl">Track your order</h1>
        <p className="mt-3 text-sm leading-6 text-mute">
          Signed-in customers need only the order reference. Guest orders also require the private
          tracking token shown once after checkout.
        </p>

        <form className="mt-8 space-y-5" onSubmit={submit}>
          <label className="block text-sm font-semibold text-ink">
            Order reference
            <input
              required
              value={reference}
              onChange={(event) => setReference(event.target.value)}
              autoComplete="off"
              className="mt-2 min-h-12 w-full rounded-xl border border-border bg-white px-4 font-mono text-sm focus:border-gold focus:outline-none focus:ring-4 focus:ring-gold/10"
            />
          </label>
          <label className="block text-sm font-semibold text-ink">
            Guest tracking token (guest orders only)
            <input
              value={guestToken}
              onChange={(event) => setGuestToken(event.target.value)}
              autoComplete="off"
              className="mt-2 min-h-12 w-full rounded-xl border border-border bg-white px-4 font-mono text-sm focus:border-gold focus:outline-none focus:ring-4 focus:ring-gold/10"
            />
          </label>
          <button
            type="submit"
            disabled={loading}
            className="min-h-12 w-full rounded-xl bg-cocoa-deep px-6 font-semibold text-cream disabled:cursor-not-allowed disabled:opacity-60"
          >
            {loading ? "Checking…" : "Track order"}
          </button>
        </form>

        {error ? (
          <p className="mt-6 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700" role="alert">
            {error}
          </p>
        ) : null}

        {result ? (
          <div className="mt-6 rounded-xl border border-gold/30 bg-gold/10 p-5" aria-live="polite">
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-mute">Current status</p>
            <p className="mt-1 text-xl font-bold capitalize text-ink">
              {result.status.replaceAll("_", " ")}
            </p>
            {result.trackingId ? (
              <p className="mt-3 text-sm text-mute">
                Courier tracking: <span className="font-mono text-ink">{result.trackingId}</span>
              </p>
            ) : null}
            <p className="mt-3 text-xs text-mute">
              Updated {new Date(result.updatedAt).toLocaleString()}
            </p>
          </div>
        ) : null}
      </section>
    </main>
  );
}
