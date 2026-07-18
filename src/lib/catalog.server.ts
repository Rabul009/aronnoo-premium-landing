import { createServerFn } from "@tanstack/react-start";
import { getDatabaseUrl } from "./env.server";
import { logServerError, safeClientError, validateBoundedString } from "./security.server";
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

type CatalogRow = Omit<Product, "rating" | "reviews"> & {
  rating: string | number | null;
  reviews: string | number;
};

let catalogPoolPromise: Promise<import("pg").Pool> | null = null;

async function getCatalogPool() {
  if (!catalogPoolPromise) {
    catalogPoolPromise = (async () => {
      const pg = (await import("pg")).default;
      return new pg.Pool({
        connectionString: await getDatabaseUrl(),
        max: 6,
        idleTimeoutMillis: 10_000,
        connectionTimeoutMillis: 5_000,
        allowExitOnIdle: true,
      });
    })().catch((error) => {
      catalogPoolPromise = null;
      throw error;
    });
  }
  return catalogPoolPromise;
}

function normalizeProduct(row: CatalogRow): Product {
  return {
    ...row,
    price: Number(row.price),
    compare_price: row.compare_price == null ? undefined : Number(row.compare_price),
    stock: row.stock == null ? undefined : Number(row.stock),
    rating: row.rating == null ? undefined : Number(row.rating),
    reviews: Number(row.reviews || 0),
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
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
    value,
  );
}

const productSelect = `
  SELECT
    p.id, p.name, p.description, p.price, p.compare_price, p.category,
    p.image_url, p.images, p.badge, p.stock, p.is_active, p.is_featured,
    p.sku, p.created_at,
    review_summary.rating,
    COALESCE(review_summary.reviews, 0)::integer AS reviews
  FROM public.products p
  LEFT JOIN LATERAL (
    SELECT ROUND(AVG(r.rating)::numeric, 1) AS rating, COUNT(*)::integer AS reviews
    FROM public.reviews r
    WHERE r.product_id = p.id
  ) review_summary ON TRUE
`;

export const listProducts = createServerFn({ method: "GET" })
  .validator((data: CatalogSearchInput) => data)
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

      const pool = await getCatalogPool();
      const countValues = [...values];
      const offset = (page - 1) * pageSize;
      const limitParam = parameter(pageSize);
      const offsetParam = parameter(offset);
      const [rowsResult, countResult] = await Promise.all([
        pool.query<CatalogRow>(
          `${productSelect}
           WHERE ${where.join(" AND ")}
           ORDER BY ${sortSql}
           LIMIT ${limitParam} OFFSET ${offsetParam}`,
          values,
        ),
        pool.query<{ count: string }>(
          `SELECT COUNT(*)::text AS count FROM public.products p WHERE ${where.join(" AND ")}`,
          countValues,
        ),
      ]);
      const total = Number(countResult.rows[0]?.count || 0);
      return {
        success: true as const,
        products: rowsResult.rows.map(normalizeProduct),
        total,
        page,
        pageSize,
        totalPages: Math.max(1, Math.ceil(total / pageSize)),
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
  .validator((data: { ids: string[] }) => data)
  .handler(async ({ data }) => {
    try {
      const ids = [...new Set((data.ids || []).filter(isUuid))].slice(0, 100);
      if (ids.length === 0) return { success: true as const, products: [] as Product[] };
      const pool = await getCatalogPool();
      const { rows } = await pool.query<CatalogRow>(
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
  .validator((data: { id: string }) => data)
  .handler(async ({ data }) => {
    try {
      if (!isUuid(data.id)) return { success: true as const, product: null };
      const pool = await getCatalogPool();
      const { rows } = await pool.query<CatalogRow>(
        `${productSelect} WHERE p.id = $1 AND p.is_active IS TRUE LIMIT 1`,
        [data.id],
      );
      return {
        success: true as const,
        product: rows[0] ? normalizeProduct(rows[0]) : null,
      };
    } catch (error) {
      logServerError("Product lookup failed", error);
      return { success: false as const, error: "Product details could not be loaded." };
    }
  });

export const listCatalogCategories = createServerFn({ method: "GET" }).handler(async () => {
  try {
    const pool = await getCatalogPool();
    const { rows } = await pool.query<{ name: string }>(
      `SELECT name FROM public.categories WHERE is_active IS TRUE ORDER BY name ASC LIMIT 200`,
    );
    return { success: true as const, categories: rows };
  } catch (error) {
    logServerError("Catalog category query failed", error);
    return { success: false as const, error: "Categories could not be loaded." };
  }
});
