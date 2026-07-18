import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { insforge } from "../../lib/insforge";
import {
  Loader2,
  Users as UsersIcon,
  Search,
  TrendingUp,
  Calendar,
  ShoppingBag,
} from "lucide-react";
import { Pagination } from "../../components/ui/pagination";
import { EmptyState } from "../../components/ui/EmptyState";

export const Route = createFileRoute("/admin/customers")({
  component: AdminCustomers,
});

type CustomerOrder = {
  id: string;
  user_id?: string | null;
  shipping_address?: string | null;
  total_amount: number | string;
  created_at: string;
};

type Customer = {
  user_id: string;
  name?: string;
  totalOrders: number;
  ltv: number;
  lastOrder: string;
  isGuest: boolean;
};

// ── PERFORMANCE: Global cache for admin customers ──
let _cachedAdminCustomersList: Customer[] | null = null;

function AdminCustomers() {
  const [customers, setCustomers] = useState<Customer[]>(_cachedAdminCustomersList || []);
  const [loading, setLoading] = useState(!_cachedAdminCustomersList);
  const [search, setSearch] = useState("");

  // Pagination
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 15;

  useEffect(() => {
    fetchCustomers();

    const interval = setInterval(() => {
      if (!document.hidden) {
        fetchCustomers(true);
      }
    }, 30000);

    return () => clearInterval(interval);
  }, []);

  async function fetchCustomers(isBackground = false) {
    if (!isBackground && !_cachedAdminCustomersList) setLoading(true);

    // In a real app we'd fetch from auth.users or a custom `users` profile table.
    // Since InsForge currently only allows fetching auth users with admin SDK,
    // we will derive "customers" from unique user_ids in the `orders` table to show CRM data.

    const { data: allOrders, error } = await insforge.database
      .from("orders")
      .select("id,user_id,shipping_address,total_amount,created_at");

    if (!error && allOrders) {
      const crmData = new Map<string, Customer>();

      for (const order of allOrders as CustomerOrder[]) {
        let uid = order.user_id;
        if (!uid) {
          uid = `Guest-${order.shipping_address?.split(",")[0] || order.id.substring(0, 8)}`;
        }

        const namePart = order.shipping_address
          ? order.shipping_address.split("\n")[0]?.trim()
          : "";
        const customerName = namePart && !/^\d+/.test(namePart) ? namePart : "";

        if (!crmData.has(uid)) {
          crmData.set(uid, {
            user_id: uid,
            name: customerName,
            totalOrders: 0,
            ltv: 0,
            lastOrder: order.created_at,
            isGuest: !order.user_id,
          });
        } else {
          const cust = crmData.get(uid);
          if (cust && !cust.name && customerName) {
            cust.name = customerName;
          }
        }

        const cust = crmData.get(uid);
        if (!cust) continue;

        cust.totalOrders += 1;
        cust.ltv += Number(order.total_amount);
        if (new Date(order.created_at) > new Date(cust.lastOrder)) {
          cust.lastOrder = order.created_at;
        }
      }

      const finalCustomers = Array.from(crmData.values()).sort((a, b) => b.ltv - a.ltv);
      _cachedAdminCustomersList = finalCustomers;
      setCustomers(finalCustomers);
    }
    if (!isBackground) setLoading(false);
  }

  const filteredCustomers = customers.filter(
    (c) =>
      c.user_id.toLowerCase().includes(search.toLowerCase()) ||
      (c.name && c.name.toLowerCase().includes(search.toLowerCase())),
  );

  // Pagination logic
  const totalPages = Math.ceil(filteredCustomers.length / itemsPerPage);
  const paginatedCustomers = filteredCustomers.slice(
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
          <p className="text-sm font-medium text-mute animate-pulse">Loading CRM data...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto">
      {/* Header & Toolbar */}
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-6 mb-8">
        <div>
          <h1 className="text-3xl font-display font-semibold text-ink">Customers</h1>
          <p className="text-mute mt-1">
            View customer lifetime value, engagement, and order history.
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
              placeholder="Search by Customer ID or email..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="min-h-11 w-full pl-10 pr-4 bg-white border border-border rounded-xl text-sm focus:outline-none focus:border-gold focus:ring-4 focus:ring-gold/10 transition-all shadow-sm max-w-md"
            />
          </div>
        </div>

        {/* Mobile View: Cards */}
        <div className="block md:hidden">
          <div className="divide-y divide-border/50">
            {paginatedCustomers.map((c) => (
              <div key={c.user_id} className="p-4 sm:p-6 hover:bg-slate-50/50 transition-colors">
                <div className="flex items-center gap-3 mb-4">
                  <div className="w-12 h-12 rounded-full bg-slate-100 border border-border/50 flex items-center justify-center shrink-0 text-cocoa-deep">
                    <UsersIcon className="h-5 w-5" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <h3
                      className={`font-semibold text-ink truncate text-sm ${!c.name ? "font-mono" : ""}`}
                    >
                      {c.name || c.user_id}
                    </h3>
                    {c.isGuest && (
                      <span className="inline-block px-1.5 py-0.5 rounded text-[10px] uppercase font-bold tracking-wider bg-slate-100 text-mute border border-border mt-1">
                        Guest Checkout
                      </span>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div className="bg-slate-50 p-3 rounded-xl border border-border/50">
                    <div className="flex items-center gap-1.5 text-mute mb-1">
                      <TrendingUp className="w-3.5 h-3.5" />
                      <span className="text-xs font-semibold uppercase tracking-wider">LTV</span>
                    </div>
                    <div className="font-bold text-green-700 text-lg">৳{c.ltv.toFixed(2)}</div>
                  </div>

                  <div className="bg-slate-50 p-3 rounded-xl border border-border/50">
                    <div className="flex items-center gap-1.5 text-mute mb-1">
                      <ShoppingBag className="w-3.5 h-3.5" />
                      <span className="text-xs font-semibold uppercase tracking-wider">Orders</span>
                    </div>
                    <div className="font-bold text-ink text-lg">{c.totalOrders}</div>
                  </div>
                </div>

                <div className="mt-3 flex items-center gap-2 text-xs text-mute font-medium bg-slate-50/50 p-2.5 rounded-lg">
                  <Calendar className="w-3.5 h-3.5" />
                  Last order:{" "}
                  {new Date(c.lastOrder).toLocaleDateString(undefined, { dateStyle: "medium" })}
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Desktop View: Table */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="text-xs font-semibold text-mute uppercase bg-slate-50/80 border-b border-border/50">
              <tr>
                <th className="px-6 py-4 whitespace-nowrap">Customer Info</th>
                <th className="px-6 py-4 text-center whitespace-nowrap">Total Orders</th>
                <th className="px-6 py-4 whitespace-nowrap">Last Active</th>
                <th className="px-6 py-4 text-right whitespace-nowrap">Lifetime Value</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/50">
              {paginatedCustomers.map((c) => (
                <tr key={c.user_id} className="hover:bg-slate-50/50 transition-colors group">
                  <td className="px-6 py-4 flex items-center gap-4 whitespace-nowrap">
                    <div className="w-10 h-10 rounded-full bg-slate-100 border border-border/50 flex items-center justify-center shrink-0 text-cocoa-deep group-hover:bg-cocoa-deep group-hover:text-white transition-colors">
                      <UsersIcon className="h-4 w-4" />
                    </div>
                    <div>
                      <span
                        className={`text-sm text-ink block ${!c.name ? "font-mono" : "font-semibold"}`}
                      >
                        {c.name || c.user_id}
                      </span>
                      {c.name && (
                        <span className="font-mono text-xs text-mute block mt-0.5">
                          {c.user_id}
                        </span>
                      )}
                      {c.isGuest && (
                        <span className="inline-block px-1.5 py-0.5 rounded text-[9px] uppercase font-bold tracking-wider bg-slate-100 text-mute border border-border mt-1">
                          Guest
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="px-6 py-4 text-center font-bold text-ink text-base whitespace-nowrap">
                    {c.totalOrders}
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap">
                    <div className="flex items-center gap-2 text-mute">
                      <Calendar className="w-4 h-4" />
                      <span className="font-medium">
                        {new Date(c.lastOrder).toLocaleDateString(undefined, {
                          dateStyle: "medium",
                        })}
                      </span>
                    </div>
                  </td>
                  <td className="px-6 py-4 text-right whitespace-nowrap">
                    <div className="font-bold text-green-700 text-lg">৳{c.ltv.toFixed(2)}</div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Empty State */}
        {filteredCustomers.length === 0 ? (
          <EmptyState
            icon={UsersIcon}
            title="No customers found"
            description={
              search
                ? "We couldn't find any customers matching your search."
                : "You don't have any customer records yet. Data will populate once orders are placed."
            }
            action={
              search && (
                <button
                  onClick={() => setSearch("")}
                  className="inline-flex min-h-11 items-center text-gold font-medium hover:text-cocoa transition-colors"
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
            totalItems={filteredCustomers.length}
            itemsPerPage={itemsPerPage}
            onPageChange={setCurrentPage}
          />
        )}
      </div>
    </div>
  );
}
