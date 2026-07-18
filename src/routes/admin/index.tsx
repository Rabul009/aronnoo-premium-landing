import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { insforge } from "../../lib/insforge";
import {
  DollarSign,
  ShoppingBag,
  Package,
  TrendingUp,
  Loader2,
  ArrowUpRight,
  ArrowRight,
} from "lucide-react";

export const Route = createFileRoute("/admin/")({
  component: AdminDashboard,
});

type DashboardOrder = {
  id: string;
  total_amount: number | string;
  created_at: string;
  status?: string | null;
  user_id?: string | null;
};

// ── PERFORMANCE: Global cache for admin dashboard ──
let _cachedDashboardMetrics: {
  revenue: number;
  ordersToday: number;
  totalProducts: number;
  recentOrders: DashboardOrder[];
} | null = null;

function AdminDashboard() {
  const [metrics, setMetrics] = useState(
    _cachedDashboardMetrics || {
      revenue: 0,
      ordersToday: 0,
      totalProducts: 0,
      recentOrders: [] as DashboardOrder[],
    },
  );
  const [loading, setLoading] = useState(!_cachedDashboardMetrics);

  useEffect(() => {
    async function fetchDashboardData(isBackground = false) {
      try {
        const today = new Date();
        today.setHours(0, 0, 0, 0);

        // Fetch all orders
        const { data: allOrders } = await insforge.database
          .from("orders")
          .select("id,total_amount,created_at,status,user_id")
          .order("created_at", { ascending: false });
        const orders = (allOrders || []) as DashboardOrder[];
        const rev = orders.reduce((sum, o) => sum + Number(o.total_amount), 0);

        const todaysOrders = orders.filter((o) => new Date(o.created_at) >= today).length;

        const recent = orders
          .slice()
          .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
          .slice(0, 5);

        // Fetch products count
        const { count: productCount } = await insforge.database
          .from("products")
          .select("id", { count: "exact", head: true });

        const newMetrics = {
          revenue: rev,
          ordersToday: todaysOrders,
          totalProducts: productCount || 0,
          recentOrders: recent,
        };
        _cachedDashboardMetrics = newMetrics;
        setMetrics(newMetrics);
      } catch (err) {
        console.error("Dashboard data could not be loaded");
      } finally {
        if (!isBackground) setLoading(false);
      }
    }

    fetchDashboardData();
  }, []);

  if (loading) {
    return (
      <div className="flex h-[80vh] items-center justify-center">
        <div className="flex flex-col items-center gap-4">
          <Loader2 className="h-10 w-10 animate-spin text-gold" />
          <p className="text-sm font-medium text-mute animate-pulse">Loading dashboard...</p>
        </div>
      </div>
    );
  }

  const statCards = [
    {
      title: "Total Revenue",
      value: `৳${metrics.revenue.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
      icon: DollarSign,
      trend: "+12%",
      color: "bg-emerald-50 text-emerald-600",
      border: "group-hover:border-emerald-200",
    },
    {
      title: "Orders Today",
      value: metrics.ordersToday.toString(),
      icon: ShoppingBag,
      trend: "+4%",
      color: "bg-blue-50 text-blue-600",
      border: "group-hover:border-blue-200",
    },
    {
      title: "Active Products",
      value: metrics.totalProducts.toString(),
      icon: Package,
      trend: "+2%",
      color: "bg-amber-50 text-amber-600",
      border: "group-hover:border-amber-200",
    },
    {
      title: "Conversion Rate",
      value: "3.2%",
      icon: TrendingUp,
      trend: "+0.5%",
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
        {statCards.map((stat, i) => (
          <div
            key={i}
            className={`group bg-white p-6 rounded-3xl shadow-sm hover:shadow-xl hover:-translate-y-1 transition-all duration-300 border border-border/50 flex flex-col relative overflow-hidden cursor-pointer ${stat.border}`}
          >
            <div className="flex justify-between items-start mb-6 relative z-10">
              <div
                className={`grid h-12 w-12 place-items-center rounded-2xl ${stat.color} transition-transform duration-300 group-hover:scale-110`}
              >
                <stat.icon className="h-6 w-6" />
              </div>
              <span className="flex items-center gap-1 text-xs font-bold text-emerald-600 bg-emerald-50 px-2.5 py-1 rounded-full border border-emerald-100">
                <ArrowUpRight className="w-3 h-3" />
                {stat.trend}
              </span>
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
