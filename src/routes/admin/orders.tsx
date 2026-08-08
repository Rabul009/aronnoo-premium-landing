import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  bulkUpdateOrderStatus,
  reconcileCourierConsignment,
  retryCourierConsignment,
  updateOrderStatus,
} from "../../lib/order-status.server";
import { clientLogger } from "../../lib/logger";
import { adminOrdersQueryOptions } from "../../lib/adminQueryOptions";
import { toast } from "sonner";
import {
  Loader2,
  Search,
  CheckCircle2,
  Package,
  Calendar,
  ShoppingCart,
  Clock,
  RotateCw,
  Truck,
  XCircle,
  ShieldAlert,
  Trash2,
  MoreHorizontal,
  Eye,
  Check,
  XSquare,
  AlertTriangle,
  X,
  CreditCardIcon as CreditCard,
  MapPin,
  Phone,
  User,
  ShoppingBag,
} from "lucide-react";
import { Pagination } from "../../components/ui/pagination";
import { getPrimaryImage } from "../../lib/imageUtils";
import { EmptyState } from "../../components/ui/EmptyState";
import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import type { Product } from "../../types";
import { useDebouncedValue } from "../../hooks/useDebouncedValue";
import { queryKeys } from "../../lib/queryKeys";

interface OrdersSearch {
  q: string;
  page: number;
  status: string;
  dateRange: string;
}

export const Route = createFileRoute("/admin/orders")({
  head: () => ({ meta: [{ title: "Orders | Store Admin" }] }),
  validateSearch: (search: Record<string, unknown>): OrdersSearch => ({
    q: typeof search.q === "string" ? search.q : "",
    page: Math.max(1, Math.floor(Number(search.page) || 1)),
    status: typeof search.status === "string" ? search.status : "all",
    dateRange: typeof search.dateRange === "string" ? search.dateRange : "all",
  }),
  loaderDeps: ({ search }) => search,
  loader: ({ context, deps }) =>
    context.queryClient.ensureQueryData(
      adminOrdersQueryOptions({
        q: deps.q,
        status: deps.status as
          | "all"
          | "flagged"
          | "trashed"
          | "pending"
          | "processing"
          | "shipped"
          | "delivered"
          | "cancelled",
        dateRange: deps.dateRange as "all" | "day" | "week" | "month" | "year",
        page: deps.page,
        pageSize: 15,
      }),
    ),
  component: AdminOrders,
});

const STATUSES = ["pending", "processing", "shipped", "delivered", "cancelled"];

const STATUS_STYLES: Record<string, string> = {
  pending: "bg-[#fff6e6] text-[#b45309]",
  processing: "bg-[#e0f2fe] text-[#0369a1]",
  shipped: "bg-[#f3e8ff] text-[#6b21a8]",
  delivered: "bg-[#dcfce7] text-[#15803d]",
  cancelled: "bg-[#fee2e2] text-[#b91c1c]",
};

type OrderItem = {
  product: Pick<Product, "id" | "name" | "price" | "image_url" | "images">;
  quantity: number;
};

function getErrorText(err: unknown, fallback: string) {
  return err instanceof Error ? err.message : fallback;
}

type AdminOrder = {
  id: string;
  created_at: string;
  total_amount: number | string;
  items?: OrderItem[] | null;
  shipping_address?: string | null;
  status?: string | null;
  tracking_id?: string | null;
  courier_status?: string | null;
  payment_method?: string | null;
  payment_status?: string | null;
};

// Date filter label <-> URL dateRange mapping
const DATE_FILTER_MAP: Record<string, string> = {
  Today: "day",
  "This Week": "week",
  "This Month": "month",
  "This Year": "year",
  "All Time": "all",
};
const DATE_RANGE_REVERSE: Record<string, string> = Object.fromEntries(
  Object.entries(DATE_FILTER_MAP).map(([k, v]) => [v, k]),
);

// ── PERFORMANCE: TanStack Query-driven admin orders ──
function AdminOrders() {
  const queryClient = useQueryClient();
  const navigate = useNavigate({ from: Route.fullPath });
  const search = Route.useSearch();

  const { q: searchQuery, page: currentPage, status: filterType, dateRange } = search;
  const dateFilter = DATE_RANGE_REVERSE[dateRange] || "All Time";
  const itemsPerPage = 15;

  // Local draft for debounced search
  const [searchDraft, setSearchDraft] = useState(searchQuery);
  const debouncedSearch = useDebouncedValue(searchDraft);

  // Sync debounced search to URL
  useMemo(() => {
    if (debouncedSearch !== searchQuery) {
      navigate({ search: (prev) => ({ ...prev, q: debouncedSearch, page: 1 }) });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debouncedSearch]);

  // Modal State
  const [viewingOrder, setViewingOrder] = useState<AdminOrder | null>(null);

  // Bulk selection state
  const [selectedOrderIds, setSelectedOrderIds] = useState<string[]>([]);

  // ── Data query ──
  const {
    data: ordersData,
    isLoading,
    isPlaceholderData,
  } = useQuery({
    ...adminOrdersQueryOptions({
      q: searchQuery,
      status: filterType as
        | "all"
        | "flagged"
        | "trashed"
        | "pending"
        | "processing"
        | "shipped"
        | "delivered"
        | "cancelled",
      dateRange: dateRange as "all" | "day" | "week" | "month" | "year",
      page: currentPage,
      pageSize: itemsPerPage,
    }),
    placeholderData: (prev) => prev,
  });

  const orders = (ordersData?.items as AdminOrder[]) || [];
  const totalItems = ordersData?.total || 0;
  const totalPages = ordersData?.totalPages || 1;
  const facets = ordersData?.facets || { flaggedCount: 0, cancelledCount: 0, activeRevenue: 0 };
  const loadError =
    !ordersData?.success && !isLoading ? ordersData?.error || "Orders could not be loaded." : "";

  // ── Navigation helpers ──
  const setFilterType = (val: string) =>
    navigate({ search: (prev) => ({ ...prev, status: val, page: 1 }) });
  const setDateFilter = (label: string) =>
    navigate({ search: (prev) => ({ ...prev, dateRange: DATE_FILTER_MAP[label] || "all", page: 1 }) });
  const setCurrentPage = (page: number) =>
    navigate({ search: (prev) => ({ ...prev, page }) });

  // ── Mutations ──
  const statusMutation = useMutation({
    mutationFn: async ({ id, newStatus }: { id: string; newStatus: string }) => {
      const result = await updateOrderStatus({ data: { orderId: id, status: newStatus } });
      if (!result.success) throw new Error(result.error || "Failed to update order status.");
      return result;
    },
    onSuccess: (result, { id, newStatus }) => {
      queryClient.invalidateQueries({ queryKey: queryKeys.admin.all });
      if (viewingOrder && viewingOrder.id === id) {
        setViewingOrder((prev) =>
          prev
            ? { ...prev, status: result.order.status, tracking_id: result.order.tracking_id }
            : null,
        );
      }
      if (newStatus === "shipped" && result.order.tracking_id) {
        toast.success("Order shipped. Tracking: " + result.order.tracking_id);
      } else {
        toast.success(`Order status updated to ${newStatus}.`);
      }
    },
    onError: (err: unknown) => {
      clientLogger.error("admin.order_status_failed");
      toast.error(getErrorText(err, "Failed to update order status. Please try again."));
    },
  });

  const retryMutation = useMutation({
    mutationFn: async (id: string) => {
      const res = await retryCourierConsignment({ data: { orderId: id } });
      if (!res.success) throw new Error(res.error || "Failed to create consignment.");
      return res;
    },
    onSuccess: (res, id) => {
      toast.success("Courier consignment created! Tracking: " + res.order.tracking_id);
      queryClient.invalidateQueries({ queryKey: queryKeys.admin.all });
      if (viewingOrder && viewingOrder.id === id) {
        setViewingOrder((prev) =>
          prev ? { ...prev, tracking_id: res.order.tracking_id } : null,
        );
      }
    },
    onError: (err: unknown) => {
      clientLogger.error("admin.courier_retry_failed");
      toast.error(getErrorText(err, "Failed to retry courier. Please try again."));
    },
  });

  const reconcileMutation = useMutation({
    mutationFn: async (id: string) => {
      const result = await reconcileCourierConsignment({ data: { orderId: id } });
      if (!result.success) throw new Error(result.error || "Courier reconciliation failed.");
      return result;
    },
    onSuccess: () => {
      toast.success("Courier status reconciled without creating a duplicate consignment.");
      queryClient.invalidateQueries({ queryKey: queryKeys.admin.all });
    },
    onError: (err: unknown) => {
      toast.error(getErrorText(err, "Courier reconciliation could not be completed."));
    },
  });

  const bulkMutation = useMutation({
    mutationFn: async ({ newStatus }: { newStatus: string }) => {
      const result = await bulkUpdateOrderStatus({
        data: {
          orderIds: selectedOrderIds,
          status: newStatus as
            | "pending"
            | "processing"
            | "shipped"
            | "delivered"
            | "return_requested"
            | "returned"
            | "cancelled",
        },
      });
      if (!result.success) throw new Error(result.error);
      return result;
    },
    onSuccess: (result, { newStatus }) => {
      const successCount = result.succeeded.length;
      const failCount = result.failed.length;
      const failedIds = result.failed.map((failure) => failure.id);

      if (successCount > 0 && failCount > 0) {
        toast.error(`Bulk update: ${successCount} updated successfully, ${failCount} failed.`);
      } else if (successCount > 0) {
        toast.success(`Successfully updated ${successCount} orders to ${newStatus}.`);
      } else if (failCount > 0) {
        toast.error(`Failed to update ${failCount} orders.`);
      }

      setSelectedOrderIds(failedIds);
      queryClient.invalidateQueries({ queryKey: queryKeys.admin.all });
    },
    onError: (err: unknown) => {
      clientLogger.error("admin.bulk_order_failed");
      toast.error(getErrorText(err, "Failed to update bulk status. Please try again."));
    },
  });

  // Thin wrappers for JSX onClick calls
  function updateStatus(id: string, newStatus: string) {
    statusMutation.mutate({ id, newStatus });
  }
  function retryCourier(id: string) {
    toast.info("Retrying courier consignment...");
    retryMutation.mutate(id);
  }
  function reconcileCourier(id: string) {
    toast.info("Checking the courier using this order's stable invoice reference...");
    reconcileMutation.mutate(id);
  }
  function updateBulkStatus(newStatus: string) {
    if (selectedOrderIds.length === 0) return;
    bulkMutation.mutate({ newStatus });
  }

  const getCustomerInfo = (address: string | null | undefined) => {
    if (!address)
      return { name: "Guest Customer", phone: "—", fullAddress: "No address provided", note: "" };
    const parts = address.split("\n");
    let name = parts[0] ? parts[0].trim() : "Guest Customer";

    // Check if name is actually an address line (starts with number)
    if (/^\d+/.test(name)) {
      name = "Guest Customer";
    }

    const phoneLine = parts.find((p) => p.startsWith("Phone:"));
    const phone = phoneLine ? phoneLine.replace("Phone: ", "").trim() : "—";

    const noteLine = parts.find((p) => p.startsWith("Note:"));
    const note = noteLine ? noteLine.replace("Note: ", "").trim() : "";

    const addressLines = parts.filter(
      (p) => !p.startsWith("Phone:") && !p.startsWith("Note:") && p !== name,
    );
    const fullAddress = addressLines.join(", ");

    return { name, phone, fullAddress, note };
  };

  const getRisk = (order: AdminOrder, customer: { name: string; phone: string }) => {
    const isSuspiciousName =
      customer.name.trim().length <= 2 || /test|fake|dummy/i.test(customer.name);
    // Dummy phone matches repeating digits or extremely short numbers
    const isSuspiciousPhone =
      customer.phone.replace(/\D/g, "").length < 8 ||
      /^(\d)\1+$/.test(customer.phone.replace(/\D/g, ""));
    const isHighValueCOD =
      Number(order.total_amount) > 10000 && order.payment_method?.includes("COD");

    if (isSuspiciousName || isSuspiciousPhone) {
      return { label: "High Risk", icon: AlertTriangle, bg: "bg-red-100", text: "text-red-700" };
    }
    if (isHighValueCOD) {
      return {
        label: "Medium Risk",
        icon: ShieldAlert,
        bg: "bg-amber-100",
        text: "text-amber-700",
      };
    }
    return {
      label: "Low Risk",
      icon: CheckCircle2,
      bg: "bg-emerald-100",
      text: "text-emerald-700",
    };
  };

  // Derive metrics for the dynamic action bar
  const flaggedCount = facets.flaggedCount;
  const trashedCount = facets.cancelledCount;
  const filteredOrders = orders;
  const paginatedOrders = orders;

  const activeRevenue = facets.activeRevenue;

  const stats = {
    all: orders.filter((o) => o.status !== "cancelled").length,
    pending: orders.filter((o) => o.status === "pending").length,
    processing: orders.filter((o) => o.status === "processing").length,
    shipped: orders.filter((o) => o.status === "shipped").length,
    delivered: orders.filter((o) => o.status === "delivered").length,
    cancelled: orders.filter((o) => o.status === "cancelled").length,
  };

  const toggleSelectAll = () => {
    if (selectedOrderIds.length === paginatedOrders.length && paginatedOrders.length > 0) {
      // Deselect all
      setSelectedOrderIds([]);
    } else {
      // Select all on current page
      setSelectedOrderIds(paginatedOrders.map((o) => o.id));
    }
  };

  const toggleSelectRow = (id: string) => {
    setSelectedOrderIds((prev) =>
      prev.includes(id) ? prev.filter((rowId) => rowId !== id) : [...prev, id],
    );
  };

  if (isLoading) {
    return (
      <div className="max-w-[1400px] mx-auto p-4 sm:p-6 pb-20">
        {/* Skeleton: Date filters */}
        <div className="flex items-center gap-3 mb-6 sm:mb-8 pb-2">
          <div className="w-11 h-11 rounded bg-slate-100 animate-pulse" />
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className="h-11 w-24 rounded-full bg-slate-100 animate-pulse" />
          ))}
        </div>
        {/* Skeleton: Stat cards */}
        <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3 sm:gap-4 mb-8">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="rounded-[24px] h-[120px] bg-slate-100 animate-pulse" />
          ))}
        </div>
        {/* Skeleton: Action row */}
        <div className="flex items-center gap-3 mb-6">
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="h-10 w-28 rounded-full bg-slate-100 animate-pulse" />
          ))}
        </div>
        {/* Skeleton: Table */}
        <div className="bg-white rounded-[24px] shadow-sm border border-border/50 overflow-hidden">
          <div className="p-5 border-b border-border/50">
            <div className="h-12 w-full max-w-xl rounded-full bg-slate-100 animate-pulse" />
          </div>
          <div className="divide-y divide-border/50">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="h-20 bg-slate-50/50 animate-pulse" />
            ))}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-[1400px] mx-auto p-4 sm:p-6 pb-20 relative">
      {/* Date Filters Row */}
      <div
        className="no-scrollbar flex items-center overflow-x-auto whitespace-nowrap flex-nowrap gap-3 mb-6 sm:mb-8 pb-2"
        style={{ scrollbarWidth: "none", msOverflowStyle: "none" }}
      >
        <div className="grid h-11 w-11 place-items-center text-mute shrink-0">
          <Calendar className="w-5 h-5" />
        </div>
        {["Today", "This Week", "This Month", "This Year", "All Time"].map((filter) => (
          <button
            key={filter}
            onClick={() => setDateFilter(filter)}
            className={`min-h-11 px-5 rounded-full text-sm font-semibold transition-colors shrink-0 ${
              dateFilter === filter
                ? "bg-cocoa-deep text-cream shadow-md shadow-cocoa/20"
                : "bg-white text-slate-500 hover:bg-slate-50 border border-border/50"
            }`}
          >
            {filter}
          </button>
        ))}
      </div>

      {/* Stat Cards Row */}
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3 sm:gap-4 mb-8">
        <div
          onClick={() => setFilterType("all")}
          className={`cursor-pointer transition-all bg-white rounded-[24px] p-4 sm:p-5 shadow-sm border-[2.5px] relative overflow-hidden flex flex-col justify-between h-[120px] ${
            filterType === "all" ? "border-gold" : "border-gold/20"
          }`}
        >
          <div className="absolute top-0 right-0 w-32 h-32 bg-orange-50 rounded-full blur-3xl -mr-10 -mt-10 pointer-events-none"></div>
          <div className="flex justify-between items-start relative z-10">
            <span className="text-[10px] sm:text-xs font-bold text-slate-500 tracking-wider">
              ALL
              <br />
              ORDERS
            </span>
            <div className="w-10 h-10 rounded-full bg-gold/10 text-cocoa-deep flex items-center justify-center">
              <ShoppingCart className="w-5 h-5" />
            </div>
          </div>
          <div className="text-3xl font-sans font-bold text-slate-800 relative z-10">
            {stats.all}
          </div>
        </div>

        <div
          onClick={() => setFilterType("pending")}
          className={`cursor-pointer transition-all bg-[#fffdf5] rounded-[24px] p-4 sm:p-5 shadow-sm border relative overflow-hidden flex flex-col justify-between h-[120px] ${
            filterType === "pending" ? "border-2 border-[#d97706]" : "border-[#fef0c7]"
          }`}
        >
          <div className="flex justify-between items-start relative z-10">
            <span className="text-[10px] sm:text-xs font-bold text-slate-500 tracking-wider">
              PENDING
            </span>
            <div className="w-10 h-10 rounded-full bg-[#fef3c7] text-[#d97706] flex items-center justify-center">
              <Clock className="w-5 h-5" />
            </div>
          </div>
          <div className="text-3xl font-sans font-bold text-slate-800 relative z-10">
            {stats.pending}
          </div>
        </div>

        <div
          onClick={() => setFilterType("processing")}
          className={`cursor-pointer transition-all bg-[#f8fcff] rounded-[24px] p-4 sm:p-5 shadow-sm border relative overflow-hidden flex flex-col justify-between h-[120px] ${
            filterType === "processing" ? "border-2 border-[#0284c7]" : "border-[#e0f2fe]"
          }`}
        >
          <div className="flex justify-between items-start relative z-10">
            <span className="text-[10px] sm:text-xs font-bold text-slate-500 tracking-wider">
              PROCESSING
            </span>
            <div className="w-10 h-10 rounded-full bg-[#e0f2fe] text-[#0284c7] flex items-center justify-center">
              <RotateCw className="w-5 h-5" />
            </div>
          </div>
          <div className="text-3xl font-sans font-bold text-slate-800 relative z-10">
            {stats.processing}
          </div>
        </div>

        <div
          onClick={() => setFilterType("shipped")}
          className={`cursor-pointer transition-all bg-[#faf5ff] rounded-[24px] p-4 sm:p-5 shadow-sm border relative overflow-hidden flex flex-col justify-between h-[120px] ${
            filterType === "shipped" ? "border-2 border-[#7c3aed]" : "border-[#f3e8ff]"
          }`}
        >
          <div className="flex justify-between items-start relative z-10">
            <span className="text-[10px] sm:text-xs font-bold text-slate-500 tracking-wider">
              SHIPPED
            </span>
            <div className="w-10 h-10 rounded-full bg-[#f3e8ff] text-[#7c3aed] flex items-center justify-center">
              <Truck className="w-5 h-5" />
            </div>
          </div>
          <div className="text-3xl font-sans font-bold text-slate-800 relative z-10">
            {stats.shipped}
          </div>
        </div>

        <div
          onClick={() => setFilterType("delivered")}
          className={`cursor-pointer transition-all bg-[#f0fdf4] rounded-[24px] p-4 sm:p-5 shadow-sm border relative overflow-hidden flex flex-col justify-between h-[120px] ${
            filterType === "delivered" ? "border-2 border-[#059669]" : "border-[#dcfce7]"
          }`}
        >
          <div className="flex justify-between items-start relative z-10">
            <span className="text-[10px] sm:text-xs font-bold text-slate-500 tracking-wider">
              DELIVERED
            </span>
            <div className="w-10 h-10 rounded-full bg-[#dcfce7] text-[#059669] flex items-center justify-center">
              <CheckCircle2 className="w-5 h-5" />
            </div>
          </div>
          <div className="text-3xl font-sans font-bold text-slate-800 relative z-10">
            {stats.delivered}
          </div>
        </div>

        <div
          onClick={() => setFilterType("cancelled")}
          className={`cursor-pointer transition-all bg-[#fff1f2] rounded-[24px] p-4 sm:p-5 shadow-sm border relative overflow-hidden flex flex-col justify-between h-[120px] ${
            filterType === "cancelled" ? "border-2 border-[#e11d48]" : "border-[#ffe4e6]"
          }`}
        >
          <div className="flex justify-between items-start relative z-10">
            <span className="text-[10px] sm:text-xs font-bold text-slate-500 tracking-wider">
              CANCELLED
            </span>
            <div className="w-10 h-10 rounded-full bg-[#ffe4e6] text-[#e11d48] flex items-center justify-center">
              <XCircle className="w-5 h-5" />
            </div>
          </div>
          <div className="text-3xl font-sans font-bold text-slate-800 relative z-10">
            {stats.cancelled}
          </div>
        </div>
      </div>

      {/* Action Row */}
      <div className="flex flex-col lg:flex-row items-start lg:items-center justify-between mb-6 gap-4">
        <div className="flex items-center flex-wrap gap-3 w-full lg:w-auto">
          <button
            onClick={() => setFilterType("all")}
            className={`flex items-center justify-center flex-1 lg:flex-none gap-2 px-4 py-2 rounded-full text-sm font-semibold transition-colors ${filterType === "all" ? "bg-slate-800 text-white" : "bg-white text-slate-600 border border-border/50 hover:bg-slate-50"}`}
          >
            All Active
          </button>
          <button
            onClick={() => setFilterType("flagged")}
            className={`flex items-center justify-center flex-1 lg:flex-none gap-2 px-4 py-2 rounded-full text-sm font-semibold transition-colors ${filterType === "flagged" ? "bg-[#e11d48] text-white shadow-md shadow-red-500/20" : "bg-[#fff1f2] text-[#e11d48] border border-[#ffe4e6] hover:bg-red-100"}`}
          >
            <ShieldAlert className="w-4 h-4 shrink-0" />{" "}
            <span className="whitespace-nowrap">{flaggedCount} Flagged</span>
          </button>
          <button
            onClick={() => setFilterType("trashed")}
            className={`flex items-center justify-center flex-1 lg:flex-none gap-2 px-4 py-2 rounded-full text-sm font-semibold transition-colors ${filterType === "trashed" ? "bg-slate-700 text-white shadow-md" : "bg-slate-100 text-slate-600 border border-slate-200 hover:bg-slate-200"}`}
          >
            <Trash2 className="w-4 h-4 shrink-0" />{" "}
            <span className="whitespace-nowrap">{trashedCount} Trashed</span>
          </button>
        </div>
        <div className="flex items-center justify-center lg:justify-end shrink-0 w-full lg:w-max text-sm font-semibold text-slate-500 bg-white px-5 py-2.5 rounded-full border border-border/50 shadow-sm transition-all hover:shadow-md">
          Healthy Revenue:{" "}
          <span className="text-cocoa-deep ml-1 text-base font-sans font-bold">
            ৳{activeRevenue.toLocaleString()}
          </span>
        </div>
      </div>

      {/* Table Section */}
      <div className="bg-white rounded-[24px] shadow-sm border border-border/50 overflow-hidden relative">
        {/* Background refresh indicator */}
        {isPlaceholderData && (
          <div className="absolute top-0 left-0 right-0 h-0.5 bg-gold/30 overflow-hidden z-10">
            <div className="h-full w-1/3 bg-gold animate-pulse rounded-full" />
          </div>
        )}
        {/* Search Bar */}
        <div className="p-4 sm:p-5 border-b border-border/50">
          <div className="relative max-w-xl">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-5 w-5 text-slate-400" />
            <input
              type="text"
              placeholder="Search by ID, name, or phone number..."
              value={searchDraft}
              onChange={(e) => setSearchDraft(e.target.value)}
              className="min-h-12 w-full pl-11 pr-4 bg-slate-50/50 border border-slate-200 rounded-full text-sm font-medium focus:outline-none focus:border-gold focus:bg-white focus:ring-4 focus:ring-gold/10 transition-all"
            />
          </div>
        </div>

        {/* Mobile View: Cards */}
        <div className="block lg:hidden divide-y divide-border/50">
          {paginatedOrders.map((o) => {
            const customer = getCustomerInfo(o.shipping_address);
            const risk = getRisk(o, customer);
            const isSelected = selectedOrderIds.includes(o.id);

            return (
              <div
                key={o.id}
                className={`p-4 transition-colors bg-white ${isSelected ? "bg-orange-50/50" : "hover:bg-slate-50/50"}`}
              >
                <div className="flex items-start justify-between mb-3">
                  <div className="flex items-center gap-3">
                    <input
                      type="checkbox"
                      className="h-5 w-5 rounded border-slate-300 text-gold focus:ring-gold"
                      checked={isSelected}
                      onChange={() => toggleSelectRow(o.id)}
                    />
                    <div>
                      <div className="font-mono text-sm font-semibold text-slate-800 mb-0.5">
                        #{o.id.split("-")[0]}
                      </div>
                      <div className="text-xs text-slate-500 font-medium">
                        {new Date(o.created_at).toLocaleDateString("en-US", {
                          month: "short",
                          day: "numeric",
                          year: "numeric",
                        })}
                      </div>
                    </div>
                  </div>

                  {/* Dropdown Menu for Mobile */}
                  <DropdownMenu.Root>
                    <DropdownMenu.Trigger asChild>
                      <button
                        className="grid h-11 w-11 place-items-center text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg transition-colors outline-none shrink-0"
                        aria-label="Open order actions"
                      >
                        <MoreHorizontal className="w-5 h-5" />
                      </button>
                    </DropdownMenu.Trigger>
                    <DropdownMenu.Portal>
                      <DropdownMenu.Content
                        align="end"
                        className="min-w-[180px] bg-white rounded-xl shadow-xl border border-slate-100 p-1.5 z-[100] animate-in fade-in zoom-in-95 duration-100"
                      >
                        <DropdownMenu.Item
                          onClick={() => setViewingOrder(o)}
                          className="flex items-center gap-2.5 px-3 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50 hover:text-slate-900 rounded-lg outline-none cursor-pointer"
                        >
                          <Eye className="w-4 h-4 text-slate-400" />
                          View Details
                        </DropdownMenu.Item>

                        <DropdownMenu.Item
                          onClick={() => updateStatus(o.id, "shipped")}
                          className="flex items-center gap-2.5 px-3 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50 hover:text-slate-900 rounded-lg outline-none cursor-pointer"
                        >
                          <Check className="w-4 h-4 text-slate-400" />
                          Accept & Ship
                        </DropdownMenu.Item>

                        {o.courier_status === "reconcile_required" ? (
                          <DropdownMenu.Item
                            onClick={() => reconcileCourier(o.id)}
                            className="flex items-center gap-2.5 rounded-lg px-3 py-2.5 text-sm font-medium text-amber-700 outline-none hover:bg-amber-50 hover:text-amber-900"
                          >
                            <RotateCw className="h-4 w-4 text-amber-500" />
                            Reconcile Courier
                          </DropdownMenu.Item>
                        ) : o.status === "shipped" &&
                          !o.tracking_id &&
                          o.courier_status === "failed" ? (
                          <DropdownMenu.Item
                            onClick={() => retryCourier(o.id)}
                            className="flex items-center gap-2.5 px-3 py-2.5 text-sm font-medium text-amber-700 hover:bg-amber-50 hover:text-amber-900 rounded-lg outline-none cursor-pointer"
                          >
                            <RotateCw className="w-4 h-4 text-amber-500" />
                            Retry Courier
                          </DropdownMenu.Item>
                        ) : null}

                        <DropdownMenu.Separator className="h-px bg-slate-100 my-1" />

                        <DropdownMenu.Item
                          onClick={() => updateStatus(o.id, "cancelled")}
                          className="flex items-center gap-2.5 px-3 py-2.5 text-sm font-medium text-red-600 hover:bg-red-50 hover:text-red-700 rounded-lg outline-none cursor-pointer"
                        >
                          <XSquare className="w-4 h-4 text-red-400" />
                          Reject Order
                        </DropdownMenu.Item>
                      </DropdownMenu.Content>
                    </DropdownMenu.Portal>
                  </DropdownMenu.Root>
                </div>

                <div className="bg-slate-50 rounded-xl p-3 mb-3 border border-slate-100">
                  <div
                    className="font-semibold text-slate-800 text-sm truncate"
                    title={customer.name}
                  >
                    {customer.name}
                  </div>
                  <div className="text-xs text-slate-500 mt-1 flex items-center gap-1.5">
                    <Phone className="w-3.5 h-3.5" />
                    {customer.phone}
                  </div>
                </div>

                <div className="flex items-center justify-between mb-3 gap-2">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span
                      className={`text-[10px] font-bold uppercase tracking-wider px-2.5 py-1 rounded-full ${STATUS_STYLES[o.status || "pending"]}`}
                    >
                      {o.status || "pending"}
                    </span>
                    <div className="flex items-center gap-1 border border-slate-200 rounded px-2 py-0.5 text-xs font-semibold text-slate-600 bg-white">
                      <CreditCard className="w-3 h-3" />{" "}
                      {o.payment_method?.includes("COD") ? "COD" : "Card"}
                    </div>
                  </div>
                  <div className="text-xs font-medium text-slate-500">
                    {o.items?.length || 0} items
                  </div>
                </div>

                <div className="flex items-center justify-between border-t border-border/50 pt-3">
                  <div
                    className={`flex items-center gap-1 text-[11px] font-bold px-2.5 py-1 rounded-full ${risk.bg} ${risk.text}`}
                  >
                    <risk.icon className="w-3.5 h-3.5" />
                    {risk.label}
                  </div>
                  <div className="text-lg font-bold text-cocoa-deep font-sans">
                    ৳{Number(o.total_amount).toFixed(0)}
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* Desktop View: Table */}
        <div className="hidden lg:block overflow-x-auto min-h-[400px]">
          <table className="w-full text-sm text-left whitespace-nowrap">
            <thead className="text-[13px] font-semibold text-slate-500 bg-slate-50/50 border-b border-border/50">
              <tr>
                <th className="pl-6 pr-3 py-5 w-10">
                  <input
                    type="checkbox"
                    className="h-5 w-5 rounded border-slate-300 text-gold focus:ring-gold"
                    checked={
                      selectedOrderIds.length > 0 &&
                      selectedOrderIds.length === paginatedOrders.length
                    }
                    onChange={toggleSelectAll}
                  />
                </th>
                <th className="px-4 py-5 font-semibold">Order</th>
                <th className="px-4 py-5 font-semibold">Date</th>
                <th className="px-4 py-5 font-semibold w-1/4">Customer</th>
                <th className="px-4 py-5 font-semibold">Items</th>
                <th className="px-4 py-5 font-semibold">Payment</th>
                <th className="px-4 py-5 font-semibold">Total</th>
                <th className="px-4 py-5 font-semibold">Status</th>
                <th className="px-4 py-5 w-10"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/50">
              {paginatedOrders.map((o) => {
                const customer = getCustomerInfo(o.shipping_address);
                const risk = getRisk(o, customer);
                const isSelected = selectedOrderIds.includes(o.id);

                return (
                  <tr
                    key={o.id}
                    className={`transition-colors group ${isSelected ? "bg-orange-50/50" : "hover:bg-slate-50/50"}`}
                  >
                    <td className="pl-6 pr-3 py-4">
                      <input
                        type="checkbox"
                        className="h-5 w-5 rounded border-slate-300 text-gold focus:ring-gold"
                        checked={isSelected}
                        onChange={() => toggleSelectRow(o.id)}
                      />
                    </td>
                    <td className="px-4 py-4 font-mono text-sm font-semibold text-slate-700">
                      #{o.id.split("-")[0]}
                    </td>
                    <td className="px-4 py-4 text-slate-500 font-medium">
                      {new Date(o.created_at).toLocaleDateString("en-US", {
                        month: "short",
                        day: "numeric",
                        year: "numeric",
                      })}
                    </td>
                    <td className="px-4 py-4">
                      <div
                        className="font-semibold text-slate-800 truncate max-w-[150px] xl:max-w-[200px]"
                        title={customer.name}
                      >
                        {customer.name}
                      </div>
                      <div className="text-xs text-slate-500 mt-1 flex items-center gap-1">
                        <Phone className="w-3.5 h-3.5" />
                        {customer.phone}
                      </div>
                    </td>
                    <td className="px-4 py-4 text-slate-600 font-medium">{o.items?.length || 0}</td>
                    <td className="px-4 py-4">
                      <div className="flex items-center gap-2">
                        <div className="flex items-center gap-1 border border-slate-200 rounded px-2 py-0.5 text-xs font-semibold text-slate-600 bg-white shadow-sm">
                          <CreditCard className="w-3 h-3" />{" "}
                          {o.payment_method?.includes("COD") ? "COD" : "Card"}
                        </div>
                        <span
                          className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${o.payment_status === "paid" ? "bg-emerald-100 text-emerald-700" : "bg-blue-50 text-blue-600"}`}
                        >
                          {o.payment_status === "paid" ? "Paid" : "Unpaid"}
                        </span>
                      </div>
                    </td>
                    <td className="px-4 py-4">
                      <span className="font-bold text-cocoa-deep font-sans text-base">
                        ৳{Number(o.total_amount).toFixed(0)}
                      </span>
                    </td>
                    <td className="px-4 py-4">
                      <div className="flex flex-col gap-1.5 items-start">
                        <span
                          className={`text-[11px] font-bold uppercase tracking-wider px-3 py-1 rounded-full ${STATUS_STYLES[o.status || "pending"]}`}
                        >
                          {o.status || "pending"}
                        </span>
                        {risk.label !== "Low Risk" && (
                          <div
                            className={`flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full ${risk.bg} ${risk.text} whitespace-nowrap`}
                          >
                            <risk.icon className="w-3 h-3" />
                            {risk.label}
                          </div>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-4 text-right">
                      <DropdownMenu.Root>
                        <DropdownMenu.Trigger asChild>
                          <button
                            className="grid h-11 w-11 place-items-center text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg transition-colors outline-none"
                            aria-label="Open order actions"
                          >
                            <MoreHorizontal className="w-5 h-5" />
                          </button>
                        </DropdownMenu.Trigger>

                        <DropdownMenu.Portal>
                          <DropdownMenu.Content
                            align="end"
                            className="min-w-[180px] bg-white rounded-xl shadow-xl border border-slate-100 p-1.5 z-50 animate-in fade-in zoom-in-95 duration-100"
                          >
                            <DropdownMenu.Item
                              onClick={() => setViewingOrder(o)}
                              className="flex items-center gap-2.5 px-3 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50 hover:text-slate-900 rounded-lg outline-none cursor-pointer"
                            >
                              <Eye className="w-4 h-4 text-slate-400" />
                              View Details
                            </DropdownMenu.Item>

                            <DropdownMenu.Item
                              onClick={() => updateStatus(o.id, "shipped")}
                              className="flex items-center gap-2.5 px-3 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50 hover:text-slate-900 rounded-lg outline-none cursor-pointer"
                            >
                              <Check className="w-4 h-4 text-slate-400" />
                              Accept & Ship
                            </DropdownMenu.Item>

                            {o.courier_status === "reconcile_required" ? (
                              <DropdownMenu.Item
                                onClick={() => reconcileCourier(o.id)}
                                className="flex items-center gap-2.5 rounded-lg px-3 py-2.5 text-sm font-medium text-amber-700 outline-none hover:bg-amber-50 hover:text-amber-900"
                              >
                                <RotateCw className="h-4 w-4 text-amber-500" />
                                Reconcile Courier
                              </DropdownMenu.Item>
                            ) : o.status === "shipped" &&
                              !o.tracking_id &&
                              o.courier_status === "failed" ? (
                              <DropdownMenu.Item
                                onClick={() => retryCourier(o.id)}
                                className="flex items-center gap-2.5 px-3 py-2.5 text-sm font-medium text-amber-700 hover:bg-amber-50 hover:text-amber-900 rounded-lg outline-none cursor-pointer"
                              >
                                <RotateCw className="w-4 h-4 text-amber-500" />
                                Retry Courier
                              </DropdownMenu.Item>
                            ) : null}

                            <DropdownMenu.Separator className="h-px bg-slate-100 my-1" />

                            <DropdownMenu.Item
                              onClick={() => updateStatus(o.id, "cancelled")}
                              className="flex items-center gap-2.5 px-3 py-2.5 text-sm font-medium text-red-600 hover:bg-red-50 hover:text-red-700 rounded-lg outline-none cursor-pointer"
                            >
                              <XSquare className="w-4 h-4 text-red-400" />
                              Reject Order
                            </DropdownMenu.Item>
                          </DropdownMenu.Content>
                        </DropdownMenu.Portal>
                      </DropdownMenu.Root>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>

          {loadError ? (
            <EmptyState
              icon={Package}
              title="Orders could not be loaded"
              description={loadError}
              action={
                <button
                  onClick={() => queryClient.invalidateQueries({ queryKey: queryKeys.admin.all })}
                  className="inline-flex min-h-11 items-center font-medium text-gold hover:text-cocoa"
                >
                  Try again
                </button>
              }
            />
          ) : filteredOrders.length === 0 ? (
            <EmptyState
              icon={Package}
              title="No orders found"
              description="We couldn't find any orders matching your current filters."
            />
          ) : null}
        </div>

        {filteredOrders.length > 0 && (
          <div className="border-t border-border/50 bg-white p-2">
            <Pagination
              currentPage={currentPage}
              totalPages={totalPages}
              totalItems={totalItems}
              itemsPerPage={itemsPerPage}
              onPageChange={setCurrentPage}
            />
          </div>
        )}
      </div>

      {/* Floating Bulk Action Bar */}
      {selectedOrderIds.length > 0 && (
        <div className="no-scrollbar fixed bottom-4 sm:bottom-6 left-1/2 -translate-x-1/2 z-[40] bg-white shadow-[0_8px_30px_rgb(0,0,0,0.12)] rounded-2xl border border-slate-200 p-2.5 flex items-center gap-2 sm:gap-4 animate-in slide-in-from-bottom-10 fade-in duration-300 w-[calc(100vw-1.5rem)] sm:w-auto max-w-2xl overflow-x-auto">
          <div className="bg-cocoa-deep text-cream px-3 sm:px-4 py-2 rounded-xl font-bold text-sm shrink-0 shadow-sm shadow-cocoa/20">
            {selectedOrderIds.length} Selected
          </div>
          <div className="w-px h-8 bg-slate-200 hidden sm:block"></div>
          <div className="flex items-center gap-1 sm:gap-2 pr-2">
            <button
              onClick={() => updateBulkStatus("processing")}
              className="min-h-11 text-sm font-semibold text-slate-600 hover:text-slate-900 bg-slate-50 hover:bg-slate-100 px-3 rounded-lg transition-colors shrink-0"
            >
              Mark Processing
            </button>
            <button
              onClick={() => updateBulkStatus("shipped")}
              className="min-h-11 text-sm font-semibold text-slate-600 hover:text-slate-900 bg-slate-50 hover:bg-slate-100 px-3 rounded-lg transition-colors shrink-0"
            >
              Mark Shipped
            </button>
            <button
              onClick={() => updateBulkStatus("cancelled")}
              className="min-h-11 text-sm font-semibold text-red-600 hover:text-red-700 bg-red-50 hover:bg-red-100 px-3 rounded-lg transition-colors shrink-0 ml-1"
            >
              Reject Orders
            </button>
          </div>
        </div>
      )}

      {/* Order Details Modal */}
      {viewingOrder && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-0 sm:p-4 bg-slate-900/40 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="absolute inset-0" onClick={() => setViewingOrder(null)}></div>
          <div className="relative w-full h-full sm:h-auto sm:max-w-3xl bg-white rounded-none sm:rounded-3xl shadow-2xl flex flex-col max-h-full sm:max-h-[90vh] overflow-hidden animate-in slide-in-from-bottom-8 duration-300">
            {/* Modal Header */}
            <div className="flex items-center justify-between p-5 sm:p-6 border-b border-slate-100 bg-slate-50/50">
              <div>
                <h2 className="text-xl font-bold text-slate-800 font-sans flex items-center gap-3">
                  Order #{viewingOrder.id.split("-")[0]}
                  <span
                    className={`text-[11px] font-bold uppercase tracking-wider px-2.5 py-1 rounded-full ${STATUS_STYLES[viewingOrder.status || "pending"]}`}
                  >
                    {viewingOrder.status || "pending"}
                  </span>
                </h2>
                <p className="text-xs sm:text-sm text-slate-500 mt-1 font-medium">
                  Placed on {new Date(viewingOrder.created_at).toLocaleString()}
                </p>
              </div>
              <button
                onClick={() => setViewingOrder(null)}
                className="grid h-11 w-11 place-items-center bg-white text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-full border border-slate-200 transition-colors"
                aria-label="Close order details"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="overflow-y-auto flex-1 p-5 sm:p-6 custom-scrollbar">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-8">
                {/* Customer Details */}
                <div className="bg-slate-50 rounded-2xl p-5 border border-slate-100">
                  <h3 className="text-sm font-bold text-slate-800 uppercase tracking-wider mb-4 flex items-center gap-2">
                    <User className="w-4 h-4 text-gold" /> Customer Info
                  </h3>

                  {(() => {
                    const cust = getCustomerInfo(viewingOrder.shipping_address);
                    return (
                      <div className="space-y-4 text-sm">
                        <div>
                          <p className="text-slate-500 font-medium text-xs mb-0.5">Full Name</p>
                          <p className="font-semibold text-slate-800">{cust.name}</p>
                        </div>
                        <div>
                          <p className="text-slate-500 font-medium text-xs mb-0.5 flex items-center gap-1">
                            <Phone className="w-3 h-3" /> Phone Number
                          </p>
                          <p className="font-semibold text-slate-800">{cust.phone}</p>
                        </div>
                        <div>
                          <p className="text-slate-500 font-medium text-xs mb-0.5 flex items-center gap-1">
                            <MapPin className="w-3 h-3" /> Shipping Address
                          </p>
                          <p className="font-semibold text-slate-800 leading-relaxed">
                            {cust.fullAddress}
                          </p>
                        </div>
                        {cust.note && (
                          <div className="bg-orange-50/50 border border-orange-100 p-3 rounded-xl">
                            <p className="text-orange-800 font-medium text-xs mb-0.5">Order Note</p>
                            <p className="font-semibold text-orange-900 leading-relaxed">
                              {cust.note}
                            </p>
                          </div>
                        )}
                      </div>
                    );
                  })()}
                </div>

                {/* Payment Summary */}
                <div className="bg-slate-50 rounded-2xl p-5 border border-slate-100 flex flex-col">
                  <h3 className="text-sm font-bold text-slate-800 uppercase tracking-wider mb-4 flex items-center gap-2">
                    <CreditCard className="w-4 h-4 text-gold" /> Payment Info
                  </h3>
                  <div className="space-y-4 text-sm flex-1">
                    <div className="flex justify-between items-center pb-3 border-b border-slate-200 border-dashed">
                      <span className="text-slate-500 font-medium">Method</span>
                      <span className="font-semibold text-slate-800 bg-white px-2 py-1 border border-slate-200 rounded text-xs">
                        {viewingOrder.payment_method?.includes("COD")
                          ? "Cash on Delivery"
                          : viewingOrder.payment_method || "Unknown"}
                      </span>
                    </div>
                    <div className="flex justify-between items-center pb-3 border-b border-slate-200 border-dashed">
                      <span className="text-slate-500 font-medium">Status</span>
                      <span
                        className={`text-[10px] font-bold px-2 py-1 rounded-full ${viewingOrder.payment_status === "paid" ? "bg-emerald-100 text-emerald-700" : "bg-amber-100 text-amber-700"}`}
                      >
                        {viewingOrder.payment_status === "paid" ? "Paid" : "Unpaid"}
                      </span>
                    </div>
                    {viewingOrder.tracking_id && (
                      <div className="flex justify-between items-center pb-3 border-b border-slate-200 border-dashed">
                        <span className="text-slate-500 font-medium flex items-center gap-1">
                          <Truck className="w-3 h-3" /> Tracking Code
                        </span>
                        <span className="font-semibold text-slate-800 bg-white px-2 py-1 border border-slate-200 rounded text-xs select-all">
                          {viewingOrder.tracking_id}
                        </span>
                      </div>
                    )}
                  </div>

                  <div className="bg-white border border-slate-200 rounded-xl p-4 mt-auto">
                    <div className="flex justify-between items-center mb-1">
                      <span className="text-slate-500 font-medium text-sm">Grand Total</span>
                    </div>
                    <div className="text-2xl font-bold text-cocoa-deep">
                      ৳{Number(viewingOrder.total_amount).toFixed(2)}
                    </div>
                  </div>
                </div>
              </div>

              {/* Order Items */}
              <div>
                <h3 className="text-sm font-bold text-slate-800 uppercase tracking-wider mb-4 flex items-center gap-2">
                  <ShoppingBag className="w-4 h-4 text-gold" /> Order Items
                </h3>
                <div className="border border-slate-200 rounded-2xl overflow-hidden bg-white">
                  {viewingOrder.items && viewingOrder.items.length > 0 ? (
                    <div className="divide-y divide-slate-100">
                      {viewingOrder.items.map((item, idx) => (
                        <div key={idx} className="p-4 flex gap-4 items-center">
                          <div className="w-16 h-16 bg-slate-50 rounded-xl border border-slate-200 shrink-0 overflow-hidden">
                            {getPrimaryImage(item.product) ? (
                              <img
                                src={getPrimaryImage(item.product)}
                                alt={item.product?.name || "Product"}
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              <div className="w-full h-full flex items-center justify-center text-slate-300">
                                <Package className="w-6 h-6" />
                              </div>
                            )}
                          </div>
                          <div className="flex-1 min-w-0">
                            <h4 className="font-semibold text-slate-800 text-sm truncate">
                              {item.product?.name || "Unknown Product"}
                            </h4>
                            <div className="text-slate-500 text-xs font-medium mt-1">
                              Qty: {item.quantity} × ৳{item.product?.price || 0}
                            </div>
                          </div>
                          <div className="font-bold text-slate-800">
                            ৳{((item.product?.price || 0) * item.quantity).toFixed(0)}
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="p-8 text-center text-slate-500">
                      No items found for this order.
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Modal Footer (Actions) */}
            <div className="p-4 sm:p-5 border-t border-slate-100 bg-slate-50/50 flex flex-wrap gap-3 items-center justify-between">
              <div className="flex flex-col sm:flex-row sm:items-center gap-2 w-full sm:w-auto">
                <span className="text-xs font-bold text-slate-500 tracking-wider shrink-0">
                  QUICK UPDATE:
                </span>
                <select
                  className="min-h-11 bg-white border border-slate-200 text-slate-700 text-sm rounded-lg focus:ring-gold focus:border-gold block w-full px-3 outline-none font-semibold shadow-sm"
                  value={viewingOrder.status || "pending"}
                  onChange={(e) => updateStatus(viewingOrder.id, e.target.value)}
                >
                  <option value="pending">Pending</option>
                  <option value="processing">Processing</option>
                  <option value="shipped">Shipped</option>
                  <option value="delivered">Delivered</option>
                  <option value="cancelled">Cancelled</option>
                </select>
              </div>

              <button
                onClick={() => setViewingOrder(null)}
                className="min-h-11 w-full sm:w-auto px-6 bg-slate-800 hover:bg-slate-900 text-white rounded-xl font-bold shadow-md transition-colors"
              >
                Close Details
              </button>
            </div>
          </div>
        </div>
      )}
      <style>{`
        .custom-scrollbar::-webkit-scrollbar {
          width: 6px;
        }
        .custom-scrollbar::-webkit-scrollbar-track {
          background: transparent;
        }
        .custom-scrollbar::-webkit-scrollbar-thumb {
          background-color: #cbd5e1;
          border-radius: 20px;
        }
      `}</style>
    </div>
  );
}
