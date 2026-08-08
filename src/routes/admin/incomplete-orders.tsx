import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useQueryClient, useQuery, useMutation, keepPreviousData } from "@tanstack/react-query";
import { clientLogger } from "../../lib/logger";
import { parseAdminRows } from "../../lib/admin-data.server";
import { recoverIncompleteOrder } from "../../lib/order.server";
import {
  Loader2,
  PhoneCall,
  CheckCircle,
  Search,
  Mail,
  User,
  ShoppingCart,
  RefreshCw,
  MapPin,
  Truck,
  X,
} from "lucide-react";
import { Pagination } from "../../components/ui/pagination";
import { EmptyState } from "../../components/ui/EmptyState";
import { toast } from "sonner";
import { useDebouncedValue } from "../../hooks/useDebouncedValue";
import {
  adminIncompleteOrdersQueryOptions,
  adminResourceQueryOptions,
} from "../../lib/adminQueryOptions";

export const Route = createFileRoute("/admin/incomplete-orders")({
  head: () => ({ meta: [{ title: "Incomplete Orders | Store Admin" }] }),
  validateSearch: (search: Record<string, unknown>) => ({
    q: typeof search.q === "string" ? search.q : "",
    status: typeof search.status === "string" ? search.status : "",
    page: Math.max(1, Math.floor(Number(search.page) || 1)),
  }),
  loaderDeps: ({ search }) => search,
  loader: ({ context, deps }) =>
    Promise.all([
      context.queryClient.ensureQueryData(
        adminIncompleteOrdersQueryOptions({
          q: deps.q,
          status: deps.status,
          page: deps.page,
          pageSize: 15,
        })
      ),
      context.queryClient.ensureQueryData(
        adminResourceQueryOptions("deliveryZones", { pageSize: 50 }),
      ),
    ]),
  component: AdminIncompleteOrders,
});

type IncompleteOrder = {
  id: string;
  user_id?: string | null;
  items?: Array<Record<string, unknown>> | null;
  cart_total: number | string;
  status: "incomplete" | "recovered" | string;
  recovered_order_id?: string | null;
  customer_name?: string | null;
  customer_email?: string | null;
  customer_phone?: string | null;
  shipping_address?: string | null;
  delivery_zone_id?: string | null;
  created_at: string;
};

type DeliveryZone = {
  id: string;
  name: string;
  charge: number | string;
};

function parseSavedAddress(value?: string | null) {
  if (!value) return "";
  return value.match(/Address:\s*([\s\S]*?)(?=\nNote:|$)/)?.[1]?.trim() || "";
}

// ── PERFORMANCE: Global cache for admin incomplete orders ──
function AdminIncompleteOrders() {
  const queryClient = useQueryClient();
  const search = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });

  const [searchDraft, setSearchDraft] = useState(search.q);
  const debouncedSearch = useDebouncedValue(searchDraft, 300);

  useEffect(() => {
    if (debouncedSearch !== search.q) {
      navigate({ search: (prev) => ({ ...prev, q: debouncedSearch, page: 1 }) });
    }
  }, [debouncedSearch, navigate, search.q]);

  const [recoveryCart, setRecoveryCart] = useState<IncompleteOrder | null>(null);
  const [recoveryForm, setRecoveryForm] = useState({
    fullName: "",
    phone: "",
    address: "",
    orderNote: "Recovered by an administrator",
    deliveryZoneId: "",
  });

  const itemsPerPage = 15;

  const { data: zonesResult } = useQuery({
    ...adminResourceQueryOptions("deliveryZones", { pageSize: 50 }),
  });

  const deliveryZones: DeliveryZone[] = zonesResult?.success
    ? parseAdminRows<{ id: string; zone_name: string; charge: number | string; is_active: boolean }>(
        zonesResult.rowsJson
      )
        .filter((zone) => zone.is_active === true)
        .sort((left, right) => Number(left.charge) - Number(right.charge))
        .map((zone) => ({
          id: String(zone.id),
          name: String(zone.zone_name),
          charge: zone.charge,
        }))
    : [];

  const { data: result, isLoading, isError, error, isPlaceholderData, refetch } = useQuery({
    ...adminIncompleteOrdersQueryOptions({
      q: search.q,
      status: search.status,
      page: search.page,
      pageSize: itemsPerPage,
    }),
    placeholderData: keepPreviousData,
  });

  const carts = result?.success ? (result.items as IncompleteOrder[]) : [];
  const totalItems = result?.success ? result.total : 0;
  const totalPages = result?.success ? result.totalPages : 1;

  function openRecovery(cart: IncompleteOrder) {
    const defaultZoneId =
      cart.delivery_zone_id && deliveryZones.some((zone) => zone.id === cart.delivery_zone_id)
        ? cart.delivery_zone_id
        : deliveryZones[0]?.id || "";
    setRecoveryForm({
      fullName: cart.customer_name || "",
      phone: cart.customer_phone || "",
      address: parseSavedAddress(cart.shipping_address),
      orderNote: "Recovered by an administrator",
      deliveryZoneId: defaultZoneId,
    });
    setRecoveryCart(cart);
  }

  const recoverMutation = useMutation({
    mutationFn: (data: any) => recoverIncompleteOrder({ data }),
    onSuccess: (res) => {
      if (!res.success) throw new Error(res.error || "Order recovery failed.");
      toast.success(
        res.duplicate
          ? "This checkout had already been recovered."
          : `Order #${res.order.id.slice(0, 8)} created successfully.`,
      );
      setRecoveryCart(null);
      queryClient.invalidateQueries({ queryKey: ["admin", "incomplete-orders"] });
    },
    onError: (err) => {
      clientLogger.error("admin.incomplete_recovery_failed");
      toast.error(err instanceof Error ? err.message : "Failed to recover cart.");
    },
  });

  async function recoverCart(event: React.FormEvent) {
    event.preventDefault();
    if (!recoveryCart || recoverMutation.isPending) return;
    recoverMutation.mutate({
      incompleteOrderId: recoveryCart.id,
      shippingAddress: {
        fullName: recoveryForm.fullName,
        phone: recoveryForm.phone,
        address: recoveryForm.address,
        orderNote: recoveryForm.orderNote,
      },
      deliveryZoneId: recoveryForm.deliveryZoneId,
    });
  }

  const paginatedCarts = carts;

  if (isLoading) {
    return (
      <div className="max-w-7xl mx-auto">
        <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-6 mb-8">
          <div>
            <div className="h-9 w-48 bg-slate-200 rounded-lg animate-pulse mb-2"></div>
            <div className="h-5 w-64 bg-slate-100 rounded-lg animate-pulse"></div>
          </div>
        </div>
        <div className="bg-white rounded-3xl shadow-sm border border-border/50 overflow-hidden mb-8">
          <div className="p-4 sm:p-6 border-b border-border/50 bg-slate-50/50">
            <div className="h-11 w-full max-w-md bg-slate-200 rounded-xl animate-pulse"></div>
          </div>
          <div className="divide-y divide-border/50">
            {Array.from({ length: 5 }).map((_, i) => (
              <div key={i} className="p-4 sm:p-6 flex items-center justify-between gap-4">
                <div className="space-y-2 flex-1">
                  <div className="h-5 w-1/4 bg-slate-200 rounded-lg animate-pulse"></div>
                  <div className="h-4 w-1/3 bg-slate-100 rounded-lg animate-pulse"></div>
                </div>
                <div className="h-11 w-32 bg-slate-200 rounded-lg animate-pulse"></div>
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto">
      {/* Header & Toolbar */}
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-6 mb-8">
        <div>
          <h1 className="text-3xl font-display font-semibold text-ink">Incomplete Orders</h1>
          <p className="text-mute mt-1">
            Recover lost revenue by following up with abandoned checkouts.
          </p>
        </div>
      </div>

      <div className="bg-white rounded-3xl shadow-sm border border-border/50 overflow-hidden mb-8">
        {/* Filters Bar */}
        <div className="p-4 sm:p-6 border-b border-border/50 bg-slate-50/50 flex flex-col sm:flex-row gap-4">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-mute" />
            <input
              type="text"
              placeholder="Search by name, email, or phone..."
              value={searchDraft}
              onChange={(e) => setSearchDraft(e.target.value)}
              className="min-h-11 w-full pl-10 pr-4 bg-white border border-border rounded-xl text-sm focus:outline-none focus:border-gold focus:ring-4 focus:ring-gold/10 transition-all shadow-sm max-w-md"
            />
          </div>
        </div>

        {/* Mobile View: Cards */}
        <div className="block lg:hidden">
          <div className="divide-y divide-border/50">
            {paginatedCarts.map((cart) => (
              <div key={cart.id} className="p-4 sm:p-6 hover:bg-slate-50/50 transition-colors">
                <div className="flex justify-between items-start mb-4">
                  <div>
                    <span
                      className={`inline-block px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider rounded-md border mb-2 ${
                        cart.status === "recovered"
                          ? "bg-green-50 text-green-700 border-green-200"
                          : "bg-orange-50 text-orange-700 border-orange-200"
                      }`}
                    >
                      {cart.status}
                    </span>
                    <div className="text-xs text-mute font-medium">
                      {new Date(cart.created_at).toLocaleString(undefined, {
                        dateStyle: "medium",
                        timeStyle: "short",
                      })}
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="font-bold text-ink text-lg">
                      ৳{Number(cart.cart_total).toFixed(2)}
                    </div>
                  </div>
                </div>

                <div className="bg-slate-50 p-4 rounded-xl border border-border/50 space-y-2 mb-4">
                  <div className="flex items-center gap-2 text-sm text-ink">
                    <User className="w-4 h-4 text-mute shrink-0" />
                    <span className="font-semibold truncate">
                      {cart.customer_name || "Unknown"}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 text-sm text-mute">
                    <Mail className="w-4 h-4 shrink-0" />
                    <span className="truncate">{cart.customer_email || "No email"}</span>
                  </div>
                  <div className="flex items-center gap-2 text-sm text-mute">
                    <PhoneCall className="w-4 h-4 shrink-0" />
                    <span>{cart.customer_phone || "No phone"}</span>
                  </div>
                </div>

                {cart.status === "incomplete" ? (
                  <button
                    onClick={() => openRecovery(cart)}
                    disabled={recoverMutation.isPending}
                    className="w-full min-h-11 flex items-center justify-center gap-2 bg-gold/10 text-cocoa-deep px-4 rounded-xl text-sm font-semibold hover:bg-gold transition-colors disabled:opacity-50"
                  >
                    {recoverMutation.isPending && recoveryCart?.id === cart.id ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <RefreshCw className="h-4 w-4" />
                    )}
                    Convert to Order
                  </button>
                ) : (
                  <div className="w-full flex items-center justify-center gap-2 bg-green-50 text-green-700 border border-green-200 px-4 py-3 rounded-xl text-sm font-semibold">
                    <CheckCircle className="h-4 w-4" />
                    Recovered: #{cart.recovered_order_id?.slice(0, 8)}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>

        {/* Desktop View: Table */}
        <div className="hidden lg:block overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="text-xs font-semibold text-mute uppercase bg-slate-50/80 border-b border-border/50">
              <tr>
                <th className="px-6 py-4 whitespace-nowrap">Date</th>
                <th className="px-6 py-4 whitespace-nowrap">Customer Info</th>
                <th className="px-6 py-4 whitespace-nowrap">Cart Value</th>
                <th className="px-6 py-4 whitespace-nowrap">Status</th>
                <th className="px-6 py-4 text-right whitespace-nowrap">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/50">
              {paginatedCarts.map((cart) => (
                <tr
                  key={cart.id}
                  className="hover:bg-slate-50/50 transition-colors align-top group"
                >
                  <td className="px-6 py-4 whitespace-nowrap">
                    <div className="text-xs text-mute font-medium">
                      {new Date(cart.created_at).toLocaleString(undefined, {
                        dateStyle: "medium",
                        timeStyle: "short",
                      })}
                    </div>
                  </td>
                  <td className="px-6 py-4">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2 text-sm text-ink">
                        <User className="w-3.5 h-3.5 text-mute shrink-0" />
                        <span className="font-semibold">{cart.customer_name || "Unknown"}</span>
                      </div>
                      <div className="flex items-center gap-2 text-xs text-mute">
                        <Mail className="w-3.5 h-3.5 shrink-0" />
                        <span>{cart.customer_email || "No email"}</span>
                      </div>
                      <div className="flex items-center gap-2 text-xs text-mute">
                        <PhoneCall className="w-3.5 h-3.5 shrink-0" />
                        <span>{cart.customer_phone || "No phone"}</span>
                      </div>
                    </div>
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap">
                    <div className="font-bold text-ink text-base">
                      ৳{Number(cart.cart_total).toFixed(2)}
                    </div>
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap">
                    <span
                      className={`px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider rounded-md border ${
                        cart.status === "recovered"
                          ? "bg-green-50 text-green-700 border-green-200"
                          : "bg-orange-50 text-orange-700 border-orange-200"
                      }`}
                    >
                      {cart.status}
                    </span>
                  </td>
                  <td className="px-6 py-4 flex justify-end whitespace-nowrap">
                    {cart.status === "incomplete" ? (
                      <button
                        onClick={() => openRecovery(cart)}
                        disabled={recoverMutation.isPending}
                        className="flex min-h-11 items-center gap-2 bg-gold/10 text-cocoa-deep px-4 rounded-xl text-xs font-semibold hover:bg-gold transition-colors disabled:opacity-50 border border-transparent hover:border-gold/20"
                      >
                        {recoverMutation.isPending && recoveryCart?.id === cart.id ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          <RefreshCw className="h-4 w-4" />
                        )}
                        Recover
                      </button>
                    ) : (
                      <span className="text-xs text-green-700 font-medium bg-green-50 px-3 py-2 rounded-lg border border-green-200 flex items-center gap-1.5">
                        <CheckCircle className="w-3.5 h-3.5" />#
                        {cart.recovered_order_id?.slice(0, 8)}
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Empty State */}
        {isError || (result && !result.success) ? (
          <EmptyState
            icon={ShoppingCart}
            title="Incomplete orders could not be loaded"
            description={error?.message || (result && !result.success ? result.error : "Unknown error")}
            action={
              <button
                onClick={() => void refetch()}
                className="inline-flex min-h-11 items-center font-medium text-gold hover:text-cocoa"
              >
                Try again
              </button>
            }
          />
        ) : carts.length === 0 ? (
          <EmptyState
            icon={ShoppingCart}
            title="No incomplete orders found"
            description={
              searchDraft
                ? "We couldn't find any carts matching your search."
                : "Great news! You don't have any abandoned checkouts to recover right now."
            }
            action={
              searchDraft && (
                <button
                  onClick={() => setSearchDraft("")}
                  className="text-gold font-medium hover:text-cocoa transition-colors"
                >
                  Clear search
                </button>
              )
            }
          />
        ) : (
          <div className={isPlaceholderData ? "opacity-50 pointer-events-none" : ""}>
            <Pagination
              currentPage={search.page}
              totalPages={totalPages}
              totalItems={totalItems}
              itemsPerPage={itemsPerPage}
              onPageChange={(p) => navigate({ search: (prev) => ({ ...prev, page: p }) })}
            />
          </div>
        )}
      </div>

      {recoveryCart && (
        <div
          className="fixed inset-0 z-[100] flex items-end justify-center bg-black/50 p-0 backdrop-blur-sm sm:items-center sm:p-4"
          role="presentation"
          onMouseDown={(event) => {
            if (event.currentTarget === event.target && !recoverMutation.isPending) setRecoveryCart(null);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="recovery-dialog-title"
            className="max-h-[92dvh] w-full overflow-y-auto rounded-t-2xl bg-white shadow-2xl sm:max-w-xl sm:rounded-2xl"
          >
            <div className="sticky top-0 z-10 flex items-center justify-between border-b border-border/60 bg-white px-5 py-4 sm:px-6">
              <div>
                <h2
                  id="recovery-dialog-title"
                  className="font-display text-xl font-semibold text-ink"
                >
                  Recover Checkout
                </h2>
                <p className="mt-1 text-xs text-mute">
                  Confirm delivery details before creating an order.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setRecoveryCart(null)}
                disabled={recoverMutation.isPending}
                className="grid h-11 w-11 place-items-center rounded-full text-mute hover:bg-slate-100 hover:text-ink disabled:opacity-50"
                aria-label="Close recovery dialog"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={recoverCart} className="space-y-5 p-5 sm:p-6">
              <div className="grid gap-4 sm:grid-cols-2">
                <label className="space-y-1.5 text-sm font-semibold text-slate-700">
                  Customer name
                  <input
                    required
                    minLength={2}
                    maxLength={100}
                    value={recoveryForm.fullName}
                    onChange={(event) =>
                      setRecoveryForm((current) => ({
                        ...current,
                        fullName: event.target.value,
                      }))
                    }
                    className="min-h-11 w-full rounded-xl border border-border px-3 font-normal outline-none focus:border-gold focus:ring-4 focus:ring-gold/10"
                  />
                </label>
                <label className="space-y-1.5 text-sm font-semibold text-slate-700">
                  Bangladesh mobile
                  <input
                    required
                    type="tel"
                    maxLength={24}
                    pattern="(?:\+?880|0)1[3-9][0-9]{8}"
                    value={recoveryForm.phone}
                    onChange={(event) =>
                      setRecoveryForm((current) => ({ ...current, phone: event.target.value }))
                    }
                    className="min-h-11 w-full rounded-xl border border-border px-3 font-normal outline-none focus:border-gold focus:ring-4 focus:ring-gold/10"
                    placeholder="01712345678"
                  />
                </label>
              </div>

              <label className="space-y-1.5 text-sm font-semibold text-slate-700">
                <span className="flex items-center gap-2">
                  <MapPin className="h-4 w-4 text-gold" /> Delivery address
                </span>
                <textarea
                  required
                  minLength={10}
                  maxLength={500}
                  rows={4}
                  value={recoveryForm.address}
                  onChange={(event) =>
                    setRecoveryForm((current) => ({ ...current, address: event.target.value }))
                  }
                  className="w-full resize-none rounded-xl border border-border px-3 py-3 font-normal outline-none focus:border-gold focus:ring-4 focus:ring-gold/10"
                  placeholder="House, road, area, city"
                />
              </label>

              <label className="space-y-1.5 text-sm font-semibold text-slate-700">
                <span className="flex items-center gap-2">
                  <Truck className="h-4 w-4 text-gold" /> Delivery zone
                </span>
                <select
                  required
                  value={recoveryForm.deliveryZoneId}
                  onChange={(event) =>
                    setRecoveryForm((current) => ({
                      ...current,
                      deliveryZoneId: event.target.value,
                    }))
                  }
                  className="min-h-11 w-full rounded-xl border border-border bg-white px-3 font-normal outline-none focus:border-gold focus:ring-4 focus:ring-gold/10"
                >
                  <option value="">Select a delivery zone</option>
                  {deliveryZones.map((zone) => (
                    <option key={zone.id} value={zone.id}>
                      {zone.name} - BDT {Number(zone.charge).toFixed(2)}
                    </option>
                  ))}
                </select>
              </label>

              <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
                Stock, product prices, and delivery charges will be validated again by the server.
              </div>

              <div className="sticky bottom-0 flex flex-col-reverse gap-3 border-t border-border/60 bg-white pt-4 sm:flex-row sm:justify-end">
                <button
                  type="button"
                  onClick={() => setRecoveryCart(null)}
                  disabled={recoverMutation.isPending}
                  className="min-h-11 rounded-xl border border-border px-5 font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={recoverMutation.isPending || !recoveryForm.deliveryZoneId}
                  className="flex min-h-11 items-center justify-center gap-2 rounded-xl bg-cocoa-deep px-5 font-semibold text-white hover:bg-cocoa disabled:opacity-50"
                >
                  {recoverMutation.isPending ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <RefreshCw className="h-4 w-4" />
                  )}
                  Create Order
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
