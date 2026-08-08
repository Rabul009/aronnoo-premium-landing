import { CalendarDays, ChevronRight, Package, Truck } from "lucide-react";
import type { AccountOrder } from "../../lib/account.server";

const STATUS_STYLE: Record<string, string> = {
  pending: "bg-amber-50 text-amber-800",
  processing: "bg-sky-50 text-sky-800",
  shipped: "bg-violet-50 text-violet-800",
  delivered: "bg-emerald-50 text-emerald-800",
  cancelled: "bg-red-50 text-red-800",
  returned: "bg-slate-100 text-slate-700",
};

export function AccountOrderCard({
  order,
  onOpen,
}: {
  order: AccountOrder;
  onOpen: (order: AccountOrder) => void;
}) {
  return (
    <article className="rounded-2xl border border-border/70 bg-white p-4 shadow-sm sm:p-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-display text-xl font-bold text-ink">Order</h2>
            <code className="break-all rounded-lg bg-cream px-2 py-1 text-xs text-cocoa-deep">
              {order.reference}
            </code>
          </div>
          <p className="mt-2 flex items-center gap-2 text-sm text-mute">
            <CalendarDays className="h-4 w-4" aria-hidden="true" />
            {new Intl.DateTimeFormat("en-BD", { dateStyle: "medium" }).format(
              new Date(order.createdAt),
            )}
          </p>
        </div>
        <span
          className={`w-fit rounded-full px-3 py-1 text-xs font-bold capitalize ${STATUS_STYLE[order.status] || "bg-slate-100 text-slate-700"}`}
        >
          {order.status.replaceAll("_", " ")}
        </span>
      </div>

      <div className="mt-5 grid grid-cols-2 gap-3 rounded-2xl bg-cream/70 p-4 text-sm sm:grid-cols-3">
        <div>
          <p className="text-mute">Items</p>
          <p className="mt-1 font-bold text-ink">
            {order.items.reduce((sum, item) => sum + item.quantity, 0)}
          </p>
        </div>
        <div>
          <p className="text-mute">Total</p>
          <p className="mt-1 font-bold text-ink">৳{order.total.toFixed(2)}</p>
        </div>
        <div className="col-span-2 sm:col-span-1">
          <p className="text-mute">Delivery</p>
          <p className="mt-1 flex items-center gap-1 font-bold capitalize text-ink">
            <Truck className="h-4 w-4" aria-hidden="true" />
            {order.courierStatus.replaceAll("_", " ")}
          </p>
        </div>
      </div>

      <button
        type="button"
        onClick={() => onOpen(order)}
        className="mt-5 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-cocoa-deep px-4 text-sm font-bold text-cocoa-deep transition-colors hover:bg-cocoa-deep hover:text-cream sm:w-auto"
      >
        <Package className="h-4 w-4" aria-hidden="true" />
        View order
        <ChevronRight className="h-4 w-4" aria-hidden="true" />
      </button>
    </article>
  );
}
