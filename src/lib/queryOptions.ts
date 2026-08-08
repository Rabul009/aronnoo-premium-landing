import { keepPreviousData, queryOptions } from "@tanstack/react-query";
import {
  getHomeCatalog,
  listCatalogCategories,
  listProducts,
  type CatalogSearchInput,
} from "./catalog.server";
import { listAccountOrders } from "./account.server";
import { queryKeys } from "./queryKeys";

export const PUBLIC_STALE_TIME_MS = 60_000;
export const ADMIN_STALE_TIME_MS = 15_000;
const QUERY_GC_TIME_MS = 5 * 60_000;

export function homeCatalogQueryOptions() {
  return queryOptions({
    queryKey: ["catalog", "home"] as const,
    staleTime: PUBLIC_STALE_TIME_MS,
    gcTime: QUERY_GC_TIME_MS,
    queryFn: async () => {
      const result = await getHomeCatalog();
      if (!result.success) throw new Error(result.error);
      return result;
    },
  });
}

export function catalogCategoriesQueryOptions() {
  return queryOptions({
    queryKey: ["catalog", "categories"] as const,
    staleTime: PUBLIC_STALE_TIME_MS,
    gcTime: QUERY_GC_TIME_MS,
    queryFn: async () => {
      const result = await listCatalogCategories();
      if (!result.success) throw new Error(result.error);
      return result.categories;
    },
  });
}

export function productListQueryOptions(filters: CatalogSearchInput) {
  return queryOptions({
    queryKey: queryKeys.products.list(filters),
    staleTime: PUBLIC_STALE_TIME_MS,
    gcTime: QUERY_GC_TIME_MS,
    placeholderData: keepPreviousData,
    queryFn: async () => {
      const result = await listProducts({ data: filters });
      if (!result.success) throw new Error(result.error);
      return result;
    },
  });
}

export function accountOrdersQueryOptions(userId: string) {
  return queryOptions({
    queryKey: queryKeys.account.orders(userId),
    enabled: Boolean(userId),
    staleTime: 30_000,
    gcTime: QUERY_GC_TIME_MS,
    queryFn: async () => {
      const result = await listAccountOrders({ data: {} });
      if (!result.success) throw new Error(result.error);
      return result.orders;
    },
  });
}
