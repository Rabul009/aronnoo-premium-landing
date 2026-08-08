import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useQueryClient, useQuery, useMutation, keepPreviousData } from "@tanstack/react-query";
import { clientLogger } from "../../lib/logger";
import {
  deleteAdminResource,
  parseAdminRows,
  saveAdminDeliveryZone,
} from "../../lib/admin-data.server";
import { Loader2, Plus, Trash2, Edit2, X, MapPin, Truck, Search, Clock } from "lucide-react";
import { getErrorMessage } from "../../lib/utils";
import { Pagination } from "../../components/ui/pagination";
import { EmptyState } from "../../components/ui/EmptyState";
import { ConfirmDeleteDialog } from "../../components/ui/ConfirmDeleteDialog";
import { toast } from "sonner";
import { useDebouncedValue } from "../../hooks/useDebouncedValue";
import { adminResourceQueryOptions } from "../../lib/adminQueryOptions";

export const Route = createFileRoute("/admin/delivery")({
  head: () => ({ meta: [{ title: "Delivery Zones | Store Admin" }] }),
  validateSearch: (search: Record<string, unknown>) => ({
    q: typeof search.q === "string" ? search.q : "",
    page: Math.max(1, Math.floor(Number(search.page) || 1)),
  }),
  loaderDeps: ({ search }) => search,
  loader: ({ context, deps }) =>
    context.queryClient.ensureQueryData(
      adminResourceQueryOptions("deliveryZones", {
        q: deps.q,
        page: deps.page,
        pageSize: 15,
      }),
    ),
  component: AdminDeliveryZones,
});

type DeliveryZone = {
  id?: string;
  zone_name: string;
  charge: number;
  estimated_days: string;
  is_active: boolean;
  created_at?: string;
};

// ── PERFORMANCE: Global cache for admin delivery zones ──
function AdminDeliveryZones() {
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

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<DeliveryZone | null>(null);
  const [form, setForm] = useState<DeliveryZone>({
    zone_name: "",
    charge: 0,
    estimated_days: "3-5 business days",
    is_active: true,
  });

  // Pagination
  const itemsPerPage = 15;

  const {
    data: result,
    isLoading,
    isPlaceholderData,
  } = useQuery({
    ...adminResourceQueryOptions("deliveryZones", {
      q: search.q,
      page: search.page,
      pageSize: itemsPerPage,
    }),
    placeholderData: keepPreviousData,
  });

  const zones = result?.success ? parseAdminRows<DeliveryZone>(result.rowsJson) : [];
  const totalItems = result?.success ? result.total : 0;

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteAdminResource({ data: { resource: "delivery_zones", id } }),
    onSuccess: (res) => {
      if (!res.success) throw new Error(res.error);
      queryClient.invalidateQueries({ queryKey: ["admin", "deliveryZones"] });
      toast.success("Delivery zone deleted.");
      setPendingDelete(null);
    },
    onError: (err) => {
      clientLogger.error("admin.delivery_zone_delete_failed");
      toast.error(getErrorMessage(err, "Failed to delete delivery zone."));
    },
  });

  async function handleDelete() {
    if (!pendingDelete?.id || deleteMutation.isPending) return;
    deleteMutation.mutate(pendingDelete.id);
  }

  const saveMutation = useMutation({
    mutationFn: (data: any) => saveAdminDeliveryZone({ data }),
    onSuccess: (res, variables) => {
      if (!res.success) throw new Error(res.error);
      queryClient.invalidateQueries({ queryKey: ["admin", "deliveryZones"] });
      toast.success(variables.id ? "Delivery zone updated." : "Delivery zone created.");
      setIsModalOpen(false);
    },
    onError: (err) => {
      clientLogger.error("admin.delivery_zone_save_failed");
      toast.error(getErrorMessage(err, "Failed to save delivery zone."));
    },
  });

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (saveMutation.isPending) return;
    saveMutation.mutate({
      id: form.id,
      zoneName: form.zone_name,
      charge: form.charge,
      estimatedDays: form.estimated_days,
      isActive: form.is_active,
    });
  }

  const totalPages = Math.ceil(totalItems / itemsPerPage);
  const paginatedZones = zones;

  if (isLoading) {
    return (
      <div className="max-w-7xl mx-auto">
        <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-6 mb-8">
          <div>
            <div className="h-9 w-48 bg-slate-200 rounded-lg animate-pulse mb-2"></div>
            <div className="h-5 w-64 bg-slate-100 rounded-lg animate-pulse"></div>
          </div>
          <div className="h-12 w-full md:w-36 bg-slate-200 rounded-xl animate-pulse"></div>
        </div>
        <div className="bg-white rounded-3xl shadow-sm border border-border/50 overflow-hidden mb-8">
          <div className="p-4 sm:p-6 border-b border-border/50 bg-slate-50/50">
            <div className="h-11 w-full max-w-md bg-slate-200 rounded-xl animate-pulse"></div>
          </div>
          <div className="divide-y divide-border/50">
            {Array.from({ length: 5 }).map((_, i) => (
              <div key={i} className="p-5 flex items-center gap-4">
                <div className="w-10 h-10 rounded-xl bg-slate-200 animate-pulse shrink-0"></div>
                <div className="flex-1 space-y-2">
                  <div className="h-5 w-1/4 bg-slate-200 rounded-lg animate-pulse"></div>
                  <div className="h-4 w-1/3 bg-slate-100 rounded-lg animate-pulse"></div>
                </div>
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
          <h1 className="text-3xl font-display font-semibold text-ink">Delivery Zones</h1>
          <p className="text-mute mt-1">Manage shipping rates and regional delivery times.</p>
        </div>
        <button
          onClick={() => {
            setForm({
              zone_name: "",
              charge: 0,
              estimated_days: "3-5 business days",
              is_active: true,
            });
            setIsModalOpen(true);
          }}
          className="flex items-center justify-center gap-2 bg-cocoa-deep text-cream px-6 py-3 rounded-xl font-semibold hover:bg-cocoa transition-all shadow-sm hover:shadow active:scale-95 shrink-0"
        >
          <Plus className="h-5 w-5" /> Add Zone
        </button>
      </div>

      <div className="bg-white rounded-3xl shadow-sm border border-border/50 overflow-hidden mb-8">
        {/* Filters Bar */}
        <div className="p-4 sm:p-6 border-b border-border/50 bg-slate-50/50 flex flex-col sm:flex-row gap-4">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-mute" />
            <input
              type="text"
              placeholder="Search delivery zones..."
              value={searchDraft}
              onChange={(e) => setSearchDraft(e.target.value)}
              className="min-h-11 w-full pl-10 pr-4 bg-white border border-border rounded-xl text-sm focus:outline-none focus:border-gold focus:ring-4 focus:ring-gold/10 transition-all shadow-sm max-w-md"
            />
          </div>
        </div>

        {/* Mobile View: Cards */}
        <div className="block md:hidden">
          <div className="divide-y divide-border/50">
            {paginatedZones.map((z) => (
              <div key={z.id} className="p-5 hover:bg-slate-50/50 transition-colors">
                <div className="flex justify-between items-start mb-4">
                  <div className="flex items-center gap-3">
                    <div className="h-10 w-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center border border-blue-100">
                      <MapPin className="h-5 w-5" />
                    </div>
                    <div>
                      <div className="font-semibold text-ink text-lg">{z.zone_name}</div>
                      <span
                        className={`inline-block px-2 py-0.5 rounded text-[10px] uppercase font-bold tracking-wider border mt-1 ${z.is_active ? "bg-green-50 text-green-700 border-green-200" : "bg-slate-100 text-mute border-border"}`}
                      >
                        {z.is_active ? "Active" : "Disabled"}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="bg-slate-50 p-4 rounded-xl border border-border/50 mb-4 grid grid-cols-2 gap-4">
                  <div>
                    <span className="text-xs font-semibold text-mute uppercase block mb-1 flex items-center gap-1.5">
                      <Truck className="w-3.5 h-3.5" /> Charge
                    </span>
                    <span className="font-bold text-ink text-lg">
                      {z.charge === 0 ? "Free" : `৳${Number(z.charge).toFixed(2)}`}
                    </span>
                  </div>
                  <div>
                    <span className="text-xs font-semibold text-mute uppercase block mb-1 flex items-center gap-1.5">
                      <Clock className="w-3.5 h-3.5" /> Time
                    </span>
                    <span className="font-medium text-ink text-sm">{z.estimated_days}</span>
                  </div>
                </div>

                <div className="flex justify-end gap-2 border-t border-border/50 pt-4">
                  <button
                    onClick={() => {
                      setForm(z);
                      setIsModalOpen(true);
                    }}
                    className="flex-1 flex min-h-11 items-center justify-center gap-2 px-4 bg-slate-100 text-ink rounded-lg text-sm font-semibold hover:bg-slate-200 transition-colors"
                  >
                    <Edit2 className="h-4 w-4" /> Edit
                  </button>
                  <button
                    onClick={() => z.id && setPendingDelete(z)}
                    className="flex min-h-11 items-center justify-center gap-2 px-4 bg-red-50 text-red-600 rounded-lg text-sm font-semibold hover:bg-red-100 transition-colors"
                    aria-label={`Delete ${z.zone_name}`}
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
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
                <th className="px-6 py-4 whitespace-nowrap">Zone Name</th>
                <th className="px-6 py-4 whitespace-nowrap">Shipping Charge</th>
                <th className="px-6 py-4 whitespace-nowrap">Estimated Delivery</th>
                <th className="px-6 py-4 whitespace-nowrap">Status</th>
                <th className="px-6 py-4 text-right whitespace-nowrap">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/50">
              {paginatedZones.map((z) => (
                <tr key={z.id} className="hover:bg-slate-50/50 transition-colors">
                  <td className="px-6 py-4 whitespace-nowrap">
                    <div className="flex items-center gap-3">
                      <div className="h-10 w-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center border border-blue-100 shrink-0">
                        <MapPin className="h-5 w-5" />
                      </div>
                      <span className="font-semibold text-ink text-base">{z.zone_name}</span>
                    </div>
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap">
                    <div className="font-bold text-ink text-lg">
                      {z.charge === 0 ? (
                        <span className="text-green-600">Free</span>
                      ) : (
                        `৳${Number(z.charge).toFixed(2)}`
                      )}
                    </div>
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap">
                    <div className="flex items-center gap-2">
                      <Clock className="w-4 h-4 text-mute" />
                      <span className="font-medium text-ink">{z.estimated_days}</span>
                    </div>
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap">
                    <span
                      className={`px-2.5 py-1 rounded-md text-[10px] uppercase font-bold tracking-wider border ${z.is_active ? "bg-green-50 text-green-700 border-green-200" : "bg-slate-100 text-mute border-border"}`}
                    >
                      {z.is_active ? "Active" : "Disabled"}
                    </span>
                  </td>
                  <td className="px-6 py-4 flex justify-end gap-2 whitespace-nowrap">
                    <button
                      onClick={() => {
                        setForm(z);
                        setIsModalOpen(true);
                      }}
                      className="grid h-11 w-11 place-items-center text-mute hover:text-gold transition rounded-md hover:bg-gold/10"
                      title="Edit"
                    >
                      <Edit2 className="h-4 w-4" />
                    </button>
                    <button
                      onClick={() => z.id && setPendingDelete(z)}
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
        {totalItems === 0 ? (
          <EmptyState
            icon={MapPin}
            title="No delivery zones found"
            description={
              searchDraft
                ? "No zones match your current search criteria."
                : "You haven't set up any delivery zones yet."
            }
            action={
              searchDraft ? (
                <button
                  onClick={() => setSearchDraft("")}
                  className="text-gold font-medium hover:text-cocoa transition-colors"
                >
                  Clear search
                </button>
              ) : (
                <button
                  onClick={() => {
                    setForm({
                      zone_name: "",
                      charge: 0,
                      estimated_days: "3-5 business days",
                      is_active: true,
                    });
                    setIsModalOpen(true);
                  }}
                  className="text-gold font-medium hover:text-cocoa transition-colors"
                >
                  Create your first zone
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

      {/* Premium Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-0 sm:p-6 bg-slate-900/40 backdrop-blur-md animate-in fade-in duration-200">
          <div className="w-full h-full sm:h-auto sm:max-w-2xl max-h-full sm:max-h-[90vh] rounded-none sm:rounded-3xl bg-white shadow-2xl overflow-hidden flex flex-col animate-in zoom-in-95 duration-200 border border-white/20">
            <div className="flex justify-between items-center p-6 border-b border-border/50 shrink-0 bg-slate-50/50">
              <h2 className="text-xl font-display font-bold text-ink">
                {form.id ? "Edit Delivery Zone" : "New Delivery Zone"}
              </h2>
              <button
                onClick={() => setIsModalOpen(false)}
                className="grid h-11 w-11 place-items-center text-mute hover:text-ink hover:bg-slate-100 rounded-full transition-colors"
                aria-label="Close delivery zone form"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="overflow-y-auto p-6 overscroll-contain pb-24 sm:pb-6">
              <form id="zone-form" onSubmit={handleSubmit} className="space-y-6">
                <div className="space-y-4">
                  <div>
                    <label className="text-xs font-bold text-mute uppercase tracking-wider mb-2 block">
                      Zone Name
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="e.g. Inside Dhaka"
                      value={form.zone_name}
                      onChange={(e) => setForm({ ...form, zone_name: e.target.value })}
                      className="w-full rounded-xl border border-border px-4 py-3 text-sm focus:border-gold focus:ring-4 focus:ring-gold/10 outline-none transition-all font-medium"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="text-xs font-bold text-mute uppercase tracking-wider mb-2 block">
                        Shipping Charge (৳)
                      </label>
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        required
                        value={form.charge}
                        onChange={(e) => setForm({ ...form, charge: Number(e.target.value) })}
                        className="w-full rounded-xl border border-border px-4 py-3 text-sm focus:border-gold focus:ring-4 focus:ring-gold/10 outline-none transition-all font-medium"
                      />
                    </div>
                    <div>
                      <label className="text-xs font-bold text-mute uppercase tracking-wider mb-2 block">
                        Est. Time
                      </label>
                      <input
                        type="text"
                        required
                        placeholder="e.g. 1-2 days"
                        value={form.estimated_days}
                        onChange={(e) => setForm({ ...form, estimated_days: e.target.value })}
                        className="w-full rounded-xl border border-border px-4 py-3 text-sm focus:border-gold focus:ring-4 focus:ring-gold/10 outline-none transition-all font-medium"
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
                        Customers can select this zone at checkout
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
                form="zone-form"
                disabled={saveMutation.isPending}
                className="min-h-12 w-full bg-cocoa-deep text-cream text-sm font-bold rounded-xl hover:bg-cocoa active:scale-[0.98] transition-all shadow-sm flex items-center justify-center gap-2"
              >
                {saveMutation.isPending && (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                )}
                {saveMutation.isPending ? "Saving..." : form.id ? "Save Changes" : "Create Zone"}
              </button>
            </div>
          </div>
        </div>
      )}
      <ConfirmDeleteDialog
        open={Boolean(pendingDelete)}
        title="Delete delivery zone?"
        description={`This will permanently remove ${pendingDelete?.zone_name || "the selected delivery zone"}.`}
        pending={deleteMutation.isPending}
        onOpenChange={(open) => !open && setPendingDelete(null)}
        onConfirm={handleDelete}
      />
    </div>
  );
}
