import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { getClientAccessToken, insforge } from "../../lib/insforge";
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

export const Route = createFileRoute("/admin/incomplete-orders")({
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
let _cachedAdminIncompleteOrders: IncompleteOrder[] | null = null;

function AdminIncompleteOrders() {
  const [carts, setCarts] = useState<IncompleteOrder[]>(_cachedAdminIncompleteOrders || []);
  const [loading, setLoading] = useState(!_cachedAdminIncompleteOrders);
  const [search, setSearch] = useState("");
  const [recoveringId, setRecoveringId] = useState<string | null>(null);
  const [recoveryCart, setRecoveryCart] = useState<IncompleteOrder | null>(null);
  const [deliveryZones, setDeliveryZones] = useState<DeliveryZone[]>([]);
  const [recoveryForm, setRecoveryForm] = useState({
    fullName: "",
    phone: "",
    address: "",
    orderNote: "Recovered by an administrator",
    deliveryZoneId: "",
  });

  // Pagination
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 15;

  useEffect(() => {
    fetchCarts();
    void fetchDeliveryZones();

    const interval = setInterval(() => {
      if (!document.hidden) {
        fetchCarts(true);
      }
    }, 30000);

    return () => clearInterval(interval);
  }, []);

  async function fetchDeliveryZones() {
    const { data, error } = await insforge.database
      .from("delivery_zones")
      .select("id,zone_name,charge")
      .eq("is_active", true)
      .order("charge", { ascending: true });
    if (error) {
      toast.error("Delivery zones could not be loaded.");
      return;
    }
    setDeliveryZones(
      (data || []).map((zone) => ({
        id: String(zone.id),
        name: String(zone.zone_name),
        charge: zone.charge,
      })) as DeliveryZone[],
    );
  }

  async function fetchCarts(isBackground = false) {
    if (!isBackground && !_cachedAdminIncompleteOrders) setLoading(true);
    try {
      const { data, error } = await insforge.database
        .from("incomplete_orders")
        .select(
          "id,user_id,items,cart_total,status,recovered_order_id,customer_name,customer_email,customer_phone,shipping_address,delivery_zone_id,created_at",
        )
        .order("created_at", { ascending: false });
      if (error) throw error;
      if (data) {
        _cachedAdminIncompleteOrders = data as IncompleteOrder[];
        setCarts(data as IncompleteOrder[]);
      }
    } catch (err) {
      console.error("Failed to fetch incomplete orders");
    } finally {
      if (!isBackground) setLoading(false);
    }
  }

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

  async function recoverCart(event: React.FormEvent) {
    event.preventDefault();
    if (!recoveryCart) return;
    setRecoveringId(recoveryCart.id);
    try {
      const result = await recoverIncompleteOrder({
        data: {
          authToken: getClientAccessToken(),
          incompleteOrderId: recoveryCart.id,
          shippingAddress: {
            fullName: recoveryForm.fullName,
            phone: recoveryForm.phone,
            address: recoveryForm.address,
            orderNote: recoveryForm.orderNote,
          },
          deliveryZoneId: recoveryForm.deliveryZoneId,
        },
      });
      if (!result.success) throw new Error(result.error || "Order recovery failed.");
      toast.success(
        result.duplicate
          ? "This checkout had already been recovered."
          : `Order #${result.order.id.slice(0, 8)} created successfully.`,
      );
      setRecoveryCart(null);
      await fetchCarts();
    } catch (error) {
      console.error("Incomplete-order recovery failed");
      toast.error(error instanceof Error ? error.message : "Failed to recover cart.");
    } finally {
      setRecoveringId(null);
    }
  }

  const filteredCarts = carts.filter(
    (c) =>
      (c.customer_name && c.customer_name.toLowerCase().includes(search.toLowerCase())) ||
      (c.customer_email && c.customer_email.toLowerCase().includes(search.toLowerCase())) ||
      (c.customer_phone && c.customer_phone.includes(search)),
  );

  // Pagination logic
  const totalPages = Math.ceil(filteredCarts.length / itemsPerPage);
  const paginatedCarts = filteredCarts.slice(
    (currentPage - 1) * itemsPerPage,
    currentPage * itemsPerPage,
  );

  useEffect(() => {
    setCurrentPage(1);
  }, [search]);

  if (loading) {
    return (
      <div className="flex h-[80vh] items-center justify-center">
        <div className="flex flex-col items-center gap-4">
          <Loader2 className="h-10 w-10 animate-spin text-gold" />
          <p className="text-sm font-medium text-mute animate-pulse">Loading abandoned carts...</p>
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
              value={search}
              onChange={(e) => setSearch(e.target.value)}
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
                    disabled={recoveringId === cart.id}
                    className="w-full min-h-11 flex items-center justify-center gap-2 bg-gold/10 text-cocoa-deep px-4 rounded-xl text-sm font-semibold hover:bg-gold transition-colors disabled:opacity-50"
                  >
                    {recoveringId === cart.id ? (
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
                        disabled={recoveringId === cart.id}
                        className="flex min-h-11 items-center gap-2 bg-gold/10 text-cocoa-deep px-4 rounded-xl text-xs font-semibold hover:bg-gold transition-colors disabled:opacity-50 border border-transparent hover:border-gold/20"
                      >
                        {recoveringId === cart.id ? (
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
        {filteredCarts.length === 0 ? (
          <EmptyState
            icon={ShoppingCart}
            title="No incomplete orders found"
            description={
              search
                ? "We couldn't find any carts matching your search."
                : "Great news! You don't have any abandoned checkouts to recover right now."
            }
            action={
              search && (
                <button
                  onClick={() => setSearch("")}
                  className="text-gold font-medium hover:text-cocoa transition-colors"
                >
                  Clear search
                </button>
              )
            }
          />
        ) : (
          <Pagination
            currentPage={currentPage}
            totalPages={totalPages}
            totalItems={filteredCarts.length}
            itemsPerPage={itemsPerPage}
            onPageChange={setCurrentPage}
          />
        )}
      </div>

      {recoveryCart && (
        <div
          className="fixed inset-0 z-[100] flex items-end justify-center bg-black/50 p-0 backdrop-blur-sm sm:items-center sm:p-4"
          role="presentation"
          onMouseDown={(event) => {
            if (event.currentTarget === event.target && !recoveringId) setRecoveryCart(null);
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
                disabled={Boolean(recoveringId)}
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
                  disabled={Boolean(recoveringId)}
                  className="min-h-11 rounded-xl border border-border px-5 font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={Boolean(recoveringId) || !recoveryForm.deliveryZoneId}
                  className="flex min-h-11 items-center justify-center gap-2 rounded-xl bg-cocoa-deep px-5 font-semibold text-white hover:bg-cocoa disabled:opacity-50"
                >
                  {recoveringId ? (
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
