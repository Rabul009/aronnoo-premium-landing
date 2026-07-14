import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState, useMemo } from "react";
import { createCourierConsignment } from "../../lib/courier.server";
import { insforge } from "../../lib/insforge";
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
import { EmptyState } from "../../components/ui/EmptyState";
import * as DropdownMenu from "@radix-ui/react-dropdown-menu";

export const Route = createFileRoute("/admin/orders")({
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
  product: {
    id: string;
    name: string;
    price: number;
    image_url?: string;
    images?: string[];
  };
  quantity: number;
};

type AdminOrder = {
  id: string;
  created_at: string;
  total_amount: number | string;
  items?: OrderItem[] | null;
  shipping_address?: string | null;
  status?: string | null;
  tracking_id?: string | null;
  payment_method?: string | null;
  payment_status?: string | null;
};

// ── PERFORMANCE: Global cache for admin orders ──
let _cachedAdminOrders: AdminOrder[] | null = null;

function AdminOrders() {
  const [orders, setOrders] = useState<AdminOrder[]>(_cachedAdminOrders || []);
  const [loading, setLoading] = useState(!_cachedAdminOrders);
  const [search, setSearch] = useState("");
  const [dateFilter, setDateFilter] = useState("All Time");

  // Custom Filter State
  const [filterType, setFilterType] = useState<string>("all");

  // Modal State
  const [viewingOrder, setViewingOrder] = useState<AdminOrder | null>(null);

  // Bulk selection state
  const [selectedOrderIds, setSelectedOrderIds] = useState<string[]>([]);

  // Pagination
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 15;

  useEffect(() => {
    fetchOrders();

    const interval = setInterval(() => {
      if (!document.hidden) {
        fetchOrders(true);
      }
    }, 30000);

    return () => clearInterval(interval);
  }, []);

  async function fetchOrders(isBackground = false) {
    if (!isBackground && !_cachedAdminOrders) setLoading(true);
    try {
      const { data, error } = await insforge.database
        .from("orders")
        .select(
          "id,created_at,total_amount,items,shipping_address,status,tracking_id,payment_method,payment_status",
        )
        .order("created_at", { ascending: false });
      if (error) throw error;
      if (data) {
        _cachedAdminOrders = data as unknown as AdminOrder[];
        setOrders(data as unknown as AdminOrder[]);
      }
    } catch (err) {
      console.error("Failed to fetch orders:", err);
    } finally {
      if (!isBackground) setLoading(false);
    }
  }

  async function updateStatus(id: string, newStatus: string) {
    const originalOrders = [...orders];
    const originalViewingOrder = viewingOrder ? { ...viewingOrder } : null;

    // Optimistic UI state update
    setOrders((prev) =>
      prev.map((o) => (o.id === id ? { ...o, status: newStatus } : o))
    );
    if (viewingOrder && viewingOrder.id === id) {
      setViewingOrder((prev) => (prev ? { ...prev, status: newStatus } : null));
    }

    try {
      let courierUpdate: any = {};
      const order = originalOrders.find((o) => o.id === id);

      // If shipping, MUST create courier consignment first
      if (newStatus === "shipped" && order && !order.tracking_id) {
        let res: any;
        try {
          res = await createCourierConsignment({
            data: {
              invoice: order.id,
              shippingAddress: order.shipping_address || "",
              codAmount: order.payment_status === "paid" ? 0 : Number(order.total_amount || 0),
            },
          });
        } catch (courierErr: any) {
          // Server function itself threw — revert and abort
          console.error("Courier server function threw:", courierErr);
          setOrders(originalOrders);
          setViewingOrder(originalViewingOrder);
          toast.error("Courier Error: " + (courierErr?.message || "Failed to call courier API. Status NOT changed."));
          return; // ABORT — do NOT update DB
        }

        if (res && res.success) {
          courierUpdate = { tracking_id: res.tracking_code };
          toast.success("Courier consignment created! Tracking: " + res.tracking_code);
        } else {
          // Courier returned failure — revert and abort
          setOrders(originalOrders);
          setViewingOrder(originalViewingOrder);
          toast.error("Courier Error: " + (res?.error || "Failed to create consignment. Status NOT changed."));
          return; // ABORT — do NOT update DB
        }
      }

      // Only reaches here if courier succeeded or wasn't needed
      const { error } = await insforge.database
        .from("orders")
        .update({ status: newStatus, ...courierUpdate })
        .eq("id", id);
      if (error) throw error;
      fetchOrders(true);

      // Post-DB update modal sync
      if (viewingOrder && viewingOrder.id === id) {
        setViewingOrder((prev) => (prev ? { ...prev, status: newStatus, ...courierUpdate } : null));
      }
      toast.success(`Order status updated to ${newStatus}.`);
    } catch (err: any) {
      console.error("Failed to update status:", err);
      setOrders(originalOrders);
      setViewingOrder(originalViewingOrder);
      toast.error(err?.message || "Failed to update order status. Please try again.");
    }
  }

  // Retry courier for shipped orders that are missing tracking codes
  async function retryCourier(id: string) {
    const order = orders.find((o) => o.id === id);
    if (!order) return;
    
    toast.info("Retrying courier consignment...");
    try {
      const res = await createCourierConsignment({
        data: {
          invoice: order.id,
          shippingAddress: order.shipping_address || "",
          codAmount: order.payment_status === "paid" ? 0 : Number(order.total_amount || 0),
        },
      });

      if (res.success) {
        // Update DB with tracking code
        const { error } = await insforge.database
          .from("orders")
          .update({ tracking_id: res.tracking_code })
          .eq("id", id);
        if (error) throw error;

        toast.success("Courier consignment created! Tracking: " + res.tracking_code);
        fetchOrders(true);
        if (viewingOrder && viewingOrder.id === id) {
          setViewingOrder((prev) => prev ? { ...prev, tracking_id: res.tracking_code } : null);
        }
      } else {
        toast.error("Courier Error: " + (res.error || "Failed to create consignment."));
      }
    } catch (err: any) {
      console.error("Retry courier failed:", err);
      toast.error(err?.message || "Failed to retry courier. Please try again.");
    }
  }


  async function updateBulkStatus(newStatus: string) {
    if (selectedOrderIds.length === 0) return;
    try {
      if (newStatus === "shipped") {
        let successCount = 0;
        let failCount = 0;
        const failedIds: string[] = [];

        for (const id of selectedOrderIds) {
          const order = orders.find((o) => o.id === id);
          if (!order) {
            failCount++;
            failedIds.push(id);
            continue;
          }

          let courierUpdate: any = {};
          let courierSuccess = true;
          let failureReason = "";

          if (!order.tracking_id) {
            try {
              const res = await createCourierConsignment({
                data: {
                  invoice: order.id,
                  shippingAddress: order.shipping_address || "",
                  codAmount: order.payment_status === "paid" ? 0 : Number(order.total_amount || 0),
                },
              });
              if (res.success) {
                courierUpdate = { tracking_id: res.tracking_code };
              } else {
                courierSuccess = false;
                failureReason = res.error || "Failed to create consignment";
              }
            } catch (err: any) {
              courierSuccess = false;
              failureReason = err?.message || "Network error";
            }
          }

          if (courierSuccess) {
            try {
              const { error } = await insforge.database
                .from("orders")
                .update({ status: newStatus, ...courierUpdate })
                .eq("id", id);
              if (error) throw error;
              successCount++;
            } catch (err) {
              console.error(`Database update failed for order ${id}:`, err);
              failCount++;
              failedIds.push(id);
            }
          } else {
            console.error(`Courier error for ${id}:`, failureReason);
            failCount++;
            failedIds.push(id);
          }
        }

        if (successCount > 0 && failCount > 0) {
          toast.error(`Bulk update: ${successCount} updated successfully, ${failCount} failed.`);
        } else if (successCount > 0) {
          toast.success(`Successfully updated ${successCount} orders.`);
        } else if (failCount > 0) {
          toast.error(`Failed to update ${failCount} orders.`);
        }

        setSelectedOrderIds(failedIds);
        fetchOrders(true);
      } else {
        const { error } = await insforge.database
          .from("orders")
          .update({ status: newStatus })
          .in("id", selectedOrderIds);
        if (error) throw error;

        toast.success(`Successfully updated ${selectedOrderIds.length} orders to ${newStatus}.`);
        setSelectedOrderIds([]); // clear selection
        fetchOrders(true);
      }
    } catch (err: any) {
      console.error("Failed to update bulk status:", err);
      toast.error(err?.message || "Failed to update bulk status. Please try again.");
    }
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
  const flaggedCount = useMemo(() => {
    return orders.filter(
      (o) => getRisk(o, getCustomerInfo(o.shipping_address)).label === "High Risk",
    ).length;
  }, [orders]);

  const trashedCount = useMemo(() => {
    return orders.filter((o) => o.status === "cancelled").length;
  }, [orders]);

  const filteredOrders = useMemo(() => {
    return orders.filter((o) => {
      const customer = getCustomerInfo(o.shipping_address);
      const risk = getRisk(o, customer);

      const matchesSearch =
        o.id.toLowerCase().includes(search.toLowerCase()) ||
        customer.name.toLowerCase().includes(search.toLowerCase()) ||
        customer.phone.includes(search);

      let matchesDate = true;
      const orderDate = new Date(o.created_at).getTime();
      const now = Date.now();

      if (dateFilter === "Today") {
        matchesDate = now - orderDate <= 24 * 60 * 60 * 1000;
      } else if (dateFilter === "This Week") {
        matchesDate = now - orderDate <= 7 * 24 * 60 * 60 * 1000;
      } else if (dateFilter === "This Month") {
        matchesDate = now - orderDate <= 30 * 24 * 60 * 60 * 1000;
      } else if (dateFilter === "This Year") {
        matchesDate = now - orderDate <= 365 * 24 * 60 * 60 * 1000;
      }

      let matchesType = true;
      if (filterType === "flagged") {
        matchesType = risk.label === "High Risk";
      } else if (filterType === "trashed") {
        matchesType = o.status === "cancelled";
      } else if (filterType === "all") {
        matchesType = o.status !== "cancelled"; // Hide cancelled from main view unless specifically requested
      } else {
        matchesType = o.status === filterType;
      }

      return matchesSearch && matchesDate && matchesType;
    });
  }, [orders, search, dateFilter, filterType]);

  // Pagination logic
  const totalPages = Math.ceil(filteredOrders.length / itemsPerPage);
  const paginatedOrders = filteredOrders.slice(
    (currentPage - 1) * itemsPerPage,
    currentPage * itemsPerPage,
  );

  useEffect(() => {
    setCurrentPage(1);
  }, [search, dateFilter, filterType]);

  // Derived Stats
  const activeRevenue = orders
    .filter(
      (o) =>
        o.status !== "cancelled" &&
        getRisk(o, getCustomerInfo(o.shipping_address)).label !== "High Risk",
    )
    .reduce((acc, curr) => acc + Number(curr.total_amount), 0);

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

  if (loading) {
    return (
      <div className="flex h-[80vh] items-center justify-center">
        <div className="flex flex-col items-center gap-4">
          <Loader2 className="h-10 w-10 animate-spin text-[#ff6b4a]" />
          <p className="text-sm font-medium text-mute animate-pulse">Loading orders...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-[1400px] mx-auto p-4 sm:p-6 pb-20 relative">
      {/* Date Filters Row */}
      <div
        className="flex items-center overflow-x-auto whitespace-nowrap flex-nowrap gap-3 mb-8 pb-2"
        style={{ scrollbarWidth: "none", msOverflowStyle: "none" }}
      >
        <style>{`.hide-scrollbar::-webkit-scrollbar { display: none; }`}</style>
        <div className="p-2 text-mute shrink-0">
          <Calendar className="w-5 h-5" />
        </div>
        {["Today", "This Week", "This Month", "This Year", "All Time"].map((filter) => (
          <button
            key={filter}
            onClick={() => setDateFilter(filter)}
            className={`px-5 py-2 rounded-full text-sm font-semibold transition-colors shrink-0 ${
              dateFilter === filter
                ? "bg-[#ff6b4a] text-white shadow-md shadow-orange-500/20"
                : "bg-white text-slate-500 hover:bg-slate-50 border border-border/50"
            }`}
          >
            {filter}
          </button>
        ))}
      </div>

      {/* Stat Cards Row */}
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-4 mb-8">
        <div
          onClick={() => setFilterType("all")}
          className={`cursor-pointer transition-all bg-white rounded-[24px] p-4 sm:p-5 shadow-sm border-[2.5px] relative overflow-hidden flex flex-col justify-between h-[120px] ${
            filterType === "all" ? "border-[#ff6b4a]" : "border-[#ffebd6]"
          }`}
        >
          <div className="absolute top-0 right-0 w-32 h-32 bg-orange-50 rounded-full blur-3xl -mr-10 -mt-10 pointer-events-none"></div>
          <div className="flex justify-between items-start relative z-10">
            <span className="text-[10px] sm:text-xs font-bold text-slate-500 tracking-wider">
              ALL
              <br />
              ORDERS
            </span>
            <div className="w-10 h-10 rounded-full bg-[#fff0e6] text-[#ff6b4a] flex items-center justify-center">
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
          <span className="text-[#ff6b4a] ml-1 text-base font-sans font-bold">
            ৳{activeRevenue.toLocaleString()}
          </span>
        </div>
      </div>

      {/* Table Section */}
      <div className="bg-white rounded-[24px] shadow-sm border border-border/50 overflow-hidden relative">
        {/* Search Bar */}
        <div className="p-4 sm:p-5 border-b border-border/50">
          <div className="relative max-w-xl">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-5 w-5 text-slate-400" />
            <input
              type="text"
              placeholder="Search by ID, name, or phone number..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full pl-11 pr-4 py-3 bg-slate-50/50 border border-slate-200 rounded-full text-sm font-medium focus:outline-none focus:border-[#ff6b4a] focus:bg-white focus:ring-4 focus:ring-orange-500/10 transition-all"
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
                      className="w-4 h-4 rounded border-slate-300 text-[#ff6b4a] focus:ring-[#ff6b4a]"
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
                      <button className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg transition-colors outline-none shrink-0">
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

                        {o.status === "shipped" && !o.tracking_id && (
                          <DropdownMenu.Item
                            onClick={() => retryCourier(o.id)}
                            className="flex items-center gap-2.5 px-3 py-2.5 text-sm font-medium text-amber-700 hover:bg-amber-50 hover:text-amber-900 rounded-lg outline-none cursor-pointer"
                          >
                            <RotateCw className="w-4 h-4 text-amber-500" />
                            Retry Courier
                          </DropdownMenu.Item>
                        )}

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
                  <div className="text-lg font-bold text-[#ff6b4a] font-sans">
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
                    className="w-4 h-4 rounded border-slate-300 text-[#ff6b4a] focus:ring-[#ff6b4a]"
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
                        className="w-4 h-4 rounded border-slate-300 text-[#ff6b4a] focus:ring-[#ff6b4a]"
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
                      <span className="font-bold text-[#ff6b4a] font-sans text-base">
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
                          <button className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg transition-colors outline-none">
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

                            {o.status === "shipped" && !o.tracking_id && (
                              <DropdownMenu.Item
                                onClick={() => retryCourier(o.id)}
                                className="flex items-center gap-2.5 px-3 py-2.5 text-sm font-medium text-amber-700 hover:bg-amber-50 hover:text-amber-900 rounded-lg outline-none cursor-pointer"
                              >
                                <RotateCw className="w-4 h-4 text-amber-500" />
                                Retry Courier
                              </DropdownMenu.Item>
                            )}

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

          {filteredOrders.length === 0 && (
            <EmptyState
              icon={Package}
              title="No orders found"
              description="We couldn't find any orders matching your current filters."
            />
          )}
        </div>

        {filteredOrders.length > 0 && (
          <div className="border-t border-border/50 bg-white p-2">
            <Pagination
              currentPage={currentPage}
              totalPages={totalPages}
              totalItems={filteredOrders.length}
              itemsPerPage={itemsPerPage}
              onPageChange={setCurrentPage}
            />
          </div>
        )}
      </div>

      {/* Floating Bulk Action Bar */}
      {selectedOrderIds.length > 0 && (
        <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-[40] bg-white shadow-[0_8px_30px_rgb(0,0,0,0.12)] rounded-2xl border border-slate-200 p-2.5 flex items-center gap-2 sm:gap-4 animate-in slide-in-from-bottom-10 fade-in duration-300 w-[95%] sm:w-auto max-w-2xl overflow-x-auto hide-scrollbar">
          <div className="bg-[#ff6b4a] text-white px-3 sm:px-4 py-2 rounded-xl font-bold text-sm shrink-0 shadow-sm shadow-orange-500/20">
            {selectedOrderIds.length} Selected
          </div>
          <div className="w-px h-8 bg-slate-200 hidden sm:block"></div>
          <div className="flex items-center gap-1 sm:gap-2 pr-2">
            <button
              onClick={() => updateBulkStatus("processing")}
              className="text-sm font-semibold text-slate-600 hover:text-slate-900 bg-slate-50 hover:bg-slate-100 px-3 py-2 rounded-lg transition-colors shrink-0"
            >
              Mark Processing
            </button>
            <button
              onClick={() => updateBulkStatus("shipped")}
              className="text-sm font-semibold text-slate-600 hover:text-slate-900 bg-slate-50 hover:bg-slate-100 px-3 py-2 rounded-lg transition-colors shrink-0"
            >
              Mark Shipped
            </button>
            <button
              onClick={() => updateBulkStatus("cancelled")}
              className="text-sm font-semibold text-red-600 hover:text-red-700 bg-red-50 hover:bg-red-100 px-3 py-2 rounded-lg transition-colors shrink-0 ml-1"
            >
              Reject Orders
            </button>
          </div>
        </div>
      )}

      {/* Order Details Modal */}
      {viewingOrder && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="absolute inset-0" onClick={() => setViewingOrder(null)}></div>
          <div className="relative w-full max-w-3xl bg-white rounded-3xl shadow-2xl flex flex-col max-h-[90vh] overflow-hidden animate-in slide-in-from-bottom-8 duration-300">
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
                <p className="text-sm text-slate-500 mt-1 font-medium">
                  Placed on {new Date(viewingOrder.created_at).toLocaleString()}
                </p>
              </div>
              <button
                onClick={() => setViewingOrder(null)}
                className="p-2 bg-white text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-full border border-slate-200 transition-colors"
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
                    <User className="w-4 h-4 text-[#ff6b4a]" /> Customer Info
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
                    <CreditCard className="w-4 h-4 text-[#ff6b4a]" /> Payment Info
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
                    <div className="text-2xl font-bold text-[#ff6b4a]">
                      ৳{Number(viewingOrder.total_amount).toFixed(2)}
                    </div>
                  </div>
                </div>
              </div>

              {/* Order Items */}
              <div>
                <h3 className="text-sm font-bold text-slate-800 uppercase tracking-wider mb-4 flex items-center gap-2">
                  <ShoppingBag className="w-4 h-4 text-[#ff6b4a]" /> Order Items
                </h3>
                <div className="border border-slate-200 rounded-2xl overflow-hidden bg-white">
                  {viewingOrder.items && viewingOrder.items.length > 0 ? (
                    <div className="divide-y divide-slate-100">
                      {viewingOrder.items.map((item, idx) => (
                        <div key={idx} className="p-4 flex gap-4 items-center">
                          <div className="w-16 h-16 bg-slate-50 rounded-xl border border-slate-200 shrink-0 overflow-hidden">
                            {item.product?.image_url || item.product?.images?.[0] ? (
                              <img
                                src={item.product.image_url || item.product.images?.[0]}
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
                  className="bg-white border border-slate-200 text-slate-700 text-sm rounded-lg focus:ring-[#ff6b4a] focus:border-[#ff6b4a] block w-full p-2 outline-none font-semibold shadow-sm"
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
                className="px-6 py-2.5 bg-slate-800 hover:bg-slate-900 text-white rounded-xl font-bold shadow-md transition-colors"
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
