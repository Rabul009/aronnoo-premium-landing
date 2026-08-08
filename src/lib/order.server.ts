import { createServerFn } from "@tanstack/react-start";
import crypto from "node:crypto";
import type { PoolClient as Client } from "pg";
import { z } from "zod";
import { databasePool } from "./database.server";
import { invalidateAdminSummaryCache } from "./admin-data.server";
import {
  assertFiniteMoney,
  assertPositiveInteger,
  logServerError,
  optionalAuthTokenSchema,
  parseServerInput,
  plainTextSchema,
  publicError,
  safeClientError,
  validateBoundedString,
  validateEmail,
  validateUuid,
} from "./validation.server";
import {
  assertTrustedRequestOrigin,
  authorizeAdminRequest,
  checkRateLimit,
  getRequestIdentity,
  getRequestUser,
} from "./security.server";

interface OrderItemProduct {
  id: string;
  [key: string]: unknown;
}

interface OrderItem {
  product: OrderItemProduct;
  quantity: number;
  [key: string]: unknown;
}

export type CheckoutAddressInput = {
  fullName: string;
  phone: string;
  address: string;
  orderNote?: string;
};

type CheckoutInput = {
  authToken?: string;
  items: OrderItem[];
  totalAmount: number;
  shippingAddress: CheckoutAddressInput;
  paymentMethod: "Cash on Delivery";
  deliveryZoneId: string;
  checkoutKey: string;
  couponCode?: string;
  incompleteOrderId?: string;
  incompleteOrderToken?: string;
};

type CheckoutQuoteInput = {
  authToken?: string;
  items: OrderItem[];
  deliveryZoneId: string;
  couponCode?: string;
};

type IncompleteOrderInput = {
  id?: string;
  clientToken?: string;
  authToken?: string;
  customerName?: string;
  customerEmail?: string;
  customerPhone?: string;
  items?: unknown;
  shippingAddress?: Partial<CheckoutAddressInput>;
  deliveryZoneId?: string;
  completeness?: number;
};

type RecoveryInput = {
  authToken?: string;
  incompleteOrderId: string;
  shippingAddress: CheckoutAddressInput;
  deliveryZoneId: string;
};

type NormalizedItem = {
  productId: string;
  quantity: number;
};

export type CheckoutQuote = {
  lines: Array<{
    productId: string;
    name: string;
    quantity: number;
    unitPriceCents: number;
    lineTotalCents: number;
    imageUrl: string | null;
  }>;
  subtotalCents: number;
  discountCents: number;
  shippingCents: number;
  totalCents: number;
  currency: "BDT";
  coupon: { code: string } | null;
  quoteHash: string;
};

type SafeOrder = {
  id: string;
  total_amount: number;
  status: string;
  payment_method: string;
  shipping_cost: number;
  discount_amount: number;
  coupon_code: string | null;
  tracking: {
    eventId: string;
    orderId: string;
    currency: "BDT";
    value: number;
    numItems: number;
    contentIds: string[];
    contents: Array<{ id: string; quantity: number; itemPrice: number }>;
  };
};

type LockedIncompleteOrder = {
  id: string;
  user_id: string | null;
  client_token_hash: string | null;
  items: unknown;
  status: string;
  recovered_order_id: string | null;
};

const orderItemSchema = z
  .object({
    product: z.object({ id: z.string().uuid() }).strict(),
    quantity: z.coerce.number().int().min(1).max(99),
  })
  .strict();
const checkoutAddressSchema = z
  .object({
    fullName: plainTextSchema(2, 160),
    phone: plainTextSchema(7, 24),
    address: plainTextSchema(5, 1_000),
    orderNote: plainTextSchema(0, 500).optional(),
  })
  .strict();
const partialCheckoutAddressSchema = checkoutAddressSchema.partial();
const quoteCheckoutSchema = z
  .object({
    authToken: optionalAuthTokenSchema,
    items: z.array(orderItemSchema).min(1).max(100),
    deliveryZoneId: z.string().uuid(),
    couponCode: plainTextSchema(1, 64).optional(),
  })
  .strict();
const createOrderSchema = quoteCheckoutSchema
  .extend({
    totalAmount: z.coerce.number().finite().min(0).max(100_000_000),
    shippingAddress: checkoutAddressSchema,
    paymentMethod: z.literal("Cash on Delivery"),
    checkoutKey: z.string().uuid(),
    incompleteOrderId: z.string().uuid().optional(),
    incompleteOrderToken: z
      .string()
      .regex(/^[a-f0-9]{64}$/i)
      .optional(),
  })
  .strict();
const incompleteOrderSchema = z
  .object({
    id: z.string().uuid().optional(),
    clientToken: z
      .string()
      .regex(/^[a-f0-9]{64}$/i)
      .optional(),
    authToken: optionalAuthTokenSchema,
    customerName: plainTextSchema(1, 160).optional(),
    customerEmail: z.string().max(254).optional(),
    customerPhone: plainTextSchema(1, 24).optional(),
    items: z.array(orderItemSchema).max(100).optional(),
    shippingAddress: partialCheckoutAddressSchema.optional(),
    deliveryZoneId: z.string().uuid().optional(),
    completeness: z.coerce.number().int().min(0).max(100).optional(),
  })
  .strict();
const recoverySchema = z
  .object({
    authToken: optionalAuthTokenSchema,
    incompleteOrderId: z.string().uuid(),
    shippingAddress: checkoutAddressSchema,
    deliveryZoneId: z.string().uuid(),
  })
  .strict();

async function createPgClient() {
  return databasePool.connect();
}

function hashValue(value: string) {
  return crypto.createHash("sha256").update(value).digest("hex");
}

function hashClientToken(token: string) {
  if (!/^[a-f0-9]{64}$/i.test(token)) {
    throw publicError("Incomplete order token is invalid.");
  }
  return hashValue(token);
}

function newClientToken() {
  return crypto.randomBytes(32).toString("hex");
}

function normalizeCheckoutKey(value: unknown) {
  const key = validateBoundedString(value, "Checkout key", 16, 128);
  if (!/^[A-Za-z0-9_-]+$/.test(key)) {
    throw publicError("Checkout key is invalid.");
  }
  return key;
}

function normalizeBangladeshPhone(value: unknown) {
  let phone = validateBoundedString(value, "Phone number", 10, 24).replace(/[^\d+]/g, "");
  if (phone.startsWith("+880")) phone = `0${phone.slice(4)}`;
  else if (phone.startsWith("880")) phone = `0${phone.slice(3)}`;
  if (!/^01[3-9]\d{8}$/.test(phone)) {
    throw publicError("Enter a valid Bangladesh mobile number.");
  }
  return phone;
}

function normalizeShippingAddress(input: CheckoutAddressInput) {
  const fullName = validateBoundedString(input?.fullName, "Full name", 2, 100);
  const phone = normalizeBangladeshPhone(input?.phone);
  const address = validateBoundedString(input?.address, "Shipping address", 10, 500);
  const orderNote = input?.orderNote
    ? validateBoundedString(input.orderNote, "Order note", 1, 500)
    : "";

  return {
    fullName,
    phone,
    address,
    orderNote,
    serialized: `Name: ${fullName}\nPhone: ${phone}\nAddress: ${address}\nNote: ${orderNote}`,
  };
}

function normalizePartialShippingAddress(input?: Partial<CheckoutAddressInput>) {
  if (!input) return null;
  const fields = {
    fullName: input.fullName ? validateBoundedString(input.fullName, "Full name", 1, 100) : "",
    phone: input.phone ? validateBoundedString(input.phone, "Phone number", 1, 24) : "",
    address: input.address ? validateBoundedString(input.address, "Shipping address", 1, 500) : "",
    orderNote: input.orderNote ? validateBoundedString(input.orderNote, "Order note", 1, 500) : "",
  };
  if (!Object.values(fields).some(Boolean)) return null;
  return `Name: ${fields.fullName}\nPhone: ${fields.phone}\nAddress: ${fields.address}\nNote: ${fields.orderNote}`;
}

function normalizeCheckoutItems(value: unknown): NormalizedItem[] {
  if (!Array.isArray(value) || value.length === 0 || value.length > 50) {
    throw publicError("Cart is empty or too large.");
  }

  const merged = new Map<string, number>();
  for (const rawItem of value as OrderItem[]) {
    const productId = validateUuid(rawItem?.product?.id, "Product");
    const quantity = assertPositiveInteger(rawItem?.quantity, "Quantity", 99);
    const combinedQuantity = (merged.get(productId) || 0) + quantity;
    if (combinedQuantity > 99) {
      throw publicError("Cart contains too many units of one product.");
    }
    merged.set(productId, combinedQuantity);
  }

  return [...merged.entries()]
    .map(([productId, quantity]) => ({ productId, quantity }))
    .sort((a, b) => a.productId.localeCompare(b.productId));
}

function toCents(value: unknown, label: string) {
  return Math.round(assertFiniteMoney(value, label) * 100);
}

function fromCents(value: number) {
  return Number((value / 100).toFixed(2));
}

function safeOrder(row: Record<string, unknown>): SafeOrder {
  const orderItems = Array.isArray(row.items) ? (row.items as OrderItem[]) : [];
  const contents = orderItems.flatMap((item) => {
    const id = typeof item?.product?.id === "string" ? item.product.id : "";
    const quantity = Number(item?.quantity);
    const itemPrice = Number(item?.product?.price);
    return id && Number.isInteger(quantity) && quantity > 0 && Number.isFinite(itemPrice)
      ? [{ id, quantity, itemPrice }]
      : [];
  });
  const id = String(row.id);
  return {
    id,
    total_amount: Number(row.total_amount),
    status: String(row.status || "processing"),
    payment_method: String(row.payment_method || "Cash on Delivery"),
    shipping_cost: Number(row.shipping_cost || 0),
    discount_amount: Number(row.discount_amount || 0),
    coupon_code: row.coupon_code ? String(row.coupon_code) : null,
    tracking: {
      eventId: id,
      orderId: id,
      currency: "BDT",
      value: Number(row.total_amount),
      numItems: contents.reduce((total, item) => total + item.quantity, 0),
      contentIds: contents.map((item) => item.id),
      contents,
    },
  };
}

async function getOrderById(client: Client, orderId: string) {
  const { rows } = await client.query(
    `SELECT id, items, total_amount, status, payment_method, shipping_cost, discount_amount, coupon_code
     FROM public.orders WHERE id = $1`,
    [orderId],
  );
  return rows[0] ? safeOrder(rows[0]) : null;
}

async function getOrderByCheckoutHash(client: Client, checkoutKeyHash: string) {
  const { rows } = await client.query(
    `SELECT id, items, total_amount, status, payment_method, shipping_cost, discount_amount, coupon_code
     FROM public.orders WHERE checkout_key_hash = $1`,
    [checkoutKeyHash],
  );
  return rows[0] ? safeOrder(rows[0]) : null;
}

async function lockDeliveryZone(client: Client, deliveryZoneId: string) {
  validateUuid(deliveryZoneId, "Delivery zone");
  const { rows } = await client.query(
    `SELECT id, zone_name AS name, charge
     FROM public.delivery_zones
     WHERE id = $1 AND is_active = true
     FOR SHARE`,
    [deliveryZoneId],
  );
  if (!rows[0]) throw publicError("The selected delivery zone is unavailable.");
  return {
    id: String(rows[0].id),
    name: String(rows[0].name),
    chargeCents: toCents(rows[0].charge, "Delivery charge"),
  };
}

async function lockProducts(client: Client, items: NormalizedItem[]) {
  const productIds = items.map((item) => item.productId);
  const { rows } = await client.query(
    `SELECT id, stock, price, name, image_url, images, category, is_active
     FROM public.products
     WHERE id = ANY($1::uuid[])
     ORDER BY id
     FOR UPDATE`,
    [productIds],
  );
  if (rows.length !== productIds.length) {
    throw publicError("A cart item is no longer available.");
  }

  const byId = new Map(rows.map((row) => [String(row.id), row]));
  let subtotalCents = 0;
  const snapshots: Array<Record<string, unknown>> = [];

  for (const item of items) {
    const product = byId.get(item.productId);
    if (!product || product.is_active !== true) {
      throw publicError("A cart item is no longer available.");
    }
    if (!Number.isInteger(Number(product.stock)) || Number(product.stock) < item.quantity) {
      throw publicError(`${String(product.name)} does not have enough stock.`);
    }

    const priceCents = toCents(product.price, "Product price");
    subtotalCents += priceCents * item.quantity;
    snapshots.push({
      product: {
        id: String(product.id),
        name: String(product.name),
        price: fromCents(priceCents),
        image_url: product.image_url || null,
        images: Array.isArray(product.images) ? product.images : [],
        category: product.category || null,
      },
      quantity: item.quantity,
    });
  }

  return { rowsById: byId, subtotalCents, snapshots };
}

async function lockCoupon(client: Client, couponCode: string | undefined, subtotalCents: number) {
  if (!couponCode?.trim()) {
    return { couponId: null, normalizedCode: null, discountCents: 0 };
  }

  const normalizedInput = validateBoundedString(couponCode, "Coupon code", 1, 64);
  const { rows } = await client.query(
    `SELECT id, code, type, value, minimum_spend, usage_limit, used_count, valid_until
     FROM public.coupons
     WHERE lower(code) = lower($1) AND is_active = true
     FOR UPDATE`,
    [normalizedInput],
  );
  const coupon = rows[0];
  if (!coupon) throw publicError("Coupon is invalid or inactive.");
  if (coupon.valid_until && new Date(coupon.valid_until).getTime() <= Date.now()) {
    throw publicError("Coupon has expired.");
  }
  if (coupon.usage_limit !== null && Number(coupon.used_count) >= Number(coupon.usage_limit)) {
    throw publicError("Coupon usage limit has been reached.");
  }

  const minimumSpendCents = toCents(coupon.minimum_spend || 0, "Minimum spend");
  if (subtotalCents < minimumSpendCents) {
    throw publicError(`Minimum spend of BDT ${fromCents(minimumSpendCents)} is required.`);
  }

  const couponValue = assertFiniteMoney(coupon.value, "Coupon value");
  const discountCents = Math.min(
    subtotalCents,
    coupon.type === "percentage"
      ? Math.round((subtotalCents * couponValue) / 100)
      : Math.round(couponValue * 100),
  );

  return {
    couponId: String(coupon.id),
    normalizedCode: String(coupon.code),
    discountCents,
  };
}

function buildCheckoutQuote(
  items: NormalizedItem[],
  snapshots: Array<Record<string, unknown>>,
  subtotalCents: number,
  shippingCents: number,
  discountCents: number,
  couponCode: string | null,
): CheckoutQuote {
  const quantityById = new Map(items.map((item) => [item.productId, item.quantity]));
  const lines = snapshots.map((snapshot) => {
    const product = snapshot.product as Record<string, unknown>;
    const productId = String(product.id);
    const quantity = quantityById.get(productId) || Number(snapshot.quantity);
    const unitPriceCents = toCents(product.price, "Product price");
    return {
      productId,
      name: String(product.name),
      quantity,
      unitPriceCents,
      lineTotalCents: unitPriceCents * quantity,
      imageUrl: product.image_url ? String(product.image_url) : null,
    };
  });
  const totalCents = subtotalCents - discountCents + shippingCents;
  const quoteHash = hashValue(
    JSON.stringify({
      lines: lines.map(({ productId, quantity, unitPriceCents }) => ({
        productId,
        quantity,
        unitPriceCents,
      })),
      subtotalCents,
      discountCents,
      shippingCents,
      totalCents,
      couponCode,
      currency: "BDT",
    }),
  );

  return {
    lines,
    subtotalCents,
    discountCents,
    shippingCents,
    totalCents,
    currency: "BDT",
    coupon: couponCode ? { code: couponCode } : null,
    quoteHash,
  };
}

async function decrementStock(client: Client, items: NormalizedItem[]) {
  const payload = JSON.stringify(
    items.map((item) => ({ product_id: item.productId, quantity: item.quantity })),
  );
  const { rows } = await client.query<{ updated_count: string }>(
    `WITH requested AS (
       SELECT product_id, quantity
       FROM jsonb_to_recordset($1::jsonb) AS row(product_id uuid, quantity integer)
     ), updated AS (
       UPDATE public.products AS product
       SET stock = product.stock - requested.quantity,
           updated_at = CURRENT_TIMESTAMP
       FROM requested
       WHERE product.id = requested.product_id
         AND product.stock >= requested.quantity
       RETURNING product.id
     )
     SELECT count(*)::text AS updated_count FROM updated`,
    [payload],
  );
  if (Number(rows[0]?.updated_count || 0) !== items.length) {
    throw publicError("Product stock changed. Review your cart and try again.");
  }
}

async function lockIncompleteOrder(client: Client, incompleteOrderId: string) {
  validateUuid(incompleteOrderId, "Incomplete order");
  const { rows } = await client.query<LockedIncompleteOrder>(
    `SELECT id, user_id, client_token_hash, items, status, recovered_order_id
     FROM public.incomplete_orders
     WHERE id = $1
     FOR UPDATE`,
    [incompleteOrderId],
  );
  if (!rows[0]) throw publicError("Incomplete order was not found.");
  return rows[0];
}

function assertIncompleteOwnership(
  row: LockedIncompleteOrder,
  userId: string | null,
  clientToken?: string,
) {
  if (userId && row.user_id === userId) return;
  if (clientToken && row.client_token_hash === hashClientToken(clientToken)) return;
  throw publicError("Incomplete order access was denied.");
}

async function insertValidatedOrder(args: {
  client: Client;
  userId: string | null;
  items: NormalizedItem[];
  shippingAddress: string;
  deliveryZoneId: string;
  checkoutKeyHash: string;
  couponCode?: string;
  expectedTotal?: number;
  guestTrackingTokenHash?: string | null;
}) {
  const { client } = args;
  const zone = await lockDeliveryZone(client, args.deliveryZoneId);
  const products = await lockProducts(client, args.items);
  const coupon = await lockCoupon(client, args.couponCode, products.subtotalCents);
  const totalCents = products.subtotalCents - coupon.discountCents + zone.chargeCents;

  if (
    args.expectedTotal !== undefined &&
    toCents(args.expectedTotal, "Order total") !== totalCents
  ) {
    throw publicError("Order total changed. Review the updated total and try again.");
  }

  const { rows } = await client.query(
    `INSERT INTO public.orders (
       user_id, items, total_amount, shipping_address, payment_method, status,
       checkout_key_hash, delivery_zone_id, shipping_cost, discount_amount, coupon_code,
       guest_tracking_token_hash
     ) VALUES ($1, $2::jsonb, $3, $4, 'Cash on Delivery', 'processing', $5, $6, $7, $8, $9, $10)
     RETURNING id, items, total_amount, status, payment_method, shipping_cost, discount_amount, coupon_code`,
    [
      args.userId,
      JSON.stringify(products.snapshots),
      fromCents(totalCents),
      args.shippingAddress,
      args.checkoutKeyHash,
      zone.id,
      fromCents(zone.chargeCents),
      fromCents(coupon.discountCents),
      coupon.normalizedCode,
      args.guestTrackingTokenHash || null,
    ],
  );

  await decrementStock(client, args.items);
  if (coupon.couponId) {
    await client.query(
      `UPDATE public.coupons
       SET used_count = COALESCE(used_count, 0) + 1, updated_at = CURRENT_TIMESTAMP
       WHERE id = $1`,
      [coupon.couponId],
    );
  }

  return safeOrder(rows[0]);
}

async function createIncompleteSnapshot(client: Client, itemsValue: unknown) {
  const items = normalizeCheckoutItems(itemsValue);
  const ids = items.map((item) => item.productId);
  const { rows } = await client.query(
    `SELECT id, name, price, image_url, is_active
     FROM public.products
     WHERE id = ANY($1::uuid[])
     ORDER BY id`,
    [ids],
  );
  if (rows.length !== ids.length) throw publicError("A cart item is no longer available.");

  const byId = new Map(rows.map((row) => [String(row.id), row]));
  let cartTotalCents = 0;
  const snapshots = items.map((item) => {
    const product = byId.get(item.productId);
    if (!product || product.is_active !== true) {
      throw publicError("A cart item is no longer available.");
    }
    const priceCents = toCents(product.price, "Product price");
    cartTotalCents += priceCents * item.quantity;
    return {
      product: {
        id: String(product.id),
        name: String(product.name),
        price: fromCents(priceCents),
        image_url: product.image_url || null,
        is_active: product.is_active === true,
      },
      quantity: item.quantity,
    };
  });

  return { snapshots, cartTotal: fromCents(cartTotalCents) };
}

export const quoteCheckout = createServerFn({ method: "POST" })
  .validator((data: unknown) => parseServerInput(quoteCheckoutSchema, data) as CheckoutQuoteInput)
  .handler(async ({ data }) => {
    let client: Client | null = null;
    try {
      await assertTrustedRequestOrigin();
      const user = await getRequestUser(data.authToken);
      await checkRateLimit(getRequestIdentity("checkout-quote", user?.id), 60, 60_000);
      const items = normalizeCheckoutItems(data.items);

      client = await createPgClient();
      await client.query("BEGIN");
      const zone = await lockDeliveryZone(client, data.deliveryZoneId);
      const products = await lockProducts(client, items);
      const coupon = await lockCoupon(client, data.couponCode, products.subtotalCents);
      const quote = buildCheckoutQuote(
        items,
        products.snapshots,
        products.subtotalCents,
        zone.chargeCents,
        coupon.discountCents,
        coupon.normalizedCode,
      );
      await client.query("COMMIT");
      return { success: true as const, quote };
    } catch (error: unknown) {
      if (client) await client.query("ROLLBACK").catch(() => undefined);
      logServerError("Checkout quote failed", error);
      return {
        success: false as const,
        error: safeClientError(error, "Checkout total could not be calculated."),
      };
    } finally {
      client?.release();
    }
  });

export const createOrder = createServerFn({ method: "POST" })
  .validator((data: unknown) => parseServerInput(createOrderSchema, data) as CheckoutInput)
  .handler(async ({ data }) => {
    let client: Client | null = null;
    try {
      await assertTrustedRequestOrigin();
      const user = await getRequestUser(data.authToken);
      await checkRateLimit(getRequestIdentity("checkout-create", user?.id), 10, 60_000);

      if (data.paymentMethod !== "Cash on Delivery") {
        throw publicError("Unsupported payment method.");
      }
      const items = normalizeCheckoutItems(data.items);
      const address = normalizeShippingAddress(data.shippingAddress);
      const checkoutKey = normalizeCheckoutKey(data.checkoutKey);
      const checkoutKeyHash = hashValue(`checkout:${checkoutKey}`);
      const guestTrackingToken = user ? null : hashValue(`guest-track:${checkoutKey}`);
      const guestTrackingTokenHash = guestTrackingToken
        ? hashClientToken(guestTrackingToken)
        : null;

      client = await createPgClient();
      await client.query("BEGIN");
      await client.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", [
        checkoutKeyHash,
      ]);

      const existingOrder = await getOrderByCheckoutHash(client, checkoutKeyHash);
      if (existingOrder) {
        await client.query("COMMIT");
        return {
          success: true as const,
          order: existingOrder,
          duplicate: true as const,
          guestTrackingToken,
        };
      }

      let incompleteOrder: LockedIncompleteOrder | null = null;
      if (data.incompleteOrderId) {
        incompleteOrder = await lockIncompleteOrder(client, data.incompleteOrderId);
        assertIncompleteOwnership(incompleteOrder, user?.id || null, data.incompleteOrderToken);
        if (incompleteOrder.recovered_order_id || incompleteOrder.status === "recovered") {
          throw publicError("This saved checkout is stale. Refresh the quote and try again.");
        }
        if (incompleteOrder.status !== "incomplete") {
          throw publicError("This incomplete order can no longer be checked out.");
        }
      }

      const order = await insertValidatedOrder({
        client,
        userId: user?.id || null,
        items,
        shippingAddress: address.serialized,
        deliveryZoneId: data.deliveryZoneId,
        checkoutKeyHash,
        couponCode: data.couponCode,
        expectedTotal: data.totalAmount,
        guestTrackingTokenHash,
      });

      if (incompleteOrder) {
        const update = await client.query(
          `UPDATE public.incomplete_orders
           SET status = 'recovered', recovered_order_id = $1, user_id = COALESCE($2, user_id),
               updated_at = CURRENT_TIMESTAMP
           WHERE id = $3 AND status = 'incomplete' AND recovered_order_id IS NULL`,
          [order.id, user?.id || null, incompleteOrder.id],
        );
        if (update.rowCount !== 1) throw publicError("This checkout was already recovered.");
      }

      await client.query("COMMIT");
      invalidateAdminSummaryCache();
      return {
        success: true as const,
        order,
        duplicate: false as const,
        guestTrackingToken,
      };
    } catch (error: unknown) {
      if (client) await client.query("ROLLBACK").catch(() => undefined);
      logServerError("Order creation failed", error);
      return {
        success: false as const,
        error: safeClientError(error, "Order could not be placed. Please try again."),
        code:
          error instanceof Error && error.message.toLowerCase().includes("saved checkout is stale")
            ? ("STALE_DRAFT" as const)
            : undefined,
      };
    } finally {
      client?.release();
    }
  });

export const upsertIncompleteOrder = createServerFn({ method: "POST" })
  .validator(
    (data: unknown) => parseServerInput(incompleteOrderSchema, data) as IncompleteOrderInput,
  )
  .handler(async ({ data }) => {
    let client: Client | null = null;
    try {
      await assertTrustedRequestOrigin();
      const user = await getRequestUser(data.authToken);
      await checkRateLimit(getRequestIdentity("incomplete-order", user?.id), 60, 60_000);
      client = await createPgClient();

      const snapshot = await createIncompleteSnapshot(client, data.items);
      const customerName = data.customerName
        ? validateBoundedString(data.customerName, "Customer name", 1, 160)
        : null;
      const customerEmail = data.customerEmail ? validateEmail(data.customerEmail) : null;
      const customerPhone = data.customerPhone
        ? validateBoundedString(data.customerPhone, "Customer phone", 1, 24)
        : null;
      const shippingAddress = normalizePartialShippingAddress(data.shippingAddress);
      const deliveryZoneId = data.deliveryZoneId
        ? validateUuid(data.deliveryZoneId, "Delivery zone")
        : null;
      const completeness = Math.max(0, Math.min(100, Number(data.completeness) || 0));

      if (deliveryZoneId) {
        const zone = await client.query(
          "SELECT id FROM public.delivery_zones WHERE id = $1 AND is_active = true",
          [deliveryZoneId],
        );
        if (!zone.rows[0]) throw publicError("The selected delivery zone is unavailable.");
      }

      if (data.id) {
        const incompleteOrderId = validateUuid(data.id, "Incomplete order");
        if (!user?.id && !data.clientToken) {
          throw publicError("Incomplete order token is required.");
        }
        const tokenHash = data.clientToken ? hashClientToken(data.clientToken) : null;
        const { rows } = await client.query(
          `UPDATE public.incomplete_orders
           SET customer_name = $1, customer_email = $2, customer_phone = $3,
               items = $4::jsonb, cart_total = $5, status = 'incomplete', completeness = $6,
               user_id = COALESCE($7, user_id), shipping_address = $8,
               delivery_zone_id = $9, updated_at = CURRENT_TIMESTAMP
           WHERE id = $10
             AND ((user_id = $11 AND $11 IS NOT NULL)
               OR (client_token_hash = $12 AND $12 IS NOT NULL))
             AND status = 'incomplete' AND recovered_order_id IS NULL
           RETURNING id, user_id, customer_name, customer_email, customer_phone, items,
                     cart_total, status, completeness, shipping_address, delivery_zone_id,
                     recovered_order_id, created_at, updated_at`,
          [
            customerName,
            customerEmail,
            customerPhone,
            JSON.stringify(snapshot.snapshots),
            snapshot.cartTotal,
            completeness,
            user?.id || null,
            shippingAddress,
            deliveryZoneId,
            incompleteOrderId,
            user?.id || null,
            tokenHash,
          ],
        );
        if (!rows[0]) throw publicError("Incomplete order could not be updated.");
        return { success: true as const, incompleteOrder: rows[0], clientToken: data.clientToken };
      }

      const clientToken = user?.id ? null : newClientToken();
      const clientTokenHash = clientToken ? hashClientToken(clientToken) : null;
      const { rows } = await client.query(
        `INSERT INTO public.incomplete_orders (
           user_id, client_token_hash, customer_name, customer_email, customer_phone,
           items, cart_total, status, completeness, shipping_address, delivery_zone_id
         ) VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7, 'incomplete', $8, $9, $10)
         RETURNING id, user_id, customer_name, customer_email, customer_phone, items,
                   cart_total, status, completeness, shipping_address, delivery_zone_id,
                   recovered_order_id, created_at, updated_at`,
        [
          user?.id || null,
          clientTokenHash,
          customerName,
          customerEmail,
          customerPhone,
          JSON.stringify(snapshot.snapshots),
          snapshot.cartTotal,
          completeness,
          shippingAddress,
          deliveryZoneId,
        ],
      );
      return { success: true as const, incompleteOrder: rows[0], clientToken };
    } catch (error: unknown) {
      logServerError("Upsert incomplete order failed", error);
      return {
        success: false as const,
        error: safeClientError(error, "Incomplete order could not be saved."),
      };
    } finally {
      client?.release();
    }
  });

export const recoverIncompleteOrder = createServerFn({ method: "POST" })
  .validator((data: unknown) => parseServerInput(recoverySchema, data) as RecoveryInput)
  .handler(async ({ data }) => {
    let client: Client | null = null;
    try {
      const admin = await authorizeAdminRequest("recover-order", data.authToken, 20, 60_000);
      const incompleteOrderId = validateUuid(data.incompleteOrderId, "Incomplete order");
      const address = normalizeShippingAddress(data.shippingAddress);
      const checkoutKeyHash = hashValue(`recovery:${incompleteOrderId}`);

      client = await createPgClient();
      await client.query("BEGIN");
      await client.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", [
        checkoutKeyHash,
      ]);

      const existingOrder = await getOrderByCheckoutHash(client, checkoutKeyHash);
      if (existingOrder) {
        await client.query("COMMIT");
        return { success: true as const, order: existingOrder, duplicate: true as const };
      }

      const incompleteOrder = await lockIncompleteOrder(client, incompleteOrderId);
      if (incompleteOrder.recovered_order_id || incompleteOrder.status === "recovered") {
        const recoveredOrder = incompleteOrder.recovered_order_id
          ? await getOrderById(client, incompleteOrder.recovered_order_id)
          : null;
        if (!recoveredOrder) throw publicError("This checkout has already been recovered.");
        await client.query("COMMIT");
        return { success: true as const, order: recoveredOrder, duplicate: true as const };
      }
      if (incompleteOrder.status !== "incomplete") {
        throw publicError("This incomplete order cannot be recovered.");
      }

      const items = normalizeCheckoutItems(incompleteOrder.items);
      const order = await insertValidatedOrder({
        client,
        userId: incompleteOrder.user_id,
        items,
        shippingAddress: address.serialized,
        deliveryZoneId: data.deliveryZoneId,
        checkoutKeyHash,
      });

      const update = await client.query(
        `UPDATE public.incomplete_orders
         SET status = 'recovered', recovered_order_id = $1, shipping_address = $2,
             delivery_zone_id = $3, updated_at = CURRENT_TIMESTAMP
         WHERE id = $4 AND status = 'incomplete' AND recovered_order_id IS NULL`,
        [order.id, address.serialized, data.deliveryZoneId, incompleteOrderId],
      );
      if (update.rowCount !== 1) throw publicError("This checkout was already recovered.");

      await client.query("COMMIT");
      invalidateAdminSummaryCache();
      return { success: true as const, order, duplicate: false as const };
    } catch (error: unknown) {
      if (client) await client.query("ROLLBACK").catch(() => undefined);
      logServerError("Incomplete order recovery failed", error, {
        incompleteOrderId: data.incompleteOrderId,
      });
      return {
        success: false as const,
        error: safeClientError(error, "Incomplete order could not be recovered."),
      };
    } finally {
      client?.release();
    }
  });
