import { createServerFn } from "@tanstack/react-start";
import { insforge } from "./insforge";

interface OrderItemProduct {
  id: string;
  name: string;
  [key: string]: unknown;
}

interface OrderItem {
  product: OrderItemProduct;
  quantity: number;
  [key: string]: unknown;
}

export const createOrder = createServerFn({ method: "POST" })
  .validator(
    (d: {
      userId?: string;
      items: OrderItem[];
      totalAmount: number;
      shippingAddress: string;
      paymentMethod: string;
      couponCode?: string;
      shippingCost?: number;
      incompleteOrderId?: string;
    }) => d,
  )
  .handler(async ({ data }) => {
    let connectionString =
      process.env.DATABASE_URL ||
      process.env.DB_URL ||
      (process.env.VITE_SUPABASE_URL
        ? process.env.VITE_SUPABASE_URL.replace("https://", "postgres://postgres.").replace(
            ".supabase.co",
            ":6543/postgres",
          )
        : undefined);

    if (!connectionString) {
      try {
        const dotenv = await import("dotenv");
        dotenv.config();
        connectionString = process.env.DATABASE_URL || process.env.DB_URL;
      } catch (e) {
        // Ignored
      }
    }

    if (!connectionString) {
      throw new Error("Missing database connection string");
    }

    // Use dynamic import for pg to avoid client bundle crash
    let pg;
    try {
      pg = (await import("pg")).default;
    } catch (e) {
      pg = await import("pg");
    }

    const client = new pg.Client({
      connectionString,
    });

    try {
      await client.connect();
      await client.query("BEGIN");

      // 1. Sort items by product.id to prevent parallel transaction deadlocks
      const sortedItems = [...data.items].sort((a, b) => a.product.id.localeCompare(b.product.id));

      // 2. Validate all item quantities are positive integers
      for (const item of sortedItems) {
        if (!Number.isInteger(item.quantity) || item.quantity <= 0) {
          throw new Error(`Invalid quantity for product ${item.product.name || item.product.id}`);
        }
      }

      // 3. Fetch fresh product details (price, stock, active status) with FOR UPDATE lock
      let subtotal = 0;
      for (const item of sortedItems) {
        const { rows } = await client.query(
          "SELECT stock, price, name, is_active FROM products WHERE id = $1 FOR UPDATE",
          [item.product.id],
        );

        if (rows.length === 0) {
          throw new Error(`Product not found: ${item.product.name || item.product.id}`);
        }

        const dbProduct = rows[0];
        if (!dbProduct.is_active) {
          throw new Error(`Product ${dbProduct.name} is inactive`);
        }

        if (dbProduct.stock < item.quantity) {
          throw new Error(`Not enough stock for ${dbProduct.name}`);
        }

        // Deduct stock
        await client.query(
          "UPDATE products SET stock = stock - $1 WHERE id = $2",
          [item.quantity, item.product.id]
        );

        const dbPrice = Number(dbProduct.price);
        subtotal += dbPrice * item.quantity;
      }

      // 4. Handle optional Coupon Code validation and calculation
      let discount = 0;
      if (data.couponCode) {
        const { rows: couponRows } = await client.query(
          "SELECT id, type, value, minimum_spend, usage_limit, used_count, valid_until FROM coupons WHERE code = $1 AND is_active = true FOR UPDATE",
          [data.couponCode],
        );

        if (couponRows.length === 0) {
          throw new Error("Coupon is invalid or inactive");
        }

        const coupon = couponRows[0];

        // check valid_until (not expired)
        if (coupon.valid_until && new Date(coupon.valid_until).getTime() < Date.now()) {
          throw new Error("Coupon has expired");
        }

        // check usage_limit (used_count < usage_limit)
        if (coupon.usage_limit !== null && coupon.used_count >= coupon.usage_limit) {
          throw new Error("Coupon usage limit reached");
        }

        // verify minimum_spend against calculated subtotal
        const minSpend = coupon.minimum_spend ? Number(coupon.minimum_spend) : 0;
        if (subtotal < minSpend) {
          throw new Error(`Minimum spend of ${minSpend} not met for this coupon`);
        }

        // compute discount based on type (percentage or fixed value)
        const couponValue = Number(coupon.value);
        if (coupon.type === "percentage") {
          discount = subtotal * (couponValue / 100);
        } else {
          discount = couponValue;
        }

        // Ensure discount does not exceed subtotal
        if (discount > subtotal) {
          discount = subtotal;
        }

        // increment coupon used_count in the DB
        await client.query(
          "UPDATE coupons SET used_count = used_count + 1, updated_at = CURRENT_TIMESTAMP WHERE id = $1",
          [coupon.id],
        );
      }

      // 5. Recompute the expected total
      const shippingCost = data.shippingCost !== undefined ? Number(data.shippingCost) : 0;
      const expectedTotal = subtotal - discount + shippingCost;

      // Compare to totalAmount passed from client handling float precision
      const totalDiff = Math.abs(expectedTotal - data.totalAmount);
      if (totalDiff > 0.01) {
        throw new Error(
          `Order total mismatch: expected ${expectedTotal.toFixed(2)}, got ${data.totalAmount.toFixed(2)}`,
        );
      }

      // 6. Create the order
      const orderResult = await client.query(
        `INSERT INTO orders (user_id, items, total_amount, shipping_address, payment_method, status) 
       VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
        [
          data.userId || null,
          JSON.stringify(sortedItems),
          expectedTotal,
          data.shippingAddress,
          data.paymentMethod,
          "processing",
        ],
      );

      const orderData = orderResult.rows[0];

      // 7. Update incomplete order status if passed
      if (data.incompleteOrderId) {
        await client.query(
          `UPDATE incomplete_orders 
           SET status = 'recovered', recovered_order_id = $1, updated_at = CURRENT_TIMESTAMP 
           WHERE id = $2`,
          [orderData.id, data.incompleteOrderId],
        );
      }

      await client.query("COMMIT");

      return { success: true, order: orderData };
    } catch (err: unknown) {
      await client.query("ROLLBACK");
      console.error("Order creation failed", err);
      return { success: false, error: err instanceof Error ? err.message : String(err) };
    } finally {
      await client.end();
    }
  });

export const upsertIncompleteOrder = createServerFn({ method: "POST" })
  .validator(
    (d: {
      id?: string;
      userId?: string;
      customerName?: string;
      customerEmail?: string;
      customerPhone?: string;
      items?: unknown;
      cartTotal?: number;
      status?: string;
      completeness?: number;
    }) => d,
  )
  .handler(async ({ data }) => {
    let connectionString =
      process.env.DATABASE_URL ||
      process.env.DB_URL ||
      (process.env.VITE_SUPABASE_URL
        ? process.env.VITE_SUPABASE_URL.replace("https://", "postgres://postgres.").replace(
            ".supabase.co",
            ":6543/postgres",
          )
        : undefined);

    if (!connectionString) {
      try {
        const dotenv = await import("dotenv");
        dotenv.config();
        connectionString = process.env.DATABASE_URL || process.env.DB_URL;
      } catch (e) {
        // Ignored
      }
    }

    if (!connectionString) {
      throw new Error("Missing database connection string");
    }

    let pg;
    try {
      pg = (await import("pg")).default;
    } catch (e) {
      pg = await import("pg");
    }

    const client = new pg.Client({
      connectionString,
    });

    try {
      await client.connect();

      let query;
      let params;

      if (data.id) {
        query = `
          INSERT INTO incomplete_orders (id, user_id, customer_name, customer_email, customer_phone, items, cart_total, status, completeness, updated_at)
          VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, CURRENT_TIMESTAMP)
          ON CONFLICT (id) DO UPDATE SET
            user_id = EXCLUDED.user_id,
            customer_name = EXCLUDED.customer_name,
            customer_email = EXCLUDED.customer_email,
            customer_phone = EXCLUDED.customer_phone,
            items = EXCLUDED.items,
            cart_total = EXCLUDED.cart_total,
            status = EXCLUDED.status,
            completeness = EXCLUDED.completeness,
            updated_at = CURRENT_TIMESTAMP
          RETURNING *;
        `;
        params = [
          data.id,
          data.userId || null,
          data.customerName || null,
          data.customerEmail || null,
          data.customerPhone || null,
          data.items ? JSON.stringify(data.items) : null,
          data.cartTotal !== undefined ? data.cartTotal : null,
          data.status || "incomplete",
          data.completeness !== undefined ? data.completeness : 0,
        ];
      } else {
        query = `
          INSERT INTO incomplete_orders (user_id, customer_name, customer_email, customer_phone, items, cart_total, status, completeness)
          VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
          RETURNING *;
        `;
        params = [
          data.userId || null,
          data.customerName || null,
          data.customerEmail || null,
          data.customerPhone || null,
          data.items ? JSON.stringify(data.items) : null,
          data.cartTotal !== undefined ? data.cartTotal : null,
          data.status || "incomplete",
          data.completeness !== undefined ? data.completeness : 0,
        ];
      }

      const { rows } = await client.query(query, params);
      return { success: true, incompleteOrder: rows[0] };
    } catch (err: unknown) {
      console.error("Upsert incomplete order failed", err);
      return { success: false, error: err instanceof Error ? err.message : String(err) };
    } finally {
      await client.end();
    }
  });
