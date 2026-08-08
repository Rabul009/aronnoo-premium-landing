import { createServerFn } from "@tanstack/react-start";
import type { PoolClient as Client } from "pg";
import { z } from "zod";
import { databasePool } from "./database.server";
import {
  logServerError,
  optionalAuthTokenSchema,
  parseServerInput,
  plainTextSchema,
  publicError,
  safeClientError,
  validateUuid,
} from "./validation.server";
import {
  assertTrustedRequestOrigin,
  checkRateLimit,
  getRequestIdentity,
  getRequestUser,
} from "./security.server";

const accountAuthSchema = z.object({ authToken: optionalAuthTokenSchema }).strict();
const accountOrderSchema = accountAuthSchema.extend({ reference: z.string().uuid() }).strict();
const verifiedReviewSchema = accountAuthSchema
  .extend({
    orderId: z.string().uuid(),
    productId: z.string().uuid(),
    rating: z.coerce.number().int().min(1).max(5),
    body: plainTextSchema(10, 1_000),
  })
  .strict();
const returnRequestSchema = accountAuthSchema
  .extend({ orderId: z.string().uuid(), reason: plainTextSchema(10, 1_000) })
  .strict();

type AccountAuthInput = z.infer<typeof accountAuthSchema>;
type AccountOrderInput = z.infer<typeof accountOrderSchema>;
type VerifiedReviewInput = z.infer<typeof verifiedReviewSchema>;
type ReturnRequestInput = z.infer<typeof returnRequestSchema>;

export type AccountOrderItem = {
  productId: string;
  name: string;
  quantity: number;
  unitPrice: number;
  imageUrl: string | null;
};

export type AccountOrder = {
  reference: string;
  status: string;
  createdAt: string;
  updatedAt: string;
  total: number;
  shippingCost: number;
  discount: number;
  paymentMethod: string;
  trackingId: string | null;
  courierStatus: string;
  items: AccountOrderItem[];
  returnRequest: { status: string; requestedAt: string } | null;
};

async function createPgClient() {
  return databasePool.connect();
}

async function requireAccountUser(authToken?: string) {
  const user = await getRequestUser(authToken);
  if (!user) throw publicError("Please sign in to access your account.");
  return user;
}

function storedOrderItems(value: unknown): AccountOrderItem[] {
  if (!Array.isArray(value)) return [];
  const items: AccountOrderItem[] = [];
  for (const rawItem of value) {
    if (!rawItem || typeof rawItem !== "object") continue;
    const record = rawItem as Record<string, unknown>;
    const product = record.product;
    if (!product || typeof product !== "object") continue;
    const productRecord = product as Record<string, unknown>;
    const productId = String(productRecord.id || "");
    const quantity = Number(record.quantity);
    const unitPrice = Number(productRecord.price);
    try {
      validateUuid(productId, "Stored product");
    } catch {
      continue;
    }
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 99) continue;
    items.push({
      productId,
      name: String(productRecord.name || "Product"),
      quantity,
      unitPrice: Number.isFinite(unitPrice) && unitPrice >= 0 ? unitPrice : 0,
      imageUrl:
        typeof productRecord.image_url === "string" && productRecord.image_url
          ? productRecord.image_url
          : null,
    });
  }
  return items;
}

function safeOrder(row: Record<string, unknown>): AccountOrder {
  const returnStatus = row.return_status;
  const returnRequestedAt = row.return_requested_at;
  return {
    reference: String(row.id),
    status: String(row.status || "pending"),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
    total: Number(row.total_amount),
    shippingCost: Number(row.shipping_cost || 0),
    discount: Number(row.discount_amount || 0),
    paymentMethod: String(row.payment_method || "Cash on Delivery"),
    trackingId: row.tracking_id ? String(row.tracking_id) : null,
    courierStatus: String(row.courier_status || "not_requested"),
    items: storedOrderItems(row.items),
    returnRequest:
      returnStatus && returnRequestedAt
        ? { status: String(returnStatus), requestedAt: String(returnRequestedAt) }
        : null,
  };
}

const ACCOUNT_ORDER_SELECT = `
  SELECT order_row.id, order_row.items, order_row.total_amount, order_row.status,
         order_row.tracking_id, order_row.payment_method, order_row.created_at,
         order_row.updated_at, order_row.shipping_cost, order_row.discount_amount,
         order_row.courier_status,
         return_row.status AS return_status,
         return_row.requested_at AS return_requested_at
  FROM public.orders AS order_row
  LEFT JOIN LATERAL (
    SELECT status, requested_at
    FROM public.return_requests
    WHERE order_id = order_row.id
    ORDER BY requested_at DESC
    LIMIT 1
  ) AS return_row ON true`;

export const listAccountOrders = createServerFn({ method: "POST" })
  .validator((data: unknown) => parseServerInput(accountAuthSchema, data) as AccountAuthInput)
  .handler(async ({ data }) => {
    let client: Client | null = null;
    try {
      await assertTrustedRequestOrigin();
      const user = await requireAccountUser(data.authToken);
      await checkRateLimit(getRequestIdentity("account-orders", user.id), 60, 60_000);
      client = await createPgClient();
      const { rows } = await client.query(
        `${ACCOUNT_ORDER_SELECT}
         WHERE order_row.user_id = $1 AND order_row.trashed_at IS NULL
         ORDER BY order_row.created_at DESC
         LIMIT 100`,
        [user.id],
      );
      return { success: true as const, orders: rows.map((row) => safeOrder(row)) };
    } catch (error) {
      logServerError("Account order listing failed", error);
      return {
        success: false as const,
        error: safeClientError(error, "Your orders could not be loaded."),
      };
    } finally {
      client?.release();
    }
  });

export const getAccountOrder = createServerFn({ method: "POST" })
  .validator((data: unknown) => parseServerInput(accountOrderSchema, data) as AccountOrderInput)
  .handler(async ({ data }) => {
    let client: Client | null = null;
    try {
      await assertTrustedRequestOrigin();
      const user = await requireAccountUser(data.authToken);
      await checkRateLimit(getRequestIdentity("account-order", user.id), 60, 60_000);
      client = await createPgClient();
      const { rows } = await client.query(
        `${ACCOUNT_ORDER_SELECT}
         WHERE order_row.id = $1 AND order_row.user_id = $2 AND order_row.trashed_at IS NULL
         LIMIT 1`,
        [data.reference, user.id],
      );
      if (!rows[0]) throw publicError("Order was not found.");
      const reviewRows = await client.query<{ product_id: string }>(
        `SELECT product_id FROM public.reviews WHERE order_id = $1 AND user_id = $2`,
        [data.reference, user.id],
      );
      const settings = await client.query<{
        return_policy_enabled: boolean;
        return_window_days: number | null;
      }>(
        `SELECT return_policy_enabled, return_window_days
         FROM public.store_settings ORDER BY updated_at DESC NULLS LAST LIMIT 1`,
      );
      return {
        success: true as const,
        order: safeOrder(rows[0]),
        reviewedProductIds: reviewRows.rows.map((row) => String(row.product_id)),
        returnPolicy: {
          enabled: settings.rows[0]?.return_policy_enabled === true,
          windowDays: settings.rows[0]?.return_window_days ?? null,
        },
      };
    } catch (error) {
      logServerError("Account order lookup failed", error);
      return {
        success: false as const,
        error: safeClientError(error, "This order could not be loaded."),
      };
    } finally {
      client?.release();
    }
  });

export const submitVerifiedReview = createServerFn({ method: "POST" })
  .validator((data: unknown) => parseServerInput(verifiedReviewSchema, data) as VerifiedReviewInput)
  .handler(async ({ data }) => {
    let client: Client | null = null;
    try {
      await assertTrustedRequestOrigin();
      const user = await requireAccountUser(data.authToken);
      await checkRateLimit(getRequestIdentity("account-review", user.id), 10, 60_000);
      client = await createPgClient();
      await client.query("BEGIN");
      const { rows } = await client.query<{ items: unknown; status: string }>(
        `SELECT items, status FROM public.orders
         WHERE id = $1 AND user_id = $2 AND trashed_at IS NULL
         FOR UPDATE`,
        [data.orderId, user.id],
      );
      const order = rows[0];
      if (!order) throw publicError("Order was not found.");
      if (order.status !== "delivered") {
        throw publicError("A review can be submitted after this order is delivered.");
      }
      if (!storedOrderItems(order.items).some((item) => item.productId === data.productId)) {
        throw publicError("This product is not part of the selected order.");
      }
      const result = await client.query(
        `INSERT INTO public.reviews
           (product_id, user_id, rating, comment, order_id, verified_purchase)
         VALUES ($1, $2, $3, $4, $5, true)
         ON CONFLICT (order_id, product_id) WHERE order_id IS NOT NULL DO NOTHING
         RETURNING id`,
        [data.productId, user.id, data.rating, data.body, data.orderId],
      );
      if (result.rowCount !== 1) throw publicError("You already reviewed this product.");
      await client.query("COMMIT");
      return { success: true as const };
    } catch (error) {
      if (client) await client.query("ROLLBACK").catch(() => undefined);
      logServerError("Verified review submission failed", error);
      return {
        success: false as const,
        error: safeClientError(error, "Your review could not be submitted."),
      };
    } finally {
      client?.release();
    }
  });

export const requestReturn = createServerFn({ method: "POST" })
  .validator((data: unknown) => parseServerInput(returnRequestSchema, data) as ReturnRequestInput)
  .handler(async ({ data }) => {
    let client: Client | null = null;
    try {
      await assertTrustedRequestOrigin();
      const user = await requireAccountUser(data.authToken);
      await checkRateLimit(getRequestIdentity("account-return", user.id), 5, 60_000);
      client = await createPgClient();
      await client.query("BEGIN");
      const { rows } = await client.query<{ status: string; delivered_at: string }>(
        `SELECT order_row.status,
                COALESCE(
                  (SELECT MAX(history.created_at)
                   FROM public.order_status_history AS history
                   WHERE history.order_id = order_row.id AND history.to_status = 'delivered'),
                  order_row.updated_at
                )::text AS delivered_at
         FROM public.orders AS order_row
         WHERE order_row.id = $1 AND order_row.user_id = $2 AND order_row.trashed_at IS NULL
         FOR UPDATE`,
        [data.orderId, user.id],
      );
      const order = rows[0];
      if (!order) throw publicError("Order was not found.");
      if (order.status !== "delivered") {
        throw publicError("Only delivered orders can be considered for return.");
      }
      const settings = await client.query<{
        return_policy_enabled: boolean;
        return_window_days: number | null;
      }>(
        `SELECT return_policy_enabled, return_window_days
         FROM public.store_settings ORDER BY updated_at DESC NULLS LAST LIMIT 1`,
      );
      const policy = settings.rows[0];
      if (!policy?.return_policy_enabled || !policy.return_window_days) {
        throw publicError("Returns are not currently configured for this store.");
      }
      const deadline =
        new Date(order.delivered_at).getTime() + policy.return_window_days * 86_400_000;
      if (!Number.isFinite(deadline) || Date.now() > deadline) {
        throw publicError("This order is outside the configured return window.");
      }
      const result = await client.query(
        `INSERT INTO public.return_requests (order_id, user_id, reason)
         VALUES ($1, $2, $3)
         ON CONFLICT (order_id) WHERE status IN ('requested', 'approved') DO NOTHING
         RETURNING id, status`,
        [data.orderId, user.id, data.reason],
      );
      if (result.rowCount !== 1) throw publicError("A return request is already active.");
      await client.query(
        `INSERT INTO public.order_status_history
           (order_id, from_status, to_status, changed_by, note)
         VALUES ($1, 'delivered', 'delivered', $2, 'Customer requested a return')`,
        [data.orderId, user.id],
      );
      await client.query("COMMIT");
      return { success: true as const, request: result.rows[0] as { id: string; status: string } };
    } catch (error) {
      if (client) await client.query("ROLLBACK").catch(() => undefined);
      logServerError("Return request failed", error);
      return {
        success: false as const,
        error: safeClientError(error, "Your return request could not be submitted."),
      };
    } finally {
      client?.release();
    }
  });
