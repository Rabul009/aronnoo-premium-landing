import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { trackOrder } from "../lib/order-tracking.server";
import { FeatureRouteError } from "../components/FeatureRouteError";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Loader2, Search } from "lucide-react";
import { toast } from "sonner";

const trackingFormSchema = z.object({
  reference: z.string().trim().uuid("Enter a valid order reference."),
  guestToken: z
    .string()
    .trim()
    .refine(
      (value) => !value || /^[a-f0-9]{64}$/i.test(value),
      "Enter the complete tracking token.",
    ),
});
type TrackingFormValues = z.infer<typeof trackingFormSchema>;

export const Route = createFileRoute("/track-order")({
  head: () => ({
    meta: [
      { title: "Track order | Online Store" },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  component: TrackOrderPage,
  errorComponent: FeatureRouteError,
});

type PublicOrderStatus = {
  reference: string;
  status: string;
  trackingId: string | null;
  courierStatus: string;
  updatedAt: string;
};

function TrackOrderPage() {
  const [result, setResult] = useState<PublicOrderStatus | null>(null);
  const [error, setError] = useState("");
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<TrackingFormValues>({
    resolver: zodResolver(trackingFormSchema),
    defaultValues: { reference: "", guestToken: "" },
  });

  async function submit(values: TrackingFormValues) {
    setError("");
    setResult(null);
    try {
      const response = await trackOrder({
        data: {
          orderReference: values.reference,
          guestToken: values.guestToken || undefined,
        },
      });
      if (!response.success) throw new Error(response.error);
      setResult(response.order);
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : "Order tracking is unavailable.";
      setError(message);
      toast.error(message);
    }
  }

  return (
    <section className="min-h-[70vh] bg-cream px-4 py-14 sm:py-20">
      <section className="mx-auto max-w-xl rounded-3xl border border-border/60 bg-white p-6 shadow-sm sm:p-9">
        <h1 className="font-display text-3xl text-ink sm:text-4xl">Track your order</h1>
        <p className="mt-3 text-sm leading-6 text-mute">
          Signed-in customers need only the order reference. Guest orders also require the private
          tracking token shown once after checkout.
        </p>

        <form className="mt-8 space-y-5" onSubmit={handleSubmit(submit)} noValidate>
          <label className="block text-sm font-semibold text-ink">
            Order reference
            <input
              autoComplete="off"
              aria-invalid={Boolean(errors.reference)}
              aria-describedby={errors.reference ? "tracking-reference-error" : undefined}
              className="mt-2 min-h-12 w-full rounded-xl border border-border bg-white px-4 font-mono text-sm focus:border-gold focus:outline-none focus:ring-4 focus:ring-gold/10"
              {...register("reference")}
            />
            {errors.reference && (
              <span id="tracking-reference-error" className="mt-2 block text-sm text-red-700">
                {errors.reference.message}
              </span>
            )}
          </label>
          <label className="block text-sm font-semibold text-ink">
            Guest tracking token (guest orders only)
            <input
              autoComplete="off"
              aria-invalid={Boolean(errors.guestToken)}
              aria-describedby={errors.guestToken ? "tracking-token-error" : undefined}
              className="mt-2 min-h-12 w-full rounded-xl border border-border bg-white px-4 font-mono text-sm focus:border-gold focus:outline-none focus:ring-4 focus:ring-gold/10"
              {...register("guestToken")}
            />
            {errors.guestToken && (
              <span id="tracking-token-error" className="mt-2 block text-sm text-red-700">
                {errors.guestToken.message}
              </span>
            )}
          </label>
          <button
            type="submit"
            disabled={isSubmitting}
            className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-cocoa-deep px-6 font-semibold text-cream disabled:cursor-not-allowed disabled:opacity-60"
          >
            {isSubmitting ? (
              <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin" />
            ) : (
              <Search aria-hidden="true" className="h-4 w-4" />
            )}
            {isSubmitting ? "Checking…" : "Track order"}
          </button>
        </form>

        {error ? (
          <p
            className="mt-6 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700"
            role="alert"
          >
            {error}
          </p>
        ) : null}

        {result ? (
          <div className="mt-6 rounded-xl border border-gold/30 bg-gold/10 p-5" aria-live="polite">
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-mute">
              Current status
            </p>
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
    </section>
  );
}
