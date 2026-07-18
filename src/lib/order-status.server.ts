import { createServerFn } from "@tanstack/react-start";
import crypto from "node:crypto";
import type { Client } from "pg";
import { getDatabaseUrl } from "./env.server";
import { CourierError, createSteadfastConsignment } from "./courier.server";
import {
  assertAdmin,
  assertTrustedRequestOrigin,
  checkRateLimit,
  getRequestIdentity,
  logServerError,
  publicError,
  safeClientError,
  validateUuid,
} from "./security.server";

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
  const pg = (await import("pg")).default;
  const client = new pg.Client({ connectionString: await getDatabaseUrl() });
  await client.connect();
  return client;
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
    const record = item as { product?: { id?: unknown }; quantity?: unknown };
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
  for (const item of normalizedOrderItems(order.items)) {
    await client.query(
      `UPDATE public.products
       SET stock = stock + $1, updated_at = CURRENT_TIMESTAMP
       WHERE id = $2`,
      [item.quantity, item.productId],
    );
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
    await client.end();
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
    await client.end();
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
    await claimClient.end();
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
    throw error;
  } finally {
    await finalizeClient.end();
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
  .validator((d: { authToken?: string; orderId: string; status: string }) => d)
  .handler(async ({ data }) => {
    try {
      await assertTrustedRequestOrigin();
      const admin = await assertAdmin(data.authToken);
      await checkRateLimit(getRequestIdentity("order-status", admin.token), 120, 60_000);
      const order = await updateOrderStatusTransaction(data.orderId, data.status, admin.id);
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

export const retryCourierConsignment = createServerFn({ method: "POST" })
  .validator((d: { authToken?: string; orderId: string }) => d)
  .handler(async ({ data }) => {
    try {
      await assertTrustedRequestOrigin();
      const admin = await assertAdmin(data.authToken);
      await checkRateLimit(getRequestIdentity("courier-retry", admin.token), 60, 60_000);
      const order = await createCourierOutsideTransaction(data.orderId, admin.id, true);
      return { success: true as const, order };
    } catch (error) {
      logServerError("Courier retry failed", error, { orderId: data.orderId });
      return {
        success: false as const,
        error: safeClientError(error, "Courier retry could not be completed."),
      };
    }
  });
