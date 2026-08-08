import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { BoundedTtlCache, PUBLIC_CACHE_TTL_MS } from "./cache.server";
import { databasePool } from "./database.server";
import {
  logServerError,
  parseServerInput,
  safeClientError,
  validateBoundedString,
} from "./validation.server";
import type { Product } from "../types";

export type CatalogSort = "featured" | "newest" | "price-asc" | "price-desc";

export type CatalogSearchInput = {
  q?: string;
  category?: string;
  minPrice?: number;
  maxPrice?: number;
  sort?: CatalogSort;
  page?: number;
  pageSize?: number;
};

type CatalogRow = Product;

const catalogSearchSchema = z
  .object({
    q: z.string().max(100).optional(),
    category: z.string().max(100).optional(),
    minPrice: z.coerce.number().min(0).max(100_000_000).optional(),
    maxPrice: z.coerce.number().min(0).max(100_000_000).optional(),
    sort: z.enum(["featured", "newest", "price-asc", "price-desc"]).optional(),
    page: z.coerce.number().int().min(1).max(10_000).optional(),
    pageSize: z.coerce.number().int().min(1).max(24).optional(),
  })
  .strict();
const catalogIdsSchema = z.object({ ids: z.array(z.string().uuid()).max(100) }).strict();
const productLookupSchema = z.object({ id: z.string().max(100) }).strict();

type ProductListCacheValue = {
  products: Product[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
};

type HomeCatalogCacheValue = {
  categories: Array<{ id: string; name: string; image_url: string | null }>;
  products: Product[];
};

const productListCache = new BoundedTtlCache<string, ProductListCacheValue>(
  PUBLIC_CACHE_TTL_MS,
  100,
);
const productCache = new BoundedTtlCache<string, Product | null>(PUBLIC_CACHE_TTL_MS, 100);
const categoryCache = new BoundedTtlCache<"categories", Array<{ name: string }>>(
  PUBLIC_CACHE_TTL_MS,
  1,
);
const homeCatalogCache = new BoundedTtlCache<"home", HomeCatalogCacheValue>(PUBLIC_CACHE_TTL_MS, 1);
const categoryCardCache = new BoundedTtlCache<
  "category-cards",
  Array<{
    id: string;
    name: string;
    slug: string;
    image_url: string | null;
    is_active: boolean;
  }>
>(PUBLIC_CACHE_TTL_MS, 1);
const deliveryZoneCache = new BoundedTtlCache<
  "delivery-zones",
  Array<{ id: string; name: string; charge: number }>
>(PUBLIC_CACHE_TTL_MS, 1);

export function invalidateCatalogCache(tags: ReadonlyArray<string> = ["catalog"]): void {
  for (const tag of tags) {
    productListCache.invalidateTag(tag);
    productCache.invalidateTag(tag);
    categoryCache.invalidateTag(tag);
    homeCatalogCache.invalidateTag(tag);
    categoryCardCache.invalidateTag(tag);
    deliveryZoneCache.invalidateTag(tag);
  }
}

function normalizeProduct(row: CatalogRow): Product {
  return {
    ...row,
    price: Number(row.price),
    compare_price: row.compare_price == null ? undefined : Number(row.compare_price),
    stock: row.stock == null ? undefined : Number(row.stock),
  };
}

function normalizeOptionalText(value: unknown, label: string, maxLength: number) {
  const normalized = String(value ?? "").trim();
  return normalized ? validateBoundedString(normalized, label, 1, maxLength) : undefined;
}

function normalizeMoney(value: unknown) {
  if (value === undefined || value === null || value === "") return undefined;
  const amount = Number(value);
  return Number.isFinite(amount) && amount >= 0 && amount <= 100_000_000 ? amount : undefined;
}

function isUuid(value: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

const productSelect = `
  SELECT
    p.id, p.name, p.description, p.price, p.compare_price, p.category,
    p.image_url, p.images, p.badge, p.stock, p.is_active, p.is_featured,
    p.sku, p.created_at
  FROM public.products p
`;

export const listProducts = createServerFn({ method: "GET" })
  .validator((data: unknown) => parseServerInput(catalogSearchSchema, data) as CatalogSearchInput)
  .handler(async ({ data }) => {
    try {
      const q = normalizeOptionalText(data.q, "Search", 100);
      const category = normalizeOptionalText(data.category, "Category", 100);
      let minPrice = normalizeMoney(data.minPrice);
      let maxPrice = normalizeMoney(data.maxPrice);
      if (minPrice !== undefined && maxPrice !== undefined && minPrice > maxPrice) {
        [minPrice, maxPrice] = [maxPrice, minPrice];
      }
      const allowedSorts: CatalogSort[] = ["featured", "newest", "price-asc", "price-desc"];
      const sort = allowedSorts.includes(data.sort as CatalogSort)
        ? (data.sort as CatalogSort)
        : "featured";
      const page = Math.max(1, Math.min(10_000, Math.floor(Number(data.page) || 1)));
      const pageSize = Math.max(1, Math.min(24, Math.floor(Number(data.pageSize) || 24)));

      const values: Array<string | number> = [];
      const where = ["p.is_active IS TRUE"];
      const parameter = (value: string | number) => {
        values.push(value);
        return `$${values.length}`;
      };
      if (q) where.push(`p.name ILIKE ${parameter(`%${q}%`)}`);
      if (category && category.toLowerCase() !== "all") {
        where.push(`LOWER(p.category) = LOWER(${parameter(category)})`);
      }
      if (minPrice !== undefined) where.push(`p.price >= ${parameter(minPrice)}`);
      if (maxPrice !== undefined) where.push(`p.price <= ${parameter(maxPrice)}`);

      const sortSql =
        sort === "price-asc"
          ? "p.price ASC, p.id ASC"
          : sort === "price-desc"
            ? "p.price DESC, p.id ASC"
            : sort === "newest"
              ? "p.created_at DESC, p.id ASC"
              : "p.is_featured DESC NULLS LAST, p.created_at DESC, p.id ASC";

      const countValues = [...values];
      const offset = (page - 1) * pageSize;
      const limitParam = parameter(pageSize);
      const offsetParam = parameter(offset);
      const cacheKey = JSON.stringify({
        q: q?.toLocaleLowerCase() ?? "",
        category: category?.toLocaleLowerCase() ?? "",
        minPrice: minPrice ?? null,
        maxPrice: maxPrice ?? null,
        sort,
        page,
        pageSize,
      });
      const result = await productListCache.getOrLoad(cacheKey, async () => {
        const [rowsResult, countResult] = await Promise.all([
          databasePool.query<CatalogRow>(
            `${productSelect}
               WHERE ${where.join(" AND ")}
               ORDER BY ${sortSql}
               LIMIT ${limitParam} OFFSET ${offsetParam}`,
            values,
          ),
          databasePool.query<{ count: string }>(
            `SELECT COUNT(*)::text AS count FROM public.products p WHERE ${where.join(" AND ")}`,
            countValues,
          ),
        ]);
        const total = Number(countResult.rows[0]?.count || 0);
        return {
          products: rowsResult.rows.map(normalizeProduct),
          total,
          page,
          pageSize,
          totalPages: Math.max(1, Math.ceil(total / pageSize)),
        };
      }, ["catalog"]);
      return {
        success: true as const,
        ...result,
      };
    } catch (error) {
      logServerError("Catalog query failed", error);
      return {
        success: false as const,
        error: safeClientError(error, "Products could not be loaded. Please try again."),
      };
    }
  });

export const getCatalogProducts = createServerFn({ method: "POST" })
  .validator((data: unknown) => parseServerInput(catalogIdsSchema, data))
  .handler(async ({ data }) => {
    try {
      const ids = [...new Set((data.ids || []).filter(isUuid))].slice(0, 100);
      if (ids.length === 0) return { success: true as const, products: [] as Product[] };
      const { rows } = await databasePool.query<CatalogRow>(
        `${productSelect} WHERE p.id = ANY($1::uuid[]) AND p.is_active IS TRUE`,
        [ids],
      );
      return { success: true as const, products: rows.map(normalizeProduct) };
    } catch (error) {
      logServerError("Cart catalog reconciliation failed", error);
      return {
        success: false as const,
        error: "Cart items could not be refreshed. Please try again.",
      };
    }
  });

export const getProduct = createServerFn({ method: "GET" })
  .validator((data: unknown) => parseServerInput(productLookupSchema, data))
  .handler(async ({ data }) => {
    try {
      if (!isUuid(data.id)) return { success: true as const, product: null };
      const product = await productCache.getOrLoad(
        data.id,
        async () => {
          const { rows } = await databasePool.query<CatalogRow>(
            `${productSelect} WHERE p.id = $1 AND p.is_active IS TRUE LIMIT 1`,
            [data.id],
          );
          return rows[0] ? normalizeProduct(rows[0]) : null;
        },
        ["catalog", `product:${data.id}`],
      );
      return {
        success: true as const,
        product,
      };
    } catch (error) {
      logServerError("Product lookup failed", error);
      return { success: false as const, error: "Product details could not be loaded." };
    }
  });

export const listCatalogCategories = createServerFn({ method: "GET" }).handler(async () => {
  try {
    const categories = await categoryCache.getOrLoad(
      "categories",
      async () => {
        const { rows } = await databasePool.query<{ name: string }>(
          `SELECT name FROM public.categories WHERE is_active IS TRUE ORDER BY name ASC LIMIT 200`,
        );
        return rows;
      },
      ["catalog", "categories"],
    );
    return { success: true as const, categories };
  } catch (error) {
    logServerError("Catalog category query failed", error);
    return { success: false as const, error: "Categories could not be loaded." };
  }
});

export const listCategoryCards = createServerFn({ method: "GET" }).handler(async () => {
  try {
    const categories = await categoryCardCache.getOrLoad(
      "category-cards",
      async () => {
        const { rows } = await databasePool.query<{
          id: string;
          name: string;
          slug: string;
          image_url: string | null;
          is_active: boolean;
        }>(
          `
            SELECT id, name, slug, image_url, is_active
            FROM public.categories
            WHERE is_active IS TRUE
            ORDER BY name ASC
            LIMIT 200
          `,
        );
        return rows;
      },
      ["catalog", "categories"],
    );
    return { success: true as const, categories };
  } catch (error) {
    logServerError("Category card query failed", error);
    return { success: false as const, error: "Categories could not be loaded." };
  }
});

export const listDeliveryZones = createServerFn({ method: "GET" }).handler(async () => {
  try {
    const deliveryZones = await deliveryZoneCache.getOrLoad(
      "delivery-zones",
      async () => {
        const { rows } = await databasePool.query<{
          id: string;
          zone_name: string;
          charge: number | string;
        }>(
          `
            SELECT id, zone_name, charge
            FROM public.delivery_zones
            WHERE is_active IS TRUE
            ORDER BY charge ASC, zone_name ASC
            LIMIT 100
          `,
        );
        return rows.map((zone) => ({
          id: zone.id,
          name: zone.zone_name,
          charge: Number(zone.charge),
        }));
      },
      ["delivery-zones"],
    );
    return { success: true as const, deliveryZones };
  } catch (error) {
    logServerError("Delivery zone query failed", error);
    return { success: false as const, error: "Delivery options could not be loaded." };
  }
});

export const getHomeCatalog = createServerFn({ method: "GET" }).handler(async () => {
  try {
    const result = await homeCatalogCache.getOrLoad(
      "home",
      async () => {
        const [catResult, prodResult] = await Promise.all([
          databasePool.query<{ id: string; name: string; image_url: string | null }>(
            `SELECT id, name, image_url FROM public.categories WHERE is_active IS TRUE ORDER BY name ASC LIMIT 8`,
          ),
          databasePool.query<CatalogRow>(
            `${productSelect} WHERE p.is_active IS TRUE ORDER BY p.created_at DESC LIMIT 8`,
          ),
        ]);
        return {
          categories: catResult.rows,
          products: prodResult.rows.map(normalizeProduct),
        };
      },
      ["catalog", "categories"],
    );
    return {
      success: true as const,
      ...result,
    };
  } catch (error) {
    logServerError("Home catalog query failed", error);
    return { success: false as const, error: "Catalog could not be loaded." };
  }
});
