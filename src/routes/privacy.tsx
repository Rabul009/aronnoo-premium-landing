import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";
import { ShieldCheck, Trash2 } from "lucide-react";
import { useAuth } from "../lib/auth";
import { getClientAccessToken } from "../lib/insforge";
import { deleteMyAppData } from "../lib/privacy.server";

export const Route = createFileRoute("/privacy")({
  head: () => ({
    meta: [
      { title: "Privacy | Aronnoo Store" },
      {
        name: "description",
        content: "Learn how Aronnoo Store collects, uses, protects, and deletes customer data.",
      },
    ],
    links: [{ rel: "canonical", href: "https://aronnoo.store/privacy" }],
  }),
  component: PrivacyPage,
});

function PrivacyPage() {
  const { user, signOut } = useAuth();
  const [confirmation, setConfirmation] = useState("");
  const [deleting, setDeleting] = useState(false);

  async function handleDelete() {
    if (!user) {
      toast.error("Please sign in before requesting data deletion.");
      return;
    }

    setDeleting(true);
    try {
      const result = await deleteMyAppData({
        data: { authToken: getClientAccessToken(), confirmation },
      });
      if (!result.success) throw new Error(result.error);
      toast.success("Your app data was deleted.");
      await signOut();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Data deletion failed.");
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="min-h-screen bg-cream px-4 py-14 sm:py-20">
      <div className="mx-auto max-w-3xl rounded-3xl border border-border/60 bg-white p-6 shadow-sm sm:p-10">
        <div className="mb-8 flex items-start gap-4">
          <div className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-gold/15 text-cocoa-deep">
            <ShieldCheck className="h-6 w-6" />
          </div>
          <div>
            <h1 className="font-display text-3xl font-semibold text-ink sm:text-4xl">
              Privacy & Data
            </h1>
            <p className="mt-2 text-sm leading-6 text-mute">
              Aronnoo stores only the ecommerce data needed to run your account, wishlist, abandoned
              cart recovery, reviews, and order history.
            </p>
          </div>
        </div>

        <div className="space-y-5 text-sm leading-6 text-slate-600">
          <p>
            Marketing tracking is restricted to approved providers and never exposes Conversions API
            tokens to the storefront. Checkout and courier logs redact personal information.
          </p>
          <p>
            For accounting and fraud prevention, order totals, status, and non-personal order
            records may be retained. Customer profile data, wishlist entries, reviews, incomplete
            orders, and order shipping details can be deleted or anonymized below.
          </p>
        </div>

        <div className="mt-10 rounded-2xl border border-red-200 bg-red-50/60 p-5">
          <h2 className="flex items-center gap-2 text-base font-bold text-red-800">
            <Trash2 className="h-5 w-5" />
            Delete My App Data
          </h2>
          {user ? (
            <>
              <p className="mt-2 text-sm text-red-700">
                Type <span className="font-mono font-bold">DELETE</span> to confirm. This cannot be
                undone from the storefront.
              </p>
              <div className="mt-4 flex flex-col gap-3 sm:flex-row">
                <input
                  value={confirmation}
                  onChange={(event) => setConfirmation(event.target.value)}
                  className="min-h-12 flex-1 rounded-xl border border-red-200 bg-white px-4 text-sm outline-none focus:border-red-400 focus:ring-4 focus:ring-red-100"
                  placeholder="DELETE"
                />
                <button
                  onClick={handleDelete}
                  disabled={deleting || confirmation !== "DELETE"}
                  className="min-h-12 rounded-xl bg-red-700 px-6 text-sm font-bold text-white transition hover:bg-red-800 disabled:opacity-50"
                >
                  {deleting ? "Deleting..." : "Delete Data"}
                </button>
              </div>
            </>
          ) : (
            <div className="mt-4">
              <p className="mb-4 text-sm text-red-700">Sign in to request deletion of app data.</p>
              <Link
                to="/auth"
                className="inline-flex min-h-11 items-center rounded-xl bg-cocoa-deep px-5 text-sm font-bold text-cream"
              >
                Sign In
              </Link>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
