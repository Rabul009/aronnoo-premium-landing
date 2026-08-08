import { useQuery } from "@tanstack/react-query";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { LogOut, PackageSearch, RefreshCw } from "lucide-react";
import { useEffect, useState } from "react";
import { AccountOrderCard } from "../features/account/AccountOrderCard";
import { AccountOrderDialog } from "../features/account/AccountOrderDialog";
import { useAuth } from "../lib/auth";
import type { AccountOrder } from "../lib/account.server";
import { accountOrdersQueryOptions } from "../lib/queryOptions";
import { Skeleton } from "../components/ui/skeleton";
import { FeatureRouteError } from "../components/FeatureRouteError";

export const Route = createFileRoute("/account")({
  head: () => ({
    meta: [
      { title: "My Orders | Online Store" },
      {
        name: "description",
        content: "Review the status and details of your store orders.",
      },
      { name: "robots", content: "noindex, nofollow, noarchive" },
    ],
  }),
  component: AccountPage,
  errorComponent: FeatureRouteError,
});

function AccountSkeleton() {
  return (
    <div className="space-y-4" role="status">
      <span className="sr-only">Loading your orders</span>
      {[0, 1, 2].map((item) => (
        <div key={item} className="rounded-2xl border border-border/70 bg-white p-5">
          <Skeleton className="h-7 w-2/3 rounded-lg" />
          <Skeleton className="mt-3 h-4 w-36 rounded-lg" />
          <Skeleton className="mt-5 h-24 w-full rounded-2xl" />
        </div>
      ))}
    </div>
  );
}

function AccountPage() {
  const { user, loading: authLoading, signOut } = useAuth();
  const navigate = useNavigate();
  const [selectedOrder, setSelectedOrder] = useState<AccountOrder | null>(null);
  useEffect(() => {
    if (!authLoading && !user) void navigate({ to: "/auth" });
  }, [authLoading, navigate, user]);

  const ordersQuery = useQuery(accountOrdersQueryOptions(user?.id || ""));

  if (authLoading || (!user && !ordersQuery.isError)) return <AccountSkeleton />;
  if (!user) return null;

  return (
    <div className="min-h-screen bg-cream px-4 py-10 sm:py-14">
      <div className="mx-auto max-w-4xl">
        <header className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-sm font-bold uppercase tracking-[0.18em] text-gold">Your account</p>
            <h1 className="mt-2 font-display text-4xl font-bold text-ink sm:text-5xl">
              Order history
            </h1>
            <p className="mt-2 text-mute">Signed in as {user.email}</p>
          </div>
          <button
            type="button"
            onClick={() => void signOut().then(() => navigate({ to: "/" }))}
            className="inline-flex min-h-11 w-fit items-center gap-2 rounded-xl border border-border bg-white px-4 text-sm font-bold text-cocoa-deep hover:bg-cocoa-deep hover:text-cream"
          >
            <LogOut className="h-4 w-4" aria-hidden="true" /> Sign out
          </button>
        </header>

        {ordersQuery.isPending ? (
          <AccountSkeleton />
        ) : ordersQuery.isError ? (
          <div
            className="rounded-2xl border border-red-200 bg-red-50 p-6 text-red-900"
            role="alert"
          >
            <h2 className="font-bold">Your orders could not be loaded</h2>
            <p className="mt-1 text-sm">{ordersQuery.error.message}</p>
            <button
              type="button"
              onClick={() => void ordersQuery.refetch()}
              className="mt-4 inline-flex min-h-11 items-center gap-2 rounded-xl border border-red-300 px-4 font-bold"
            >
              <RefreshCw className="h-4 w-4" aria-hidden="true" /> Try again
            </button>
          </div>
        ) : ordersQuery.data.length === 0 ? (
          <div className="rounded-3xl border border-border bg-white p-8 text-center sm:p-12">
            <PackageSearch className="mx-auto h-12 w-12 text-gold" aria-hidden="true" />
            <h2 className="mt-4 font-display text-2xl font-bold text-ink">No orders yet</h2>
            <p className="mt-2 text-mute">Your completed checkouts will appear here.</p>
            <Link
              to="/shop"
              search={{ category: "All", q: "" }}
              className="mt-6 inline-flex min-h-11 items-center rounded-xl bg-cocoa-deep px-5 font-bold text-cream"
            >
              Browse products
            </Link>
          </div>
        ) : (
          <div className="space-y-4">
            {ordersQuery.data.map((order) => (
              <AccountOrderCard key={order.reference} order={order} onOpen={setSelectedOrder} />
            ))}
          </div>
        )}
      </div>
      <AccountOrderDialog
        userId={user.id}
        order={selectedOrder}
        onClose={() => setSelectedOrder(null)}
      />
    </div>
  );
}
