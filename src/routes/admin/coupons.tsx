import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { insforge } from "../../lib/insforge";
import { Loader2, Plus, Trash2, Edit2, X, Search, Ticket, CalendarClock, Hash } from "lucide-react";
import { getErrorMessage } from "../../lib/utils";
import { Pagination } from "../../components/ui/pagination";
import { EmptyState } from "../../components/ui/EmptyState";
import { toast } from "sonner";

export const Route = createFileRoute("/admin/coupons")({
  component: AdminCoupons,
});

type CouponType = "percentage" | "fixed";

type Coupon = {
  id?: string;
  code: string;
  type: CouponType;
  value: number;
  minimum_spend: number;
  usage_limit: number;
  used_count?: number;
  is_active: boolean;
  created_at?: string;
};

// ── PERFORMANCE: Global cache for admin coupons ──
let _cachedAdminCoupons: Coupon[] | null = null;

function AdminCoupons() {
  const [coupons, setCoupons] = useState<Coupon[]>(_cachedAdminCoupons || []);
  const [loading, setLoading] = useState(!_cachedAdminCoupons);
  const [search, setSearch] = useState("");
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [form, setForm] = useState<Coupon>({
    code: "",
    type: "percentage",
    value: 10,
    minimum_spend: 0,
    usage_limit: 100,
    is_active: true,
  });

  // Pagination
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 15;

  useEffect(() => {
    fetchCoupons();
  }, []);

  async function fetchCoupons(isBackground = false) {
    if (!isBackground && !_cachedAdminCoupons) setLoading(true);
    try {
      const { data, error } = await insforge.database
        .from("coupons")
        .select("id,code,type,value,minimum_spend,usage_limit,used_count,is_active,created_at")
        .order("created_at", { ascending: false });
      if (error) throw error;
      if (data) {
        _cachedAdminCoupons = data as Coupon[];
        setCoupons(data as Coupon[]);
      }
    } catch (err) {
      console.error("Failed to fetch coupons");
    } finally {
      if (!isBackground) setLoading(false);
    }
  }

  async function handleDelete(id: string) {
    if (!confirm("Delete coupon?")) return;
    try {
      const { error } = await insforge.database.from("coupons").delete().eq("id", id);
      if (error) throw error;
      fetchCoupons();
    } catch (err) {
      console.error("Coupon deletion failed");
      toast.error(getErrorMessage(err, "Failed to delete coupon."));
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    try {
      const finalForm = { ...form };

      let error;
      if (finalForm.id) {
        const res = await insforge.database
          .from("coupons")
          .update(finalForm)
          .eq("id", finalForm.id);
        error = res.error;
      } else {
        const res = await insforge.database.from("coupons").insert([finalForm]);
        error = res.error;
      }

      if (error) throw error;

      setIsModalOpen(false);
      fetchCoupons();
    } catch (err) {
      console.error("Coupon save failed");
      toast.error(getErrorMessage(err, "Failed to save coupon."));
    }
  }

  const filteredCoupons = coupons.filter((c) =>
    c.code.toLowerCase().includes(search.toLowerCase()),
  );

  // Pagination logic
  const totalPages = Math.ceil(filteredCoupons.length / itemsPerPage);
  const paginatedCoupons = filteredCoupons.slice(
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
          <p className="text-sm font-medium text-mute animate-pulse">Loading coupons...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto">
      {/* Header & Toolbar */}
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-6 mb-8">
        <div>
          <h1 className="text-3xl font-display font-semibold text-ink">Coupons</h1>
          <p className="text-mute mt-1">Manage discount codes and promotional campaigns.</p>
        </div>
        <button
          onClick={() => {
            setForm({
              code: "",
              type: "percentage",
              value: 10,
              minimum_spend: 0,
              usage_limit: 100,
              is_active: true,
            });
            setIsModalOpen(true);
          }}
          className="flex items-center justify-center gap-2 bg-cocoa-deep text-cream px-6 py-3 rounded-xl font-semibold hover:bg-cocoa transition-all shadow-sm hover:shadow active:scale-95 shrink-0"
        >
          <Plus className="h-5 w-5" /> Create Coupon
        </button>
      </div>

      <div className="bg-white rounded-3xl shadow-sm border border-border/50 overflow-hidden mb-8">
        {/* Filters Bar */}
        <div className="p-4 sm:p-6 border-b border-border/50 bg-slate-50/50 flex flex-col sm:flex-row gap-4">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-mute" />
            <input
              type="text"
              placeholder="Search by coupon code..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="min-h-11 w-full pl-10 pr-4 bg-white border border-border rounded-xl text-sm focus:outline-none focus:border-gold focus:ring-4 focus:ring-gold/10 transition-all shadow-sm max-w-md uppercase"
            />
          </div>
        </div>

        {/* Mobile View: Cards */}
        <div className="block lg:hidden">
          <div className="divide-y divide-border/50">
            {paginatedCoupons.map((c) => (
              <div key={c.id} className="p-5 hover:bg-slate-50/50 transition-colors">
                <div className="flex justify-between items-start mb-4">
                  <div className="flex items-center gap-3">
                    <div className="h-10 w-10 rounded-xl bg-gold/10 text-gold flex items-center justify-center border border-gold/20">
                      <Ticket className="h-5 w-5" />
                    </div>
                    <div>
                      <div className="font-mono font-bold text-ink text-lg tracking-wider uppercase">
                        {c.code}
                      </div>
                      <span
                        className={`inline-block px-2 py-0.5 rounded text-[10px] uppercase font-bold tracking-wider border mt-1 ${c.is_active ? "bg-green-50 text-green-700 border-green-200" : "bg-slate-100 text-mute border-border"}`}
                      >
                        {c.is_active ? "Active" : "Disabled"}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="bg-slate-50 p-4 rounded-xl border border-border/50 mb-4 grid grid-cols-2 gap-4">
                  <div>
                    <span className="text-xs font-semibold text-mute uppercase block mb-1">
                      Discount
                    </span>
                    <span className="font-bold text-ink text-lg">
                      {c.type === "percentage" ? `${c.value}% OFF` : `৳${c.value} OFF`}
                    </span>
                  </div>
                  <div>
                    <span className="text-xs font-semibold text-mute uppercase block mb-1">
                      Usage
                    </span>
                    <span className="font-medium text-ink">
                      {c.used_count || 0} / {c.usage_limit}
                    </span>
                  </div>
                </div>

                <div className="flex justify-end gap-2 border-t border-border/50 pt-4">
                  <button
                    onClick={() => {
                      setForm(c);
                      setIsModalOpen(true);
                    }}
                    className="flex-1 flex min-h-11 items-center justify-center gap-2 px-4 bg-slate-100 text-ink rounded-lg text-sm font-semibold hover:bg-slate-200 transition-colors"
                  >
                    <Edit2 className="h-4 w-4" /> Edit
                  </button>
                  <button
                    onClick={() => c.id && handleDelete(c.id)}
                    className="flex min-h-11 items-center justify-center gap-2 px-4 bg-red-50 text-red-600 rounded-lg text-sm font-semibold hover:bg-red-100 transition-colors"
                    aria-label={`Delete ${c.code}`}
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Desktop View: Table */}
        <div className="hidden lg:block overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="text-xs font-semibold text-mute uppercase bg-slate-50/80 border-b border-border/50">
              <tr>
                <th className="px-6 py-4 whitespace-nowrap">Coupon Code</th>
                <th className="px-6 py-4 whitespace-nowrap">Discount Value</th>
                <th className="px-6 py-4 whitespace-nowrap">Usage Limit</th>
                <th className="px-6 py-4 whitespace-nowrap">Status</th>
                <th className="px-6 py-4 text-right whitespace-nowrap">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/50">
              {paginatedCoupons.map((c) => (
                <tr key={c.id} className="hover:bg-slate-50/50 transition-colors">
                  <td className="px-6 py-4 whitespace-nowrap">
                    <div className="flex items-center gap-3">
                      <div className="h-10 w-10 rounded-xl bg-gold/10 text-gold flex items-center justify-center border border-gold/20 shrink-0">
                        <Ticket className="h-5 w-5" />
                      </div>
                      <span className="font-mono font-bold text-ink text-base tracking-widest uppercase">
                        {c.code}
                      </span>
                    </div>
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap">
                    <div className="font-bold text-ink text-base">
                      {c.type === "percentage" ? `${c.value}% OFF` : `৳${c.value} OFF`}
                    </div>
                    {c.minimum_spend > 0 && (
                      <div className="text-xs text-mute mt-1">Min Spend: ৳{c.minimum_spend}</div>
                    )}
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap">
                    <div className="flex items-center gap-2">
                      <Hash className="w-4 h-4 text-mute" />
                      <span className="font-medium text-ink">
                        {c.used_count || 0} <span className="text-mute">/ {c.usage_limit}</span>
                      </span>
                    </div>
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap">
                    <span
                      className={`px-2.5 py-1 rounded-md text-[10px] uppercase font-bold tracking-wider border ${c.is_active ? "bg-green-50 text-green-700 border-green-200" : "bg-slate-100 text-mute border-border"}`}
                    >
                      {c.is_active ? "Active" : "Disabled"}
                    </span>
                  </td>
                  <td className="px-6 py-4 flex justify-end gap-2 whitespace-nowrap">
                    <button
                      onClick={() => {
                        setForm(c);
                        setIsModalOpen(true);
                      }}
                      className="grid h-11 w-11 place-items-center text-mute hover:text-gold transition rounded-md hover:bg-gold/10"
                      title="Edit"
                    >
                      <Edit2 className="h-4 w-4" />
                    </button>
                    <button
                      onClick={() => c.id && handleDelete(c.id)}
                      className="grid h-11 w-11 place-items-center text-mute hover:text-red-500 transition rounded-md hover:bg-red-50"
                      title="Delete"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Empty State */}
        {filteredCoupons.length === 0 ? (
          <EmptyState
            icon={Ticket}
            title="No coupons found"
            description={
              search
                ? "No coupons match your current search criteria."
                : "You haven't created any discount codes yet."
            }
            action={
              search ? (
                <button
                  onClick={() => setSearch("")}
                  className="text-gold font-medium hover:text-cocoa transition-colors"
                >
                  Clear search
                </button>
              ) : (
                <button
                  onClick={() => {
                    setForm({
                      code: "",
                      type: "percentage",
                      value: 10,
                      minimum_spend: 0,
                      usage_limit: 100,
                      is_active: true,
                    });
                    setIsModalOpen(true);
                  }}
                  className="text-gold font-medium hover:text-cocoa transition-colors"
                >
                  Create your first coupon
                </button>
              )
            }
          />
        ) : (
          <Pagination
            currentPage={currentPage}
            totalPages={totalPages}
            totalItems={filteredCoupons.length}
            itemsPerPage={itemsPerPage}
            onPageChange={setCurrentPage}
          />
        )}
      </div>

      {/* Premium Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-0 sm:p-6 bg-slate-900/40 backdrop-blur-md animate-in fade-in duration-200">
          <div className="w-full h-full sm:h-auto sm:max-w-2xl max-h-full sm:max-h-[90vh] rounded-none sm:rounded-3xl bg-white shadow-2xl overflow-hidden flex flex-col animate-in zoom-in-95 duration-200 border border-white/20">
            <div className="flex justify-between items-center p-6 border-b border-border/50 shrink-0 bg-slate-50/50">
              <h2 className="text-xl font-display font-bold text-ink">
                {form.id ? "Edit Coupon" : "Create New Coupon"}
              </h2>
              <button
                onClick={() => setIsModalOpen(false)}
                className="grid h-11 w-11 place-items-center text-mute hover:text-ink hover:bg-slate-100 rounded-full transition-colors"
                aria-label="Close coupon form"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="overflow-y-auto p-6 overscroll-contain pb-24 sm:pb-6">
              <form id="coupon-form" onSubmit={handleSubmit} className="space-y-6">
                {/* General Info */}
                <div className="space-y-4">
                  <div>
                    <label className="text-xs font-bold text-mute uppercase tracking-wider mb-2 block">
                      Coupon Code
                    </label>
                    <input
                      type="text"
                      required
                      value={form.code}
                      onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })}
                      className="w-full rounded-xl border border-border px-4 py-3 text-sm focus:border-gold focus:ring-4 focus:ring-gold/10 outline-none uppercase font-mono font-bold tracking-widest text-ink placeholder:font-sans placeholder:tracking-normal placeholder:font-normal transition-all"
                      placeholder="e.g. SUMMER24"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="text-xs font-bold text-mute uppercase tracking-wider mb-2 block">
                        Discount Type
                      </label>
                      <div className="relative">
                        <select
                          value={form.type}
                          onChange={(e) => setForm({ ...form, type: e.target.value as CouponType })}
                          className="w-full rounded-xl border border-border pl-4 pr-10 py-3 text-sm focus:border-gold focus:ring-4 focus:ring-gold/10 outline-none appearance-none transition-all font-medium"
                        >
                          <option value="percentage">Percentage (%)</option>
                          <option value="fixed">Fixed Amount (৳)</option>
                        </select>
                        <div className="absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none">
                          <svg
                            className="w-4 h-4 text-mute"
                            fill="none"
                            stroke="currentColor"
                            viewBox="0 0 24 24"
                          >
                            <path
                              strokeLinecap="round"
                              strokeLinejoin="round"
                              strokeWidth="2"
                              d="M19 9l-7 7-7-7"
                            ></path>
                          </svg>
                        </div>
                      </div>
                    </div>
                    <div>
                      <label className="text-xs font-bold text-mute uppercase tracking-wider mb-2 block">
                        Value
                      </label>
                      <input
                        type="number"
                        required
                        value={form.value}
                        onChange={(e) => setForm({ ...form, value: Number(e.target.value) })}
                        className="w-full rounded-xl border border-border px-4 py-3 text-sm focus:border-gold focus:ring-4 focus:ring-gold/10 outline-none transition-all font-medium"
                      />
                    </div>
                  </div>
                </div>

                {/* Rules */}
                <div className="pt-4 border-t border-border/50 space-y-4">
                  <h3 className="text-sm font-bold text-ink">Usage Rules</h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="text-xs font-bold text-mute uppercase tracking-wider mb-2 block">
                        Min Spend (৳)
                      </label>
                      <input
                        type="number"
                        value={form.minimum_spend}
                        onChange={(e) =>
                          setForm({ ...form, minimum_spend: Number(e.target.value) })
                        }
                        className="w-full rounded-xl border border-border px-4 py-3 text-sm focus:border-gold focus:ring-4 focus:ring-gold/10 outline-none transition-all"
                      />
                    </div>
                    <div>
                      <label className="text-xs font-bold text-mute uppercase tracking-wider mb-2 block">
                        Usage Limit
                      </label>
                      <input
                        type="number"
                        value={form.usage_limit}
                        onChange={(e) => setForm({ ...form, usage_limit: Number(e.target.value) })}
                        className="w-full rounded-xl border border-border px-4 py-3 text-sm focus:border-gold focus:ring-4 focus:ring-gold/10 outline-none transition-all"
                      />
                    </div>
                  </div>
                </div>

                {/* Status Toggle */}
                <div className="pt-4 border-t border-border/50">
                  <label className="flex items-center justify-between cursor-pointer p-4 rounded-xl border border-border/50 hover:bg-slate-50 transition-colors">
                    <div>
                      <div className="text-sm font-bold text-ink">Active Status</div>
                      <div className="text-xs text-mute mt-0.5">
                        Enable or disable this coupon instantly
                      </div>
                    </div>
                    <div className="relative">
                      <input
                        type="checkbox"
                        className="sr-only peer"
                        checked={form.is_active}
                        onChange={(e) => setForm({ ...form, is_active: e.target.checked })}
                      />
                      <div className="w-11 h-6 bg-slate-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-green-500"></div>
                    </div>
                  </label>
                </div>
              </form>
            </div>

            <div className="p-6 border-t border-border/50 bg-slate-50/50 shrink-0">
              <button
                type="submit"
                form="coupon-form"
                className="min-h-12 w-full bg-cocoa-deep text-cream text-sm font-bold rounded-xl hover:bg-cocoa active:scale-[0.98] transition-all shadow-sm flex items-center justify-center gap-2"
              >
                {form.id ? "Save Changes" : "Create Coupon"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
