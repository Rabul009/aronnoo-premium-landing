import { createServerFn } from "@tanstack/react-start";
import crypto from "node:crypto";
import type { PoolClient as Client } from "pg";
import { z } from "zod";
import { databasePool } from "./database.server";
import { invalidateAdminSummaryCache } from "./admin-data.server";
import {
  CourierError,
  createSteadfastConsignment,
  lookupSteadfastConsignmentByInvoice,
} from "./courier.server";
import {
  logServerError,
  optionalAuthTokenSchema,
  parseServerInput,
  publicError,
  safeClientError,
  validateUuid,
} from "./validation.server";
import { authorizeAdminRequest } from "./security.server";

const VALID_STATUSES = new Set([
  "pending",
  "processing",
  "shipped",
  "delivered",
  "return_requested",
  "returned",
  "cancelled",
]);

const ALLOWED_TRANSITIONS: Record<string, Set<string>> = {
  pending: new Set(["pending", "processing", "cancelled"]),
  processing: new Set(["processing", "pending", "shipped", "cancelled"]),
  shipped: new Set(["shipped", "delivered", "return_requested"]),
  return_requested: new Set(["return_requested", "shipped", "returned"]),
  delivered: new Set(["delivered"]),
  returned: new Set(["returned"]),
  cancelled: new Set(["cancelled"]),
};

const orderStatusSchema = z
  .object({
    authToken: optionalAuthTokenSchema,
    orderId: z.string().uuid(),
    status: z.enum([
      "pending",
      "processing",
      "shipped",
      "delivered",
      "return_requested",
      "returned",
      "cancelled",
    ]),
  })
  .strict();
const courierOrderSchema = z
  .object({ authToken: optionalAuthTokenSchema, orderId: z.string().uuid() })
  .strict();
const bulkOrderStatusSchema = z
  .object({
    authToken: optionalAuthTokenSchema,
    orderIds: z.array(z.string().uuid()).min(1).max(50),
    status: orderStatusSchema.shape.status,
  })
  .strict();

type OrderRow = {
  id: string;
  user_id: string | null;
  items: unknown;
  total_amount: string | number;
  shipping_address: string | null;
  payment_status: string | null;
  tracking_id: string | null;
  status: string | null;
  coupon_code: string | null;
  inventory_released_at: string | null;
  coupon_released_at: string | null;
  courier_status: string;
  courier_attempt_id: string | null;
};

async function createPgClient() {
  return databasePool.connect();
}

async function lockOrder(client: Client, orderId: string) {
  const { rows } = await client.query<OrderRow>(
    `SELECT id, user_id, items, total_amount, shipping_address, payment_status,
            tracking_id, status, coupon_code, inventory_released_at,
            coupon_released_at, courier_status, courier_attempt_id
     FROM public.orders
     WHERE id = $1
     FOR UPDATE`,
    [orderId],
  );
  if (!rows[0]) throw publicError("Order was not found.");
  return rows[0];
}

function assertTransition(order: OrderRow, nextStatus: string) {
  if (!VALID_STATUSES.has(nextStatus)) throw publicError("Invalid order status.");
  const currentStatus = order.status || "pending";
  if (!ALLOWED_TRANSITIONS[currentStatus]?.has(nextStatus)) {
    throw publicError(`Order cannot move from ${currentStatus} to ${nextStatus}.`);
  }
  return currentStatus;
}

function normalizedOrderItems(value: unknown) {
  if (!Array.isArray(value)) throw new Error("Stored order items are invalid.");
  return value.map((item) => {
    const record = item as { product?: { id?: string | null }; quantity?: unknown };
    const productId = validateUuid(record.product?.id, "Stored product");
    const quantity = Number(record.quantity);
    if (!Number.isInteger(quantity) || quantity <= 0 || quantity > 99) {
      throw new Error("Stored order quantity is invalid.");
    }
    return { productId, quantity };
  });
}

async function releaseInventoryOnce(client: Client, order: OrderRow) {
  if (order.inventory_released_at) return;
  const items = normalizedOrderItems(order.items);
  const payload = JSON.stringify(
    items.map((item) => ({ product_id: item.productId, quantity: item.quantity })),
  );
  const { rows } = await client.query<{ updated_count: string }>(
    `WITH requested AS (
       SELECT product_id, quantity
       FROM jsonb_to_recordset($1::jsonb) AS row(product_id uuid, quantity integer)
     ), updated AS (
       UPDATE public.products AS product
       SET stock = product.stock + requested.quantity,
           updated_at = CURRENT_TIMESTAMP
       FROM requested
       WHERE product.id = requested.product_id
       RETURNING product.id
     )
     SELECT count(*)::text AS updated_count FROM updated`,
    [payload],
  );
  if (Number(rows[0]?.updated_count || 0) !== items.length) {
    throw new Error("Stored order inventory could not be restored completely.");
  }
  await client.query(
    `UPDATE public.orders
     SET inventory_released_at = CURRENT_TIMESTAMP
     WHERE id = $1 AND inventory_released_at IS NULL`,
    [order.id],
  );
}

async function releaseCouponOnce(client: Client, order: OrderRow) {
  if (!order.coupon_code || order.coupon_released_at) return;
  await client.query(
    `UPDATE public.coupons
     SET used_count = GREATEST(COALESCE(used_count, 0) - 1, 0),
         updated_at = CURRENT_TIMESTAMP
     WHERE lower(code) = lower($1)`,
    [order.coupon_code],
  );
  await client.query(
    `UPDATE public.orders
     SET coupon_released_at = CURRENT_TIMESTAMP
     WHERE id = $1 AND coupon_released_at IS NULL`,
    [order.id],
  );
}

async function recordTransition(
  client: Client,
  orderId: string,
  fromStatus: string,
  toStatus: string,
  adminId: string,
  note?: string,
) {
  if (fromStatus === toStatus) return;
  await client.query(
    `INSERT INTO public.order_status_history
       (order_id, from_status, to_status, changed_by, note)
     VALUES ($1, $2, $3, $4, $5)`,
    [orderId, fromStatus, toStatus, adminId, note || null],
  );
}

async function updateLocalStatus(orderId: string, status: string, adminId: string) {
  const client = await createPgClient();
  try {
    await client.query("BEGIN");
    const order = await lockOrder(client, orderId);
    const currentStatus = assertTransition(order, status);

    if (status === "cancelled" && currentStatus !== "cancelled") {
      await releaseInventoryOnce(client, order);
      await releaseCouponOnce(client, order);
    } else if (status === "returned" && currentStatus !== "returned") {
      await releaseInventoryOnce(client, order);
    }

    const { rows } = await client.query(
      `UPDATE public.orders
       SET status = $1, updated_at = CURRENT_TIMESTAMP
       WHERE id = $2
       RETURNING id, status, tracking_id, courier_status`,
      [status, orderId],
    );
    await recordTransition(client, orderId, currentStatus, status, adminId);
    await client.query("COMMIT");
    return rows[0] as {
      id: string;
      status: string;
      tracking_id: string | null;
      courier_status: string;
    };
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}

async function markCourierFailure(orderId: string, attemptId: string, error: unknown) {
  const client = await createPgClient();
  try {
    const ambiguous = error instanceof CourierError && error.ambiguous;
    await client.query(
      `UPDATE public.orders
       SET courier_status = $1, courier_error = $2,
           courier_updated_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP
       WHERE id = $3 AND courier_attempt_id = $4`,
      [
        ambiguous ? "reconcile_required" : "failed",
        error instanceof Error ? error.message.slice(0, 500) : "Courier request failed.",
        orderId,
        attemptId,
      ],
    );
  } finally {
    client.release();
  }
}

async function createCourierOutsideTransaction(
  orderId: string,
  adminId: string,
  retryFailed: boolean,
) {
  validateUuid(orderId, "Order");
  const claimClient = await createPgClient();
  let order: OrderRow;
  const attemptId = crypto.randomUUID();

  try {
    await claimClient.query("BEGIN");
    order = await lockOrder(claimClient, orderId);
    const currentStatus = assertTransition(order, "shipped");

    if (order.tracking_id) {
      const { rows } = await claimClient.query(
        `UPDATE public.orders
         SET status = 'shipped', courier_status = 'created', updated_at = CURRENT_TIMESTAMP
         WHERE id = $1
         RETURNING id, status, tracking_id, courier_status`,
        [orderId],
      );
      await recordTransition(claimClient, orderId, currentStatus, "shipped", adminId);
      await claimClient.query("COMMIT");
      return rows[0];
    }

    if (order.courier_status === "creating") {
      throw publicError("Courier creation is already in progress.");
    }
    if (order.courier_status === "reconcile_required") {
      throw publicError(
        "Courier response is ambiguous. Reconcile the invoice with Steadfast before retrying.",
      );
    }
    if (retryFailed && order.courier_status !== "failed") {
      throw publicError("Only a confirmed failed courier request can be retried.");
    }

    await claimClient.query(
      `UPDATE public.orders
       SET courier_status = 'creating', courier_attempt_id = $1, courier_error = NULL,
           courier_updated_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP
       WHERE id = $2`,
      [attemptId, orderId],
    );
    await claimClient.query("COMMIT");
  } catch (error) {
    await claimClient.query("ROLLBACK").catch(() => undefined);
    throw error;
  } finally {
    claimClient.release();
  }

  let consignment: Awaited<ReturnType<typeof createSteadfastConsignment>>;
  try {
    consignment = await createSteadfastConsignment({
      invoice: orderId,
      shippingAddress: order.shipping_address || "",
      codAmount: order.payment_status === "paid" ? 0 : Number(order.total_amount || 0),
    });
  } catch (error) {
    await markCourierFailure(orderId, attemptId, error);
    throw error;
  }

  const finalizeClient = await createPgClient();
  try {
    await finalizeClient.query("BEGIN");
    const current = await lockOrder(finalizeClient, orderId);
    if (current.courier_attempt_id !== attemptId) {
      throw new Error("Courier attempt changed before it could be finalized.");
    }
    const fromStatus = current.status || "processing";
    const { rows } = await finalizeClient.query(
      `UPDATE public.orders
       SET status = 'shipped', tracking_id = $1, courier_status = 'created',
           courier_consignment_id = $2, courier_error = NULL,
           courier_updated_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP
       WHERE id = $3 AND courier_attempt_id = $4
       RETURNING id, status, tracking_id, courier_status`,
      [consignment.tracking_code, String(consignment.consignment_id || ""), orderId, attemptId],
    );
    if (!rows[0]) throw new Error("Courier attempt could not be finalized.");
    await recordTransition(finalizeClient, orderId, fromStatus, "shipped", adminId);
    await finalizeClient.query("COMMIT");
    return rows[0];
  } catch (error) {
    await finalizeClient.query("ROLLBACK").catch(() => undefined);
    await markCourierFailure(
      orderId,
      attemptId,
      new CourierError(
        "Courier was created but local finalization failed; reconcile the invoice.",
        true,
      ),
    ).catch(() => undefined);
    throw publicError("Courier creation needs reconciliation before this order can be retried.");
  } finally {
    finalizeClient.release();
  }
}

async function reconcileCourierOrder(orderId: string, adminId: string) {
  validateUuid(orderId, "Order");
  const snapshotClient = await createPgClient();
  try {
    await snapshotClient.query("BEGIN");
    await lockOrder(snapshotClient, orderId);
    await snapshotClient.query("COMMIT");
  } catch (error) {
    await snapshotClient.query("ROLLBACK").catch(() => undefined);
    throw error;
  } finally {
    snapshotClient.release();
  }

  const lookup = await lookupSteadfastConsignmentByInvoice(orderId);
  if (!lookup.found) {
    const pendingClient = await createPgClient();
    try {
      await pendingClient.query(
        `UPDATE public.orders
         SET courier_status = 'reconcile_required',
             courier_error = 'No provider consignment was found yet; retry reconciliation before creation.',
             courier_updated_at = CURRENT_TIMESTAMP,
             updated_at = CURRENT_TIMESTAMP
         WHERE id = $1`,
        [orderId],
      );
    } finally {
      pendingClient.release();
    }
    throw publicError("No courier consignment was found yet. Retry reconciliation later.");
  }

  const finalizeClient = await createPgClient();
  try {
    await finalizeClient.query("BEGIN");
    const current = await lockOrder(finalizeClient, orderId);
    const fromStatus = current.status || "processing";
    const nextStatus =
      lookup.state === "delivered"
        ? "delivered"
        : lookup.state === "returned"
          ? "returned"
          : lookup.state === "cancelled"
            ? "return_requested"
            : lookup.state === "pending" || lookup.state === "shipped"
              ? "shipped"
              : fromStatus;

    if (nextStatus === "returned" && fromStatus !== "returned") {
      await releaseInventoryOnce(finalizeClient, current);
    }

    const { rows } = await finalizeClient.query(
      `UPDATE public.orders
       SET status = $1,
           tracking_id = COALESCE($2, tracking_id),
           courier_consignment_id = COALESCE($3, courier_consignment_id),
           courier_status = 'created', courier_error = NULL,
           courier_updated_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP
       WHERE id = $4
       RETURNING id, status, tracking_id, courier_status`,
      [nextStatus, lookup.trackingCode, lookup.consignmentId, orderId],
    );
    await recordTransition(
      finalizeClient,
      orderId,
      fromStatus,
      nextStatus,
      adminId,
      lookup.providerStatus ? `Courier status: ${lookup.providerStatus}` : undefined,
    );
    await finalizeClient.query("COMMIT");
    return rows[0] as {
      id: string;
      status: string;
      tracking_id: string | null;
      courier_status: string;
    };
  } catch (error) {
    await finalizeClient.query("ROLLBACK").catch(() => undefined);
    throw error;
  } finally {
    finalizeClient.release();
  }
}

async function updateOrderStatusTransaction(orderId: string, status: string, adminId: string) {
  validateUuid(orderId, "Order");
  if (status === "shipped") {
    return createCourierOutsideTransaction(orderId, adminId, false);
  }
  return updateLocalStatus(orderId, status, adminId);
}

export const updateOrderStatus = createServerFn({ method: "POST" })
  .validator((data: unknown) => parseServerInput(orderStatusSchema, data))
  .handler(async ({ data }) => {
    try {
      const admin = await authorizeAdminRequest("order-status", data.authToken, 120, 60_000);
      const order = await updateOrderStatusTransaction(data.orderId, data.status, admin.id);
      invalidateAdminSummaryCache();
      return { success: true as const, order };
    } catch (error) {
      logServerError("Order status update failed", error, {
        orderId: data.orderId,
        status: data.status,
      });
      return {
        success: false as const,
        error: safeClientError(error, "Order status could not be updated."),
      };
    }
  });

export const bulkUpdateOrderStatus = createServerFn({ method: "POST" })
  .validator((data: unknown) => parseServerInput(bulkOrderStatusSchema, data))
  .handler(async ({ data }) => {
    try {
      const admin = await authorizeAdminRequest("order-status-bulk", data.authToken, 20, 60_000);
      const orderIds = [...new Set(data.orderIds)];
      const succeeded: string[] = [];
      const failed: Array<{ id: string; reason: string }> = [];
      let cursor = 0;

      async function worker() {
        while (cursor < orderIds.length) {
          const index = cursor;
          cursor += 1;
          const id = orderIds[index];
          try {
            await updateOrderStatusTransaction(id, data.status, admin.id);
            succeeded.push(id);
          } catch (error) {
            failed.push({
              id,
              reason: safeClientError(error, "Order status could not be updated."),
            });
          }
        }
      }

      await Promise.all(Array.from({ length: Math.min(3, orderIds.length) }, () => worker()));
      if (succeeded.length > 0) invalidateAdminSummaryCache();
      return { success: true as const, succeeded, failed };
    } catch (error) {
      logServerError("Bulk order status update failed", error);
      return {
        success: false as const,
        error: safeClientError(error, "Orders could not be updated."),
      };
    }
  });

export const retryCourierConsignment = createServerFn({ method: "POST" })
  .validator((data: unknown) => parseServerInput(courierOrderSchema, data))
  .handler(async ({ data }) => {
    try {
      const admin = await authorizeAdminRequest("courier-retry", data.authToken, 60, 60_000);
      const order = await createCourierOutsideTransaction(data.orderId, admin.id, true);
      invalidateAdminSummaryCache(["admin-summary", "dashboard"]);
      return { success: true as const, order };
    } catch (error) {
      logServerError("Courier retry failed", error, { orderId: data.orderId });
      return {
        success: false as const,
        error: safeClientError(error, "Courier retry could not be completed."),
      };
    }
  });

export const reconcileCourierConsignment = createServerFn({ method: "POST" })
  .validator((data: unknown) => parseServerInput(courierOrderSchema, data))
  .handler(async ({ data }) => {
    try {
      const admin = await authorizeAdminRequest("courier-reconcile", data.authToken, 60, 60_000);
      const order = await reconcileCourierOrder(data.orderId, admin.id);
      invalidateAdminSummaryCache(["admin-summary", "dashboard"]);
      return { success: true as const, order };
    } catch (error) {
      logServerError("Courier reconciliation failed", error, { orderId: data.orderId });
      return {
        success: false as const,
        error: safeClientError(error, "Courier reconciliation could not be completed."),
      };
    }
  });
