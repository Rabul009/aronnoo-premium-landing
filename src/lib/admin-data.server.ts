import { createServerFn } from "@tanstack/react-start";
import type { Pool } from "pg";
import { z } from "zod";
import { invalidateCatalogCache } from "./catalog.server";
import { BoundedTtlCache } from "./cache.server";
import { databasePool, withDatabase } from "./database.server";
import {
  logServerError,
  optionalAuthTokenSchema,
  parseServerInput,
  plainTextSchema,
  safeClientError,
} from "./validation.server";
import { authorizeAdminRequest } from "./security.server";

const adminResourceSchema = z.enum(["categories", "coupons", "deliveryZones", "dashboard"]);
const adminListSchema = z
  .object({
    authToken: optionalAuthTokenSchema,
    resource: adminResourceSchema,
    q: z.string().trim().max(100).optional().default(""),
    page: z.coerce.number().int().min(1).max(10_000).optional().default(1),
    pageSize: z.coerce.number().int().min(1).max(50).optional().default(15),
  })
  .strict();
const adminPageFields = {
  authToken: optionalAuthTokenSchema,
  q: z.string().trim().max(100).optional().default(""),
  page: z.coerce.number().int().min(1).max(10_000).optional().default(1),
  pageSize: z.coerce.number().int().min(1).max(50).optional().default(15),
};
const adminProductsListSchema = z
  .object({
    ...adminPageFields,
    category: z.string().trim().max(120).optional().default(""),
  })
  .strict();
const adminIncompleteListSchema = z
  .object({
    ...adminPageFields,
    status: z.string().trim().max(40).optional().default(""),
  })
  .strict();
const adminCustomersListSchema = z.object(adminPageFields).strict();
const adminOrdersListSchema = z
  .object({
    ...adminPageFields,
    status: z
      .enum([
        "all",
        "flagged",
        "trashed",
        "pending",
        "processing",
        "shipped",
        "delivered",
        "cancelled",
      ])
      .optional()
      .default("all"),
    dateRange: z.enum(["all", "day", "week", "month", "year"]).optional().default("all"),
  })
  .strict();
const adminDeleteSchema = z
  .object({
    authToken: optionalAuthTokenSchema,
    resource: z.enum(["categories", "coupons", "delivery_zones", "products"]),
    id: z.string().uuid(),
  })
  .strict();
const adminDetailSchema = z
  .object({
    authToken: optionalAuthTokenSchema,
    id: z.string().uuid(),
  })
  .strict();
const categorySchema = z
  .object({
    authToken: optionalAuthTokenSchema,
    id: z.string().uuid().optional(),
    name: plainTextSchema(2, 120),
    slug: z
      .string()
      .trim()
      .toLowerCase()
      .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
      .max(140),
    imageUrl: z.string().trim().max(2_048),
    isActive: z.boolean(),
  })
  .strict();
const couponSchema = z
  .object({
    authToken: optionalAuthTokenSchema,
    id: z.string().uuid().optional(),
    code: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z0-9_-]{2,64}$/),
    type: z.enum(["percentage", "fixed"]),
    value: z.coerce.number().finite().positive().max(10_000_000),
    minimumSpend: z.coerce.number().finite().min(0).max(100_000_000),
    usageLimit: z.coerce.number().int().min(1).max(10_000_000),
    isActive: z.boolean(),
  })
  .strict()
  .refine((value) => value.type !== "percentage" || value.value <= 100, {
    message: "Percentage coupons cannot exceed 100.",
  });
const deliveryZoneSchema = z
  .object({
    authToken: optionalAuthTokenSchema,
    id: z.string().uuid().optional(),
    zoneName: plainTextSchema(2, 120),
    charge: z.coerce.number().finite().min(0).max(1_000_000),
    estimatedDays: plainTextSchema(2, 120),
    isActive: z.boolean(),
  })
  .strict();
const productImageSchema = z
  .object({
    id: z.string().trim().min(1).max(120),
    url: z.string().trim().min(1).max(2_048),
    alt: plainTextSchema(0, 250),
    isPrimary: z.boolean(),
    order: z.coerce.number().int().min(0).max(100),
    key: z.string().trim().max(512).optional(),
    width: z.coerce.number().int().positive().max(20_000).optional(),
    height: z.coerce.number().int().positive().max(20_000).optional(),
    size: z.coerce.number().int().positive().max(100_000_000).optional(),
    mimeType: z.string().trim().max(100).optional(),
  })
  .strict();
const productSchema = z
  .object({
    authToken: optionalAuthTokenSchema,
    id: z.string().uuid().optional(),
    name: plainTextSchema(2, 200),
    category: plainTextSchema(1, 120),
    price: z.coerce.number().finite().min(0).max(100_000_000),
    stock: z.coerce.number().int().min(0).max(10_000_000),
    images: z.array(productImageSchema).max(20),
    badge: plainTextSchema(0, 80).nullable().optional(),
    description: plainTextSchema(0, 5_000).nullable().optional(),
    isActive: z.boolean(),
  })
  .strict();

type AdminResource = z.infer<typeof adminResourceSchema>;

const adminSummaryCache = new BoundedTtlCache<string, unknown>(15_000, 8);

export function invalidateAdminSummaryCache(tags: string[] = ["admin-summary"]) {
  for (const tag of tags) adminSummaryCache.invalidateTag(tag);
}

export function parseAdminRows<T>(value: string): T[] {
  const parsed: unknown = JSON.parse(value);
  if (!Array.isArray(parsed)) throw new Error("Admin response is invalid.");
  return parsed as T[];
}

async function authorizeAdmin(authToken: string | undefined, action: string) {
  return authorizeAdminRequest(action, authToken);
}

async function queryAdminResource(
  client: Pool,
  resource: AdminResource,
  q: string,
  page: number,
  pageSize: number,
) {
  const offset = (page - 1) * pageSize;
  const paginated = async (query: string) => {
    const result = await client.query(query, [q, pageSize, offset]);
    const total = Number(result.rows[0]?.__total || 0);
    return {
      rows: result.rows.map(({ __total: _total, ...row }) => row),
      total,
    };
  };

  switch (resource) {
    case "categories":
      return paginated(
        `SELECT id, name, slug, image_url, is_active, created_at,
                count(*) OVER()::int AS __total
         FROM public.categories
         WHERE ($1 = '' OR name ILIKE '%' || $1 || '%' OR slug ILIKE '%' || $1 || '%')
         ORDER BY created_at DESC LIMIT $2 OFFSET $3`,
      );
    case "coupons":
      return paginated(
        `SELECT id, code, type, value, minimum_spend, usage_limit, used_count, is_active,
                created_at, count(*) OVER()::int AS __total
         FROM public.coupons
         WHERE ($1 = '' OR code ILIKE '%' || $1 || '%')
         ORDER BY created_at DESC LIMIT $2 OFFSET $3`,
      );
    case "deliveryZones":
      return paginated(
        `SELECT id, zone_name, charge, estimated_days, is_active, created_at,
                count(*) OVER()::int AS __total
         FROM public.delivery_zones
         WHERE ($1 = '' OR zone_name ILIKE '%' || $1 || '%')
         ORDER BY created_at DESC LIMIT $2 OFFSET $3`,
      );
    case "dashboard":
      return client
        .query(
          `SELECT jsonb_build_object(
           'deliveredRevenue', COALESCE((
             SELECT sum(total_amount) FROM public.orders
             WHERE trashed_at IS NULL AND status = 'delivered'
           ), 0),
           'ordersToday', (
             SELECT count(*) FROM public.orders
             WHERE trashed_at IS NULL AND created_at >= CURRENT_DATE
           ),
           'pendingOrders', (
             SELECT count(*) FROM public.orders
             WHERE trashed_at IS NULL AND status IN ('pending', 'processing')
           ),
           'activeProductCount', (
             SELECT count(*) FROM public.products WHERE is_active = true
           ),
           'recentOrders', COALESCE((
             SELECT jsonb_agg(order_data ORDER BY order_data.created_at DESC)
             FROM (
               SELECT id, total_amount, created_at, status, user_id
               FROM public.orders WHERE trashed_at IS NULL
               ORDER BY created_at DESC LIMIT 5
             ) AS order_data
           ), '[]'::jsonb)
         ) AS dashboard`,
        )
        .then((result) => ({ rows: result.rows, total: result.rows.length }));
  }
}

export const listAdminResource = createServerFn({ method: "POST" })
  .validator((data: unknown) => parseServerInput(adminListSchema, data))
  .handler(async ({ data }) => {
    try {
      await authorizeAdmin(data.authToken, `admin-list-${data.resource}`);
      const q = data.q ?? "";
      const page = data.page ?? 1;
      const pageSize = data.pageSize ?? 15;
      const result =
        data.resource === "dashboard"
          ? ((await adminSummaryCache.getOrLoad(
              "dashboard",
              () =>
                withDatabase((pool) => queryAdminResource(pool, data.resource, q, page, pageSize)),
              ["admin-summary", "dashboard"],
            )) as Awaited<ReturnType<typeof queryAdminResource>>)
          : await withDatabase((pool) =>
              queryAdminResource(pool, data.resource, q, page, pageSize),
            );
      return {
        success: true as const,
        rowsJson: JSON.stringify(result.rows),
        total: result.total,
        page,
        pageSize,
        totalPages: Math.max(1, Math.ceil(result.total / pageSize)),
      };
    } catch (error) {
      logServerError("Admin resource listing failed", error, { resource: data.resource });
      return {
        success: false as const,
        error: safeClientError(error, "Admin data could not be loaded."),
      };
    }
  });

export const listAdminProducts = createServerFn({ method: "POST" })
  .validator((data: unknown) => parseServerInput(adminProductsListSchema, data))
  .handler(async ({ data }) => {
    try {
      await authorizeAdmin(data.authToken, "admin-products-list");
      const page = data.page ?? 1;
      const pageSize = data.pageSize ?? 15;
      const offset = (page - 1) * pageSize;
      const q = data.q ? `%${data.q}%` : null;
      const category = data.category && data.category !== "All" ? data.category : null;
      const items = await databasePool.query(
        `
          SELECT id, name, price, category, image_url, stock, is_active, created_at,
                 COUNT(*) OVER()::int AS __total
          FROM public.products
          WHERE ($1::text IS NULL OR name ILIKE $1 OR category ILIKE $1)
            AND ($2::text IS NULL OR category = $2)
          ORDER BY created_at DESC, id DESC
          LIMIT $3 OFFSET $4
        `,
        [q, category, pageSize, offset],
      );
      const total = Number(items.rows[0]?.__total || 0);
      return {
        success: true as const,
        items: items.rows.map(({ __total: _total, ...item }) => item),
        total,
        page,
        pageSize,
        totalPages: Math.max(1, Math.ceil(total / pageSize)),
      };
    } catch (error) {
      logServerError("Admin product pagination failed", error);
      return {
        success: false as const,
        error: safeClientError(error, "Products could not be loaded."),
      };
    }
  });

export const getAdminProduct = createServerFn({ method: "POST" })
  .validator((data: unknown) => parseServerInput(adminDetailSchema, data))
  .handler(async ({ data }) => {
    try {
      await authorizeAdmin(data.authToken, "admin-product-detail");
      const { rows } = await databasePool.query(
        `SELECT id, name, description, price, category, image_url, images, badge, stock,
                is_active, created_at
         FROM public.products
         WHERE id = $1
         LIMIT 1`,
        [data.id],
      );
      if (!rows[0]) throw new Error("Product was not found.");
      return { success: true as const, product: rows[0] };
    } catch (error) {
      logServerError("Admin product detail failed", error);
      return {
        success: false as const,
        error: safeClientError(error, "Product details could not be loaded."),
      };
    }
  });

export const listAdminOrders = createServerFn({ method: "POST" })
  .validator((data: unknown) => parseServerInput(adminOrdersListSchema, data))
  .handler(async ({ data }) => {
    try {
      await authorizeAdmin(data.authToken, "admin-orders-list");
      const page = data.page ?? 1;
      const pageSize = data.pageSize ?? 15;
      const offset = (page - 1) * pageSize;
      const q = data.q ? `%${data.q}%` : null;
      const dateInterval =
        data.dateRange === "day"
          ? "1 day"
          : data.dateRange === "week"
            ? "7 days"
            : data.dateRange === "month"
              ? "30 days"
              : data.dateRange === "year"
                ? "365 days"
                : null;
      const status = data.status || "all";
      const riskSql = `
        (
          LENGTH(BTRIM(SPLIT_PART(COALESCE(shipping_address, ''), E'\\n', 1))) <= 2
          OR SPLIT_PART(COALESCE(shipping_address, ''), E'\\n', 1) ~* '(test|fake|dummy)'
          OR LENGTH(REGEXP_REPLACE(
            COALESCE(SUBSTRING(shipping_address FROM 'Phone:\\s*([^\\n]+)'), ''),
            '[^0-9]', '', 'g'
          )) < 8
          OR REGEXP_REPLACE(
            COALESCE(SUBSTRING(shipping_address FROM 'Phone:\\s*([^\\n]+)'), ''),
            '[^0-9]', '', 'g'
          ) ~ '^([0-9])\\1+$'
        )
      `;
      const items = await databasePool.query(
        `
          WITH base AS MATERIALIZED (
            SELECT id, user_id, created_at, total_amount, items, shipping_address, status,
                   tracking_id, courier_status, payment_method, payment_status,
                   ${riskSql} AS is_flagged
            FROM public.orders
            WHERE trashed_at IS NULL
              AND ($1::text IS NULL OR id::text ILIKE $1 OR COALESCE(shipping_address, '') ILIKE $1)
              AND ($2::interval IS NULL OR created_at >= CURRENT_TIMESTAMP - $2::interval)
          ), filtered AS (
            SELECT * FROM base
            WHERE ($3 = 'flagged' AND is_flagged)
               OR ($3 = 'trashed' AND status = 'cancelled')
               OR ($3 = 'all' AND status <> 'cancelled')
               OR ($3 NOT IN ('flagged', 'trashed', 'all') AND status = $3)
          )
          SELECT id, user_id, created_at, total_amount, items, shipping_address, status,
                 tracking_id, courier_status, payment_method, payment_status,
                 CASE
                   WHEN is_flagged THEN 'high'
                   WHEN total_amount > 10000 AND payment_method ILIKE '%COD%' THEN 'medium'
                   ELSE 'low'
                 END AS risk_level,
                 COUNT(*) OVER()::int AS __total,
                 (SELECT COUNT(*) FROM base WHERE is_flagged)::int AS __flagged_count,
                 (SELECT COUNT(*) FROM base WHERE status = 'cancelled')::int AS __cancelled_count,
                 (SELECT COALESCE(SUM(total_amount), 0) FROM base
                    WHERE status <> 'cancelled' AND NOT is_flagged)::numeric AS __active_revenue
          FROM filtered
          ORDER BY created_at DESC, id DESC
          LIMIT $4 OFFSET $5
        `,
        [q, dateInterval, status, pageSize, offset],
      );
      const first = items.rows[0];
      const total = Number(first?.__total || 0);
      return {
        success: true as const,
        items: items.rows.map(
          ({
            __total: _total,
            __flagged_count: _flagged,
            __cancelled_count: _cancelled,
            __active_revenue: _revenue,
            ...item
          }) => item,
        ),
        total,
        page,
        pageSize,
        totalPages: Math.max(1, Math.ceil(total / pageSize)),
        facets: {
          flaggedCount: Number(first?.__flagged_count || 0),
          cancelledCount: Number(first?.__cancelled_count || 0),
          activeRevenue: Number(first?.__active_revenue || 0),
        },
      };
    } catch (error) {
      logServerError("Admin order pagination failed", error);
      return {
        success: false as const,
        error: safeClientError(error, "Orders could not be loaded."),
      };
    }
  });

export const listIncompleteOrders = createServerFn({ method: "POST" })
  .validator((data: unknown) => parseServerInput(adminIncompleteListSchema, data))
  .handler(async ({ data }) => {
    try {
      await authorizeAdmin(data.authToken, "admin-incomplete-list");
      const page = data.page ?? 1;
      const pageSize = data.pageSize ?? 15;
      const offset = (page - 1) * pageSize;
      const q = data.q ? `%${data.q}%` : null;
      const status = data.status || null;
      const where = `
        WHERE ($1::text IS NULL OR customer_name ILIKE $1 OR customer_email ILIKE $1
          OR customer_phone ILIKE $1)
          AND ($2::text IS NULL OR status = $2)
      `;
      const items = await databasePool.query(
        `
          SELECT id, user_id, items, cart_total, status, recovered_order_id, customer_name,
                 customer_email, customer_phone, shipping_address, delivery_zone_id, created_at,
                 COUNT(*) OVER()::int AS __total
          FROM public.incomplete_orders
          ${where}
          ORDER BY created_at DESC, id DESC
          LIMIT $3 OFFSET $4
        `,
        [q, status, pageSize, offset],
      );
      const total = Number(items.rows[0]?.__total || 0);
      return {
        success: true as const,
        items: items.rows.map(({ __total: _total, ...item }) => item),
        total,
        page,
        pageSize,
        totalPages: Math.max(1, Math.ceil(total / pageSize)),
      };
    } catch (error) {
      logServerError("Incomplete order pagination failed", error);
      return {
        success: false as const,
        error: safeClientError(error, "Incomplete orders could not be loaded."),
      };
    }
  });

export const listAdminCustomers = createServerFn({ method: "POST" })
  .validator((data: unknown) => parseServerInput(adminCustomersListSchema, data))
  .handler(async ({ data }) => {
    try {
      await authorizeAdmin(data.authToken, "admin-customers-list");
      const page = data.page ?? 1;
      const pageSize = data.pageSize ?? 15;
      const offset = (page - 1) * pageSize;
      const q = data.q ? `%${data.q}%` : null;
      const baseQuery = `
        WITH customer_orders AS (
          SELECT
            COALESCE(
              user_id::text,
              'Guest-' || COALESCE(
                NULLIF(BTRIM(SPLIT_PART(shipping_address, ',', 1)), ''),
                LEFT(id::text, 8)
              )
            ) AS user_id,
            CASE
              WHEN BTRIM(SPLIT_PART(shipping_address, E'\\n', 1)) ~ '^[^0-9]'
              THEN BTRIM(SPLIT_PART(shipping_address, E'\\n', 1))
              ELSE ''
            END AS name,
            user_id IS NULL AS is_guest,
            total_amount,
            created_at
          FROM public.orders
          WHERE trashed_at IS NULL
        ),
        customers AS (
          SELECT
            user_id,
            MAX(name) FILTER (WHERE name <> '') AS name,
            BOOL_OR(is_guest) AS is_guest,
            COUNT(*)::int AS total_orders,
            COALESCE(SUM(total_amount), 0)::numeric AS ltv,
            MAX(created_at) AS last_order
          FROM customer_orders
          GROUP BY user_id
        )
      `;
      const items = await databasePool.query(
        `
          ${baseQuery}
          SELECT user_id, name, is_guest, total_orders, ltv, last_order,
                 COUNT(*) OVER()::int AS __total
          FROM customers
          WHERE ($1::text IS NULL OR user_id ILIKE $1 OR COALESCE(name, '') ILIKE $1)
          ORDER BY ltv DESC, last_order DESC, user_id ASC
          LIMIT $2 OFFSET $3
        `,
        [q, pageSize, offset],
      );
      const total = Number(items.rows[0]?.__total || 0);
      return {
        success: true as const,
        items: items.rows.map(({ __total: _total, ...item }) => item),
        total,
        page,
        pageSize,
        totalPages: Math.max(1, Math.ceil(total / pageSize)),
      };
    } catch (error) {
      logServerError("Admin customer pagination failed", error);
      return {
        success: false as const,
        error: safeClientError(error, "Customers could not be loaded."),
      };
    }
  });

export const getRecoveryStats = createServerFn({ method: "POST" })
  .validator((data: unknown) =>
    parseServerInput(z.object({ authToken: optionalAuthTokenSchema }).strict(), data),
  )
  .handler(async ({ data }) => {
    try {
      await authorizeAdmin(data.authToken, "admin-recovery-stats");
      return (await adminSummaryCache.getOrLoad(
        "recovery",
        async () => {
          const { rows } = await databasePool.query<{
            total_incomplete: string;
            total_recovered: string;
            recovered_revenue: string;
            lost_revenue: string;
          }>(`
            SELECT
              COUNT(*)::text AS total_incomplete,
              COUNT(*) FILTER (WHERE status = 'recovered')::text AS total_recovered,
              COALESCE(SUM(cart_total) FILTER (WHERE status = 'recovered'), 0)::text
                AS recovered_revenue,
              COALESCE(SUM(cart_total) FILTER (WHERE status <> 'recovered'), 0)::text
                AS lost_revenue
            FROM public.incomplete_orders
          `);
          const stats = rows[0];
          return {
            success: true as const,
            stats: {
              totalIncomplete: Number(stats?.total_incomplete || 0),
              totalRecovered: Number(stats?.total_recovered || 0),
              recoveredRevenue: Number(stats?.recovered_revenue || 0),
              lostRevenue: Number(stats?.lost_revenue || 0),
            },
          };
        },
        ["admin-summary", "recovery"],
      )) as {
        success: true;
        stats: {
          totalIncomplete: number;
          totalRecovered: number;
          recoveredRevenue: number;
          lostRevenue: number;
        };
      };
    } catch (error) {
      logServerError("Recovery stats query failed", error);
      return {
        success: false as const,
        error: safeClientError(error, "Recovery statistics could not be loaded."),
      };
    }
  });

export const saveAdminCategory = createServerFn({ method: "POST" })
  .validator((data: unknown) => parseServerInput(categorySchema, data))
  .handler(async ({ data }) => {
    try {
      await authorizeAdmin(data.authToken, "admin-category-save");
      const values = [data.name, data.slug, data.imageUrl, data.isActive];
      const result = data.id
        ? await databasePool.query(
            `UPDATE public.categories SET name=$1, slug=$2, image_url=$3, is_active=$4,
                    updated_at=CURRENT_TIMESTAMP WHERE id=$5 RETURNING id`,
            [...values, data.id],
          )
        : await databasePool.query(
            `INSERT INTO public.categories (name, slug, image_url, is_active)
             VALUES ($1,$2,$3,$4) RETURNING id`,
            values,
          );
      if (result.rowCount !== 1) throw new Error("Category was not found.");
      invalidateCatalogCache(["catalog", "categories"]);
      return { success: true as const, id: String(result.rows[0].id) };
    } catch (error) {
      logServerError("Admin category save failed", error);
      return {
        success: false as const,
        error: safeClientError(error, "Category could not be saved."),
      };
    }
  });

export const saveAdminCoupon = createServerFn({ method: "POST" })
  .validator((data: unknown) => parseServerInput(couponSchema, data))
  .handler(async ({ data }) => {
    try {
      await authorizeAdmin(data.authToken, "admin-coupon-save");
      const values = [
        data.code,
        data.type,
        data.value,
        data.minimumSpend,
        data.usageLimit,
        data.isActive,
      ];
      const result = data.id
        ? await databasePool.query(
            `UPDATE public.coupons SET code=$1, type=$2, value=$3, minimum_spend=$4,
                    usage_limit=$5, is_active=$6, updated_at=CURRENT_TIMESTAMP
             WHERE id=$7 RETURNING id`,
            [...values, data.id],
          )
        : await databasePool.query(
            `INSERT INTO public.coupons (code, type, value, minimum_spend, usage_limit, is_active)
             VALUES ($1,$2,$3,$4,$5,$6) RETURNING id`,
            values,
          );
      if (result.rowCount !== 1) throw new Error("Coupon was not found.");
      return { success: true as const, id: String(result.rows[0].id) };
    } catch (error) {
      logServerError("Admin coupon save failed", error);
      return {
        success: false as const,
        error: safeClientError(error, "Coupon could not be saved."),
      };
    }
  });

export const saveAdminDeliveryZone = createServerFn({ method: "POST" })
  .validator((data: unknown) => parseServerInput(deliveryZoneSchema, data))
  .handler(async ({ data }) => {
    try {
      await authorizeAdmin(data.authToken, "admin-delivery-save");
      const values = [data.zoneName, data.charge, data.estimatedDays, data.isActive];
      const result = data.id
        ? await databasePool.query(
            `UPDATE public.delivery_zones SET zone_name=$1, charge=$2, estimated_days=$3,
                    is_active=$4, updated_at=CURRENT_TIMESTAMP WHERE id=$5 RETURNING id`,
            [...values, data.id],
          )
        : await databasePool.query(
            `INSERT INTO public.delivery_zones (zone_name, charge, estimated_days, is_active)
             VALUES ($1,$2,$3,$4) RETURNING id`,
            values,
          );
      if (result.rowCount !== 1) throw new Error("Delivery zone was not found.");
      invalidateCatalogCache(["delivery-zones"]);
      return { success: true as const, id: String(result.rows[0].id) };
    } catch (error) {
      logServerError("Admin delivery zone save failed", error);
      return {
        success: false as const,
        error: safeClientError(error, "Delivery zone could not be saved."),
      };
    }
  });

export const saveAdminProduct = createServerFn({ method: "POST" })
  .validator((data: unknown) => parseServerInput(productSchema, data))
  .handler(async ({ data }) => {
    try {
      const admin = await authorizeAdmin(data.authToken, "admin-product-save");
      const primaryImage =
        [...data.images].sort(
          (a, b) => Number(b.isPrimary) - Number(a.isPrimary) || a.order - b.order,
        )[0]?.url || null;
      const values = [
        data.name,
        data.category,
        data.price,
        data.stock,
        JSON.stringify(data.images),
        primaryImage,
        data.badge || null,
        data.description || null,
        data.isActive,
      ];
      const result = data.id
        ? await databasePool.query(
            `UPDATE public.products SET name=$1, category=$2, price=$3, stock=$4,
                    images=$5::jsonb, image_url=$6, badge=$7, description=$8, is_active=$9,
                    updated_at=CURRENT_TIMESTAMP WHERE id=$10 RETURNING id`,
            [...values, data.id],
          )
        : await databasePool.query(
            `INSERT INTO public.products
               (name, category, price, stock, images, image_url, badge, description, is_active, user_id)
             VALUES ($1,$2,$3,$4,$5::jsonb,$6,$7,$8,$9,$10) RETURNING id`,
            [...values, admin.id],
          );
      if (result.rowCount !== 1) throw new Error("Product was not found.");
      const id = String(result.rows[0].id);
      invalidateCatalogCache(["catalog", `product:${id}`]);
      invalidateAdminSummaryCache(["admin-summary", "dashboard"]);
      return { success: true as const, id };
    } catch (error) {
      logServerError("Admin product save failed", error);
      return {
        success: false as const,
        error: safeClientError(error, "Product could not be saved."),
      };
    }
  });

export const deleteAdminResource = createServerFn({ method: "POST" })
  .validator((data: unknown) => parseServerInput(adminDeleteSchema, data))
  .handler(async ({ data }) => {
    try {
      await authorizeAdmin(data.authToken, `admin-delete-${data.resource}`);
      const table = data.resource;
      const result = await databasePool.query(`DELETE FROM public.${table} WHERE id = $1`, [
        data.id,
      ]);
      if (result.rowCount !== 1) throw new Error("Record was not found.");
      if (table === "products") invalidateCatalogCache(["catalog", `product:${data.id}`]);
      if (table === "products") invalidateAdminSummaryCache(["admin-summary", "dashboard"]);
      if (table === "categories") invalidateCatalogCache(["catalog", "categories"]);
      if (table === "delivery_zones") invalidateCatalogCache(["delivery-zones"]);
      return { success: true as const };
    } catch (error) {
      logServerError("Admin resource deletion failed", error, { resource: data.resource });
      return {
        success: false as const,
        error: safeClientError(error, "Record could not be deleted."),
      };
    }
  });
