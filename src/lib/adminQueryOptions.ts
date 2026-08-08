import { keepPreviousData, queryOptions } from "@tanstack/react-query";
import {
  getRecoveryStats,
  getAdminProduct,
  listAdminCustomers,
  listAdminOrders,
  listAdminProducts,
  listAdminResource,
  listIncompleteOrders,
} from "./admin-data.server";
import { verifyAdminSession } from "./admin-auth.server";
import { getAdminStoreSettings } from "./settings.server";
import { queryKeys } from "./queryKeys";

export const ADMIN_OPERATIONAL_STALE_MS = 15_000;
export const ADMIN_SESSION_STALE_MS = 60_000;
const ADMIN_GC_MS = 5 * 60_000;

type PageFilters = { q?: string; page?: number; pageSize?: number };

function requiredSuccess<T extends { success: boolean; error?: string }>(result: T) {
  if (!result.success) throw new Error(result.error || "Admin data could not be loaded.");
  return result;
}

export function adminSessionQueryOptions() {
  return queryOptions({
    queryKey: queryKeys.admin.session,
    staleTime: ADMIN_SESSION_STALE_MS,
    gcTime: ADMIN_GC_MS,
    retry: false,
    queryFn: () => verifyAdminSession(),
  });
}

export function adminResourceQueryOptions(
  resource: "categories" | "coupons" | "deliveryZones" | "dashboard",
  filters: PageFilters = {},
) {
  const normalized = {
    q: filters.q || "",
    page: filters.page || 1,
    pageSize: filters.pageSize || 15,
  };
  return queryOptions({
    queryKey: queryKeys.admin.resource(resource, normalized),
    staleTime: ADMIN_OPERATIONAL_STALE_MS,
    gcTime: ADMIN_GC_MS,
    retry: 1,
    placeholderData: keepPreviousData,
    queryFn: async () =>
      requiredSuccess(await listAdminResource({ data: { resource, ...normalized } })),
  });
}

export function adminProductsQueryOptions(filters: PageFilters & { category?: string } = {}) {
  const normalized = {
    q: filters.q || "",
    category: filters.category || "All",
    page: filters.page || 1,
    pageSize: filters.pageSize || 15,
  };
  return queryOptions({
    queryKey: queryKeys.admin.resource("products", normalized),
    staleTime: ADMIN_OPERATIONAL_STALE_MS,
    gcTime: ADMIN_GC_MS,
    retry: 1,
    placeholderData: keepPreviousData,
    queryFn: async () => requiredSuccess(await listAdminProducts({ data: normalized })),
  });
}

export function adminProductDetailQueryOptions(id: string) {
  return queryOptions({
    queryKey: queryKeys.admin.resource("product-detail", { id }),
    enabled: Boolean(id),
    staleTime: ADMIN_OPERATIONAL_STALE_MS,
    gcTime: ADMIN_GC_MS,
    retry: 1,
    queryFn: async () => requiredSuccess(await getAdminProduct({ data: { id } })),
  });
}

export function adminOrdersQueryOptions(
  filters: PageFilters & {
    status?:
      | "all"
      | "flagged"
      | "trashed"
      | "pending"
      | "processing"
      | "shipped"
      | "delivered"
      | "cancelled";
    dateRange?: "all" | "day" | "week" | "month" | "year";
  } = {},
) {
  const normalized = {
    q: filters.q || "",
    status: filters.status || ("all" as const),
    dateRange: filters.dateRange || ("all" as const),
    page: filters.page || 1,
    pageSize: filters.pageSize || 15,
  };
  return queryOptions({
    queryKey: queryKeys.admin.resource("orders", normalized),
    staleTime: ADMIN_OPERATIONAL_STALE_MS,
    gcTime: ADMIN_GC_MS,
    retry: 1,
    placeholderData: keepPreviousData,
    queryFn: async () => requiredSuccess(await listAdminOrders({ data: normalized })),
  });
}

export function adminCustomersQueryOptions(filters: PageFilters = {}) {
  const normalized = {
    q: filters.q || "",
    page: filters.page || 1,
    pageSize: filters.pageSize || 15,
  };
  return queryOptions({
    queryKey: queryKeys.admin.resource("customers", normalized),
    staleTime: ADMIN_OPERATIONAL_STALE_MS,
    gcTime: ADMIN_GC_MS,
    retry: 1,
    placeholderData: keepPreviousData,
    queryFn: async () => requiredSuccess(await listAdminCustomers({ data: normalized })),
  });
}

export function adminIncompleteOrdersQueryOptions(filters: PageFilters & { status?: string } = {}) {
  const normalized = {
    q: filters.q || "",
    status: filters.status || "",
    page: filters.page || 1,
    pageSize: filters.pageSize || 15,
  };
  return queryOptions({
    queryKey: queryKeys.admin.resource("incomplete-orders", normalized),
    staleTime: ADMIN_OPERATIONAL_STALE_MS,
    gcTime: ADMIN_GC_MS,
    retry: 1,
    placeholderData: keepPreviousData,
    queryFn: async () => requiredSuccess(await listIncompleteOrders({ data: normalized })),
  });
}

export function adminRecoveryQueryOptions() {
  return queryOptions({
    queryKey: queryKeys.admin.resource("recovery"),
    staleTime: ADMIN_OPERATIONAL_STALE_MS,
    gcTime: ADMIN_GC_MS,
    retry: 1,
    queryFn: async () => requiredSuccess(await getRecoveryStats({ data: {} })),
  });
}

export function adminSettingsQueryOptions() {
  return queryOptions({
    queryKey: queryKeys.admin.resource("settings"),
    staleTime: ADMIN_SESSION_STALE_MS,
    gcTime: ADMIN_GC_MS,
    retry: 1,
    queryFn: async () => requiredSuccess(await getAdminStoreSettings({ data: {} })),
  });
}
