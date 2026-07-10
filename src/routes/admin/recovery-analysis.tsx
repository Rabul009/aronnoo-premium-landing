import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { insforge } from "../../lib/insforge";
import { Loader2, TrendingUp, DollarSign, ShoppingCart, Percent, AlertCircle } from "lucide-react";

export const Route = createFileRoute("/admin/recovery-analysis")({
  component: AdminRecoveryAnalysis,
});

// ── PERFORMANCE: Global cache for admin recovery analysis ──
let _cachedAdminRecoveryStats: {
  totalIncomplete: number;
  totalRecovered: number;
  recoveredRevenue: number;
  lostRevenue: number;
} | null = null;

function AdminRecoveryAnalysis() {
  const [loading, setLoading] = useState(!_cachedAdminRecoveryStats);
  const [stats, setStats] = useState(
    _cachedAdminRecoveryStats || {
      totalIncomplete: 0,
      totalRecovered: 0,
      recoveredRevenue: 0,
      lostRevenue: 0,
    },
  );

  useEffect(() => {
    fetchStats();

    const interval = setInterval(() => {
      if (!document.hidden) {
        fetchStats(true);
      }
    }, 30000);

    return () => clearInterval(interval);
  }, []);

  async function fetchStats(isBackground = false) {
    if (!isBackground && !_cachedAdminRecoveryStats) setLoading(true);
    try {
      const { data, error } = await insforge.database
        .from("incomplete_orders")
        .select("status,cart_total");
      if (error) throw error;

      if (data) {
        let totalInc = 0;
        let totalRec = 0;
        let recRev = 0;
        let lostRev = 0;

        data.forEach((order) => {
          const val = Number(order.cart_total) || 0;
          if (order.status === "recovered") {
            totalRec++;
            recRev += val;
          } else {
            totalInc++;
            lostRev += val;
          }
        });

        const newStats = {
          totalIncomplete: totalInc + totalRec,
          totalRecovered: totalRec,
          recoveredRevenue: recRev,
          lostRevenue: lostRev,
        };
        _cachedAdminRecoveryStats = newStats;
        setStats(newStats);
      }
    } catch (err) {
      console.error("Failed to fetch recovery stats:", err);
    } finally {
      if (!isBackground) setLoading(false);
    }
  }

  if (loading) {
    return (
      <div className="flex h-[80vh] items-center justify-center">
        <div className="flex flex-col items-center gap-4">
          <Loader2 className="h-10 w-10 animate-spin text-gold" />
          <p className="text-sm font-medium text-mute animate-pulse">Analyzing recovery data...</p>
        </div>
      </div>
    );
  }

  const recoveryRate =
    stats.totalIncomplete > 0
      ? Math.round((stats.totalRecovered / stats.totalIncomplete) * 100)
      : 0;

  return (
    <div className="max-w-7xl mx-auto">
      {/* Header */}
      <div className="mb-8">
        <h1 className="text-3xl font-display font-semibold text-ink">Recovery Analysis</h1>
        <p className="text-mute mt-1">Track the performance of your cart recovery efforts.</p>
      </div>

      {/* Metrics Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6 mb-8">
        <div className="bg-white p-6 rounded-3xl shadow-sm border border-border/50 hover:shadow-md hover:-translate-y-1 transition-all duration-300">
          <div className="flex items-center gap-4 mb-4">
            <div className="h-12 w-12 rounded-2xl bg-slate-100 text-slate-600 flex items-center justify-center shrink-0 border border-border/50">
              <ShoppingCart className="h-6 w-6" />
            </div>
            <p className="text-sm font-bold text-mute uppercase tracking-wider">Total Abandoned</p>
          </div>
          <div>
            <p className="text-3xl font-display font-bold text-ink">{stats.totalIncomplete}</p>
          </div>
        </div>

        <div className="bg-white p-6 rounded-3xl shadow-sm border border-border/50 hover:shadow-md hover:-translate-y-1 transition-all duration-300 relative overflow-hidden">
          <div className="absolute -right-6 -top-6 w-24 h-24 bg-green-50 rounded-full opacity-50 pointer-events-none blur-2xl"></div>
          <div className="flex items-center gap-4 mb-4 relative">
            <div className="h-12 w-12 rounded-2xl bg-green-50 text-green-600 flex items-center justify-center shrink-0 border border-green-100">
              <TrendingUp className="h-6 w-6" />
            </div>
            <p className="text-sm font-bold text-mute uppercase tracking-wider">Recovered</p>
          </div>
          <div className="relative">
            <p className="text-3xl font-display font-bold text-ink">{stats.totalRecovered}</p>
          </div>
        </div>

        <div className="bg-white p-6 rounded-3xl shadow-sm border border-border/50 hover:shadow-md hover:-translate-y-1 transition-all duration-300 relative overflow-hidden">
          <div className="absolute -right-6 -top-6 w-24 h-24 bg-gold/10 rounded-full opacity-50 pointer-events-none blur-2xl"></div>
          <div className="flex items-center gap-4 mb-4 relative">
            <div className="h-12 w-12 rounded-2xl bg-gold/10 text-gold flex items-center justify-center shrink-0 border border-gold/20">
              <Percent className="h-6 w-6" />
            </div>
            <p className="text-sm font-bold text-mute uppercase tracking-wider">Recovery Rate</p>
          </div>
          <div className="relative">
            <p className="text-3xl font-display font-bold text-ink">{recoveryRate}%</p>
          </div>
        </div>

        <div className="bg-white p-6 rounded-3xl shadow-sm border border-border/50 hover:shadow-md hover:-translate-y-1 transition-all duration-300 relative overflow-hidden">
          <div className="absolute -right-6 -top-6 w-24 h-24 bg-emerald-50 rounded-full opacity-50 pointer-events-none blur-2xl"></div>
          <div className="flex items-center gap-4 mb-4 relative">
            <div className="h-12 w-12 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0 border border-emerald-100">
              <DollarSign className="h-6 w-6" />
            </div>
            <p className="text-sm font-bold text-mute uppercase tracking-wider">
              Revenue Recovered
            </p>
          </div>
          <div className="relative">
            <p className="text-3xl font-display font-bold text-emerald-700">
              ৳{stats.recoveredRevenue.toFixed(2)}
            </p>
          </div>
        </div>
      </div>

      {/* Insights Section */}
      <div className="bg-white rounded-3xl shadow-sm border border-border/50 p-6 sm:p-8">
        <h2 className="text-xl font-display font-semibold text-ink mb-6 flex items-center gap-2">
          Revenue Impact Analysis
        </h2>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between p-6 bg-red-50/50 rounded-2xl border border-red-100 relative overflow-hidden">
            <div className="absolute left-0 top-0 bottom-0 w-1 bg-red-400"></div>
            <div className="mb-4 sm:mb-0">
              <div className="flex items-center gap-2 mb-1">
                <AlertCircle className="w-4 h-4 text-red-500" />
                <p className="font-bold text-red-900 text-lg">Potential Lost Revenue</p>
              </div>
              <p className="text-sm text-red-700">Value of carts still marked as incomplete.</p>
            </div>
            <span className="text-2xl font-display font-bold text-red-600 bg-white/60 px-4 py-2 rounded-xl border border-red-200/50">
              ৳{stats.lostRevenue.toFixed(2)}
            </span>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between p-6 bg-emerald-50/50 rounded-2xl border border-emerald-100 relative overflow-hidden">
            <div className="absolute left-0 top-0 bottom-0 w-1 bg-emerald-400"></div>
            <div className="mb-4 sm:mb-0">
              <div className="flex items-center gap-2 mb-1">
                <TrendingUp className="w-4 h-4 text-emerald-500" />
                <p className="font-bold text-emerald-900 text-lg">Total Revenue Saved</p>
              </div>
              <p className="text-sm text-emerald-700">
                Value successfully recovered into live orders.
              </p>
            </div>
            <span className="text-2xl font-display font-bold text-emerald-600 bg-white/60 px-4 py-2 rounded-xl border border-emerald-200/50">
              ৳{stats.recoveredRevenue.toFixed(2)}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
