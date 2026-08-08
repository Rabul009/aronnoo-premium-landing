import { createFileRoute, Link } from "@tanstack/react-router";
import { CheckCircle2, Loader2, MailX } from "lucide-react";
import { useState } from "react";
import { z } from "zod";
import { unsubscribeNewsletter } from "../lib/newsletter.server";

const searchSchema = z.object({
  email: z.string().email().max(254).catch(""),
  expires: z.coerce.number().int().safe().catch(0),
  signature: z
    .string()
    .regex(/^[a-f0-9]{64}$/i)
    .catch(""),
});

export const Route = createFileRoute("/unsubscribe")({
  validateSearch: (search) => searchSchema.parse(search),
  head: () => ({
    meta: [
      { title: "Unsubscribe | Online Store" },
      { name: "robots", content: "noindex, nofollow, noarchive" },
    ],
  }),
  component: UnsubscribePage,
});

function UnsubscribePage() {
  const search = Route.useSearch();
  const [state, setState] = useState<"idle" | "pending" | "success">("idle");
  const [error, setError] = useState("");
  const isValidLink = Boolean(search.email && search.expires && search.signature);

  async function unsubscribe() {
    if (!isValidLink || state === "pending") return;
    setState("pending");
    setError("");
    const result = await unsubscribeNewsletter({ data: search });
    if (result.success) setState("success");
    else {
      setState("idle");
      setError(result.error);
    }
  }

  return (
    <div className="grid min-h-[70vh] place-items-center bg-cream px-4 py-16">
      <section className="w-full max-w-lg rounded-3xl border border-border bg-white p-7 text-center shadow-sm sm:p-10">
        {state === "success" ? (
          <>
            <CheckCircle2 className="mx-auto h-12 w-12 text-emerald-600" aria-hidden="true" />
            <h1 className="mt-5 font-display text-3xl font-bold text-ink">You are unsubscribed</h1>
            <p className="mt-2 text-mute">This address will no longer receive store updates.</p>
          </>
        ) : (
          <>
            <MailX className="mx-auto h-12 w-12 text-gold" aria-hidden="true" />
            <h1 className="mt-5 font-display text-3xl font-bold text-ink">Stop store updates</h1>
            <p className="mt-2 text-mute">
              {isValidLink
                ? `Unsubscribe ${search.email} from future store update emails?`
                : "This unsubscribe link is incomplete or invalid."}
            </p>
            {error && (
              <p className="mt-4 text-sm text-red-700" role="alert">
                {error}
              </p>
            )}
            <button
              type="button"
              disabled={!isValidLink || state === "pending"}
              onClick={() => void unsubscribe()}
              className="mt-6 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-cocoa-deep px-5 font-bold text-cream disabled:opacity-50"
            >
              {state === "pending" && (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              )}
              Unsubscribe
            </button>
          </>
        )}
        <Link
          to="/"
          className="mt-5 inline-flex min-h-11 items-center text-sm font-bold text-cocoa-deep underline underline-offset-4"
        >
          Return to store
        </Link>
      </section>
    </div>
  );
}
