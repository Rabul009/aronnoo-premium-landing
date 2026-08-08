import { createFileRoute } from "@tanstack/react-router";
import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { parseAdminRows } from "../../lib/admin-data.server";
import { adminResourceQueryOptions } from "../../lib/adminQueryOptions";
import { DollarSign, ShoppingBag, Package, Clock3, ArrowRight } from "lucide-react";

export const Route = createFileRoute("/admin/")({
  head: () => ({ meta: [{ title: "Dashboard | Store Admin" }] }),
  loader: ({ context }) =>
    context.queryClient.ensureQueryData(adminResourceQueryOptions("dashboard")),
  component: AdminDashboard,
});

type DashboardOrder = {
  id: string;
  total_amount: number | string;
  created_at: string;
  status?: string | null;
  user_id?: string | null;
};

type DashboardMetrics = {
  deliveredRevenue: number;
  ordersToday: number;
  activeProducts: number;
  pendingOrders: number;
  recentOrders: DashboardOrder[];
};

const emptyMetrics: DashboardMetrics = {
  deliveredRevenue: 0,
  ordersToday: 0,
  activeProducts: 0,
  pendingOrders: 0,
  recentOrders: [],
};

function AdminDashboard() {
  const { data: rawData, isLoading } = useQuery(adminResourceQueryOptions("dashboard"));

  const metrics: DashboardMetrics = useMemo(() => {
    if (!rawData?.success || !rawData.rowsJson) return emptyMetrics;

    const dashboard = parseAdminRows<{
      dashboard?: {
        deliveredRevenue?: number | string;
        ordersToday?: number | string;
        pendingOrders?: number | string;
        activeProductCount?: number | string;
        recentOrders?: DashboardOrder[];
      };
    }>(rawData.rowsJson)[0]?.dashboard as
      | {
          deliveredRevenue?: number | string;
          ordersToday?: number | string;
          pendingOrders?: number | string;
          activeProductCount?: number | string;
          recentOrders?: DashboardOrder[];
        }
      | undefined;

    return {
      deliveredRevenue: Number(dashboard?.deliveredRevenue || 0),
      ordersToday: Number(dashboard?.ordersToday || 0),
      activeProducts: Number(dashboard?.activeProductCount || 0),
      pendingOrders: Number(dashboard?.pendingOrders || 0),
      recentOrders: dashboard?.recentOrders || [],
    };
  }, [rawData]);

  if (isLoading) {
    return (
      <div className="max-w-7xl mx-auto animate-pulse">
        {/* Welcome Banner Skeleton */}
        <div className="bg-slate-200 rounded-3xl h-32 sm:h-40 mb-8" />

        {/* Metric Cards Skeleton */}
        <div className="grid gap-4 sm:gap-6 grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 mb-8">
          {[1, 2, 3, 4].map((i) => (
            <div
              key={i}
              className="rounded-3xl border border-border/50 bg-white p-6 h-36 flex flex-col justify-between"
            >
              <div className="w-12 h-12 rounded-2xl bg-slate-200" />
              <div>
                <div className="h-8 bg-slate-200 rounded w-1/2 mb-2" />
                <div className="h-4 bg-slate-200 rounded w-3/4" />
              </div>
            </div>
          ))}
        </div>

        {/* Recent Orders Skeleton */}
        <div className="bg-white rounded-3xl shadow-sm border border-border/50 overflow-hidden h-96">
          <div className="p-6 border-b border-border/50 flex justify-between">
            <div>
              <div className="w-40 h-6 bg-slate-200 rounded mb-2" />
              <div className="w-60 h-4 bg-slate-200 rounded" />
            </div>
            <div className="w-20 h-6 bg-slate-200 rounded" />
          </div>
          <div className="p-6 space-y-4">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="h-12 bg-slate-100 rounded" />
            ))}
          </div>
        </div>
      </div>
    );
  }

  const statCards = [
    {
      title: "Delivered Revenue",
      value: `৳${metrics.deliveredRevenue.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
      icon: DollarSign,
      color: "bg-emerald-50 text-emerald-600",
      border: "group-hover:border-emerald-200",
    },
    {
      title: "Orders Today",
      value: metrics.ordersToday.toString(),
      icon: ShoppingBag,
      color: "bg-blue-50 text-blue-600",
      border: "group-hover:border-blue-200",
    },
    {
      title: "Active Products",
      value: metrics.activeProducts.toString(),
      icon: Package,
      color: "bg-amber-50 text-amber-600",
      border: "group-hover:border-amber-200",
    },
    {
      title: "Pending Orders",
      value: metrics.pendingOrders.toString(),
      icon: Clock3,
      color: "bg-purple-50 text-purple-600",
      border: "group-hover:border-purple-200",
    },
  ];

  return (
    <div className="max-w-7xl mx-auto">
      {/* Welcome Banner */}
      <div className="bg-gradient-to-r from-cocoa-deep to-cocoa rounded-3xl p-6 sm:p-8 mb-8 text-white relative overflow-hidden shadow-lg shadow-cocoa-deep/10">
        <div className="absolute inset-0 opacity-20 bg-[radial-gradient(circle_at_top_right,_var(--tw-gradient-stops))] from-gold via-transparent to-transparent" />
        <div className="relative z-10">
          <h1 className="text-3xl sm:text-4xl font-display font-semibold mb-2 tracking-tight">
            Dashboard Overview
          </h1>
          <p className="text-cream/80 text-sm sm:text-base max-w-xl">
            Welcome back, Admin. Here's a summary of what's happening in your store today.
          </p>
        </div>
      </div>

      {/* Metric Cards */}
      <div className="grid gap-4 sm:gap-6 grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 mb-8">
        {statCards.map((stat) => (
          <div
            key={stat.title}
            className={`group relative flex flex-col overflow-hidden rounded-3xl border border-border/50 bg-white p-6 shadow-sm transition-shadow duration-300 hover:shadow-xl ${stat.border}`}
          >
            <div className="flex justify-between items-start mb-6 relative z-10">
              <div
                className={`grid h-12 w-12 place-items-center rounded-2xl ${stat.color} transition-transform duration-300 group-hover:scale-110`}
              >
                <stat.icon className="h-6 w-6" />
              </div>
            </div>

            <div className="relative z-10">
              <div className="text-3xl font-display font-bold text-ink mb-1 tracking-tight">
                {stat.value}
              </div>
              <div className="text-sm font-medium text-mute">{stat.title}</div>
            </div>

            {/* Decorative background circle on hover */}
            <div
              className={`absolute -right-4 -bottom-4 w-24 h-24 rounded-full opacity-0 group-hover:opacity-10 transition-opacity duration-300 ${stat.color.split(" ")[0]}`}
            />
          </div>
        ))}
      </div>

      {/* Recent Orders Section */}
      <div className="bg-white rounded-3xl shadow-sm border border-border/50 overflow-hidden">
        <div className="p-6 sm:px-8 sm:py-6 border-b border-border/50 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-xl font-display font-semibold text-ink">Recent Orders</h2>
            <p className="text-sm text-mute mt-1">Latest transactions across your store.</p>
          </div>
          <button className="inline-flex min-h-11 items-center gap-1 rounded-xl px-2 text-sm font-semibold text-gold hover:text-cocoa-deep transition-colors">
            View All <ArrowRight className="w-4 h-4" />
          </button>
        </div>

        {/* Mobile View: Cards */}
        <div className="block md:hidden">
          <div className="divide-y divide-border/50">
            {metrics.recentOrders.map((order) => (
              <div key={order.id} className="p-6 hover:bg-slate-50/50 transition-colors">
                <div className="flex justify-between items-start mb-4">
                  <div>
                    <span className="font-mono text-xs font-semibold text-ink block mb-1">
                      #{order.id.slice(0, 8)}
                    </span>
                    <span className="text-xs text-mute">
                      {new Date(order.created_at).toLocaleDateString(undefined, {
                        month: "short",
                        day: "numeric",
                        year: "numeric",
                      })}
                    </span>
                  </div>
                  <span className="px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider rounded-full bg-blue-50 text-blue-600 border border-blue-200">
                    {order.status}
                  </span>
                </div>
                <div className="flex justify-between items-center mt-2 pt-4 border-t border-border/50">
                  <span className="text-sm font-medium text-ink flex items-center gap-2">
                    <div className="w-6 h-6 rounded-full bg-cream text-cocoa-deep flex items-center justify-center text-[10px] font-bold">
                      {order.user_id ? "U" : "G"}
                    </div>
                    {order.user_id ? `User ${order.user_id.slice(0, 4)}` : `Guest`}
                  </span>
                  <span className="font-bold text-ink">
                    ৳{Number(order.total_amount).toFixed(2)}
                  </span>
                </div>
              </div>
            ))}
            {metrics.recentOrders.length === 0 && (
              <div className="p-8 text-center text-mute text-sm">No orders found.</div>
            )}
          </div>
        </div>

        {/* Desktop View: Table */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-sm text-left whitespace-nowrap">
            <thead className="text-xs font-semibold text-mute uppercase bg-slate-50/80 border-b border-border/50">
              <tr>
                <th className="px-8 py-4">Order ID</th>
                <th className="px-6 py-4">Date</th>
                <th className="px-6 py-4">Customer</th>
                <th className="px-6 py-4">Status</th>
                <th className="px-8 py-4 text-right">Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/50">
              {metrics.recentOrders.map((order, i) => (
                <tr key={order.id} className="hover:bg-slate-50/50 transition-colors group">
                  <td className="px-8 py-5">
                    <span className="font-mono text-xs font-semibold text-ink group-hover:text-gold transition-colors">
                      #{order.id.slice(0, 8)}
                    </span>
                  </td>
                  <td className="px-6 py-5 text-mute">
                    {new Date(order.created_at).toLocaleDateString(undefined, {
                      month: "short",
                      day: "numeric",
                      year: "numeric",
                    })}
                  </td>
                  <td className="px-6 py-5">
                    <div className="flex items-center gap-3">
                      <div className="w-8 h-8 rounded-full bg-cream text-cocoa-deep flex items-center justify-center text-xs font-bold">
                        {order.user_id ? "U" : "G"}
                      </div>
                      <span className="font-medium text-ink">
                        {order.user_id ? `User ${order.user_id.slice(0, 6)}` : `Guest`}
                      </span>
                    </div>
                  </td>
                  <td className="px-6 py-5">
                    <span className="px-3 py-1.5 text-[10px] font-bold uppercase tracking-wider rounded-full bg-blue-50 text-blue-600 border border-blue-200">
                      {order.status}
                    </span>
                  </td>
                  <td className="px-8 py-5 text-right font-bold text-ink">
                    ৳{Number(order.total_amount).toFixed(2)}
                  </td>
                </tr>
              ))}
              {metrics.recentOrders.length === 0 && (
                <tr>
                  <td colSpan={5} className="px-8 py-12 text-center text-mute">
                    No orders found in the system.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
