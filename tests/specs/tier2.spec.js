import { createClient } from "@insforge/sdk";

function getGuestClient(context) {
  return createClient({ baseUrl: context.insforgeUrl, anonKey: context.insforgeAnonKey });
}

async function getAuthCustomer(context, dbClient) {
  const email = `cust_${Math.random().toString(36).substring(7)}@test.com`;
  const password = context.e2eTestPassword;
  const client = createClient({ baseUrl: context.insforgeUrl, anonKey: context.insforgeAnonKey });

  const { data, error } = await client.auth.signUp({ email, password });
  if (error) throw error;

  const userId = data.user.id;
  await dbClient.query("UPDATE auth.users SET email_verified = true WHERE id = $1", [userId]);

  const { error: signInErr } = await client.auth.signInWithPassword({ email, password });
  if (signInErr) throw signInErr;

  return { client, userId, email, password };
}

// Client-side cart logic helper for simulation
function createCart() {
  let items = [];
  return {
    getItems: () => items,
    addItem: (product, quantity = 1) => {
      if (quantity <= 0) {
        throw new Error("Quantity must be positive");
      }
      if (!Number.isInteger(quantity)) {
        throw new Error("Quantity must be an integer");
      }
      const existing = items.find((item) => item.product.id === product.id);
      if (existing) {
        const newQuantity = Math.min(existing.quantity + quantity, product.stock || Infinity);
        existing.quantity = newQuantity;
      } else {
        const initialQuantity = Math.min(quantity, product.stock || Infinity);
        items.push({ product, quantity: initialQuantity });
      }
    },
    updateQuantity: (productId, quantity) => {
      if (!Number.isInteger(quantity)) {
        throw new Error("Quantity must be an integer");
      }
      if (quantity === 0) {
        items = items.filter((item) => item.product.id !== productId);
        return;
      }
      if (quantity < 0) {
        throw new Error("Quantity cannot be negative");
      }
      const item = items.find((item) => item.product.id === productId);
      if (item) {
        const maxQty = item.product.stock || Infinity;
        item.quantity = Math.min(quantity, maxQty);
      }
    },
    removeItem: (productId) => {
      items = items.filter((item) => item.product.id !== productId);
    },
    totalAmount: () => {
      return (
        items.reduce((total, item) => {
          const itemPrice = Math.round(Number(item.product.price) * 100);
          return total + itemPrice * item.quantity;
        }, 0) / 100
      );
    },
  };
}

// Client/Server coupon logic helper for simulation
const applyCoupon = (coupon, subtotal) => {
  if (!coupon.is_active) throw new Error("Coupon is inactive");
  if (coupon.valid_until && new Date(coupon.valid_until) < new Date())
    throw new Error("Coupon is expired");
  if (coupon.usage_limit && coupon.used_count >= coupon.usage_limit)
    throw new Error("Coupon limit reached");
  if (subtotal < Number(coupon.minimum_spend)) throw new Error("Minimum spend not met");

  let discount = 0;
  if (coupon.type === "percentage") {
    discount = subtotal * (Number(coupon.value) / 100);
    if (discount > subtotal) discount = subtotal; // cap at 100%
  } else if (coupon.type === "fixed") {
    discount = Number(coupon.value);
  }
  return Math.max(0, subtotal - discount);
};

export default [
  // ==========================================
  // FEATURE 1: PRODUCT CATALOG & LISTINGS
  // ==========================================
  {
    metadata: {
      id: "TC-CATALOG-B01",
      name: "Zero product price check",
      feature: "Product Catalog & Listings",
      tier: 2,
    },
    async run(insforge, dbClient, context) {
      let insertError = null;
      try {
        await dbClient.query(`
          INSERT INTO products (name, price, stock, sku, user_id)
          VALUES ('Negative Price Product', -10.00, 10, 'NEG-PRICE-1', '85ee740e-032e-416f-b2cb-4b5b23366721')
        `);
      } catch (err) {
        insertError = err;
      }
      if (!insertError) {
        throw new Error("Database failed to block product insertion with negative price");
      }
    },
  },
  {
    metadata: {
      id: "TC-CATALOG-B02",
      name: "Negative stock check",
      feature: "Product Catalog & Listings",
      tier: 2,
    },
    async run(insforge, dbClient, context) {
      let insertError = null;
      try {
        await dbClient.query(`
          INSERT INTO products (name, price, stock, sku, user_id)
          VALUES ('Negative Stock Product', 10.00, -5, 'NEG-STOCK-1', '85ee740e-032e-416f-b2cb-4b5b23366721')
        `);
      } catch (err) {
        insertError = err;
      }
      if (!insertError) {
        throw new Error("Database failed to block product insertion with negative stock");
      }
    },
  },
  {
    metadata: {
      id: "TC-CATALOG-B03",
      name: "Out of stock product listing",
      feature: "Product Catalog & Listings",
      tier: 2,
    },
    async run(insforge, dbClient, context) {
      const insertRes = await dbClient.query(`
        INSERT INTO products (name, price, stock, is_active, sku, user_id)
        VALUES ('Out of Stock Product', 15.00, 0, true, 'OOS-123', '85ee740e-032e-416f-b2cb-4b5b23366721')
        RETURNING id;
      `);
      const prodId = insertRes.rows[0].id;
      try {
        const client = getGuestClient(context);
        const { data, error } = await client.database
          .from("products")
          .select("id, name, stock")
          .eq("id", prodId)
          .single();
        if (error) throw error;
        if (Number(data.stock) !== 0) {
          throw new Error(`Expected stock to be 0, got ${data.stock}`);
        }
      } finally {
        await dbClient.query("DELETE FROM products WHERE id = $1", [prodId]);
      }
    },
  },
  {
    metadata: {
      id: "TC-CATALOG-B04",
      name: "Promotion compare price boundary",
      feature: "Product Catalog & Listings",
      tier: 2,
    },
    async run(insforge, dbClient, context) {
      const insertRes = await dbClient.query(`
        INSERT INTO products (name, price, compare_price, stock, is_active, sku, user_id)
        VALUES ('Boundary Price Product', 50.00, 50.00, 10, true, 'BOUND-123', '85ee740e-032e-416f-b2cb-4b5b23366721')
        RETURNING id;
      `);
      const prodId = insertRes.rows[0].id;
      try {
        const client = getGuestClient(context);
        const { data: p, error } = await client.database
          .from("products")
          .select("id, price, compare_price")
          .eq("id", prodId)
          .single();
        if (error) throw error;
        const isPromo = p.compare_price && Number(p.compare_price) > Number(p.price);
        if (isPromo) {
          throw new Error("Compare price equal to price triggered promotion logic");
        }
      } finally {
        await dbClient.query("DELETE FROM products WHERE id = $1", [prodId]);
      }
    },
  },
  {
    metadata: {
      id: "TC-CATALOG-B05",
      name: "Long SKU verification",
      feature: "Product Catalog & Listings",
      tier: 2,
    },
    async run(insforge, dbClient, context) {
      const longSku = "SKU-" + "A".repeat(120);
      const insertRes = await dbClient.query(
        `
        INSERT INTO products (name, price, stock, is_active, sku, user_id)
        VALUES ('Long SKU Product', 25.00, 10, true, $1, '85ee740e-032e-416f-b2cb-4b5b23366721')
        RETURNING id;
      `,
        [longSku],
      );
      const prodId = insertRes.rows[0].id;
      try {
        const client = getGuestClient(context);
        const { data: p, error } = await client.database
          .from("products")
          .select("id, sku")
          .eq("id", prodId)
          .single();
        if (error) throw error;
        if (p.sku !== longSku) {
          throw new Error("SKU was truncated or mutated");
        }
      } finally {
        await dbClient.query("DELETE FROM products WHERE id = $1", [prodId]);
      }
    },
  },

  // ==========================================
  // FEATURE 2: CART OPERATIONS
  // ==========================================
  {
    metadata: {
      id: "TC-CART-B01",
      name: "Negative quantity cart addition prevention",
      feature: "Cart Operations",
      tier: 2,
    },
    async run(insforge, dbClient, context) {
      const cart = createCart();
      const product = { id: "p1", name: "Apple", price: 10, stock: 5 };
      let rejected = false;
      try {
        cart.addItem(product, -1);
      } catch (err) {
        rejected = true;
      }
      if (!rejected) {
        throw new Error("Cart logic accepted negative quantity addition");
      }
    },
  },
  {
    metadata: {
      id: "TC-CART-B02",
      name: "Zero quantity update",
      feature: "Cart Operations",
      tier: 2,
    },
    async run(insforge, dbClient, context) {
      const cart = createCart();
      const product = { id: "p1", name: "Apple", price: 10, stock: 5 };
      cart.addItem(product, 2);
      cart.updateQuantity("p1", 0);
      if (cart.getItems().length !== 0) {
        throw new Error("Updating quantity to 0 should remove the item from cart");
      }
    },
  },
  {
    metadata: {
      id: "TC-CART-B03",
      name: "Capped at stock limit check",
      feature: "Cart Operations",
      tier: 2,
    },
    async run(insforge, dbClient, context) {
      const cart = createCart();
      const product = { id: "p1", name: "Apple", price: 10, stock: 5 };
      cart.addItem(product, 10);
      if (cart.getItems()[0].quantity !== 5) {
        throw new Error("Adding quantity > stock did not cap at available stock");
      }
    },
  },
  {
    metadata: {
      id: "TC-CART-B04",
      name: "Float quantity rejection",
      feature: "Cart Operations",
      tier: 2,
    },
    async run(insforge, dbClient, context) {
      const cart = createCart();
      const product = { id: "p1", name: "Apple", price: 10, stock: 5 };
      let rejected = false;
      try {
        cart.addItem(product, 1.5);
      } catch (err) {
        rejected = true;
      }
      if (!rejected) {
        throw new Error("Cart logic accepted float quantity");
      }
    },
  },
  {
    metadata: {
      id: "TC-CART-B05",
      name: "Subtotal float precision",
      feature: "Cart Operations",
      tier: 2,
    },
    async run(insforge, dbClient, context) {
      const cart = createCart();
      cart.addItem({ id: "p1", name: "Test Product", price: 26.97, stock: 5 }, 3);
      const total = cart.totalAmount();
      if (total !== 80.91) {
        throw new Error(`Float precision error: expected 80.91, got ${total}`);
      }
    },
  },

  // ==========================================
  // FEATURE 3: CHECKOUT PROCESS
  // ==========================================
  {
    metadata: {
      id: "TC-CHECKOUT-B01",
      name: "Checkout with zero order total",
      feature: "Checkout Process",
      tier: 2,
    },
    async run(insforge, dbClient, context) {
      let insertError = null;
      try {
        await dbClient.query(`
          INSERT INTO orders (user_id, items, total_amount, shipping_address, payment_method)
          VALUES (null, '[]'::jsonb, 0.00, 'Zero Address', 'COD')
        `);
      } catch (err) {
        insertError = err;
      }
      if (!insertError) {
        throw new Error("Expected zero order total to be blocked, but it succeeded");
      }
    },
  },
  {
    metadata: {
      id: "TC-CHECKOUT-B02",
      name: "Checkout with negative order total",
      feature: "Checkout Process",
      tier: 2,
    },
    async run(insforge, dbClient, context) {
      let insertError = null;
      try {
        await dbClient.query(`
          INSERT INTO orders (user_id, items, total_amount, shipping_address, payment_method)
          VALUES (null, '[]'::jsonb, -10.00, 'Negative Address', 'COD')
        `);
      } catch (err) {
        insertError = err;
      }
      if (!insertError) {
        throw new Error("Expected negative order total to be blocked, but it succeeded");
      }
    },
  },
  {
    metadata: {
      id: "TC-CHECKOUT-B03",
      name: "Buy last item",
      feature: "Checkout Process",
      tier: 2,
    },
    async run(insforge, dbClient, context) {
      const prodRes = await dbClient.query(`
        INSERT INTO products (name, price, stock, is_active, sku, user_id)
        VALUES ('Last Item Product', 10.00, 1, true, 'LAST-ITEM', '85ee740e-032e-416f-b2cb-4b5b23366721')
        RETURNING *;
      `);
      const product = prodRes.rows[0];

      const guestClient = getGuestClient(context);
      const orderPayload = {
        user_id: null,
        items: [{ product, quantity: 1 }],
        total_amount: 10.0,
        shipping_address: "123 Last St",
        payment_method: "COD",
        status: "processing",
      };

      let order;
      try {
        const res = await guestClient.database
          .from("orders")
          .insert(orderPayload)
          .select()
          .single();
        if (res.error) throw res.error;
        order = res.data;

        const finalProdRes = await dbClient.query("SELECT stock FROM products WHERE id = $1", [
          product.id,
        ]);
        const finalStock = finalProdRes.rows[0].stock;

        if (finalStock !== 0) {
          throw new Error(`Expected stock to be 0, but got ${finalStock}`);
        }
      } finally {
        if (order?.id) {
          await dbClient.query("DELETE FROM orders WHERE id = $1", [order.id]);
        }
        await dbClient.query("DELETE FROM products WHERE id = $1", [product.id]);
      }
    },
  },
  {
    metadata: {
      id: "TC-CHECKOUT-B04",
      name: "Buy more than available stock",
      feature: "Checkout Process",
      tier: 2,
    },
    async run(insforge, dbClient, context) {
      const prodRes = await dbClient.query(`
        INSERT INTO products (name, price, stock, is_active, sku, user_id)
        VALUES ('Limit Stock Product', 10.00, 2, true, 'LIMIT-STOCK', '85ee740e-032e-416f-b2cb-4b5b23366721')
        RETURNING *;
      `);
      const product = prodRes.rows[0];

      let orderId;
      try {
        let checkoutFailed = false;
        try {
          await dbClient.query("BEGIN");
          const { rows } = await dbClient.query(
            "SELECT stock FROM products WHERE id = $1 FOR UPDATE",
            [product.id],
          );
          if (rows[0].stock < 3) throw new Error("Out of stock");

          await dbClient.query("UPDATE products SET stock = stock - 3 WHERE id = $1", [product.id]);
          const orderRes = await dbClient.query(
            `
            INSERT INTO orders (user_id, items, total_amount, shipping_address, payment_method)
            VALUES (null, $1, 30.00, 'Limit Addr', 'COD') RETURNING id
          `,
            [JSON.stringify([{ product, quantity: 3 }])],
          );
          orderId = orderRes.rows[0].id;

          await dbClient.query("COMMIT");
        } catch (err) {
          await dbClient.query("ROLLBACK");
          if (err.message.includes("Out of stock")) {
            checkoutFailed = true;
          }
        }

        if (!checkoutFailed) {
          throw new Error("Checkout with quantity > stock should have failed and rolled back");
        }

        const finalProdRes = await dbClient.query("SELECT stock FROM products WHERE id = $1", [
          product.id,
        ]);
        const finalStock = finalProdRes.rows[0].stock;
        if (finalStock !== 2) {
          throw new Error(`Expected stock to remain 2, but got ${finalStock}`);
        }
      } finally {
        if (orderId) await dbClient.query("DELETE FROM orders WHERE id = $1", [orderId]);
        await dbClient.query("DELETE FROM products WHERE id = $1", [product.id]);
      }
    },
  },
  {
    metadata: {
      id: "TC-CHECKOUT-B05",
      name: "Invalid order status transition",
      feature: "Checkout Process",
      tier: 2,
    },
    async run(insforge, dbClient, context) {
      let insertError = null;
      try {
        await dbClient.query(`
          INSERT INTO orders (user_id, items, total_amount, shipping_address, payment_method, status)
          VALUES (null, '[]'::jsonb, 10.00, 'Test Address', 'COD', 'invalid_status')
        `);
      } catch (err) {
        insertError = err;
      }
      if (!insertError) {
        throw new Error("Database failed to reject invalid order status");
      }
    },
  },

  // ==========================================
  // FEATURE 4: COUPON ENFORCEMENT
  // ==========================================
  {
    metadata: {
      id: "TC-COUPON-B01",
      name: "Coupon exactly at minimum spend value",
      feature: "Coupon Enforcement",
      tier: 2,
    },
    async run(insforge, dbClient, context) {
      const couponRes = await dbClient.query(`
        INSERT INTO coupons (code, type, value, minimum_spend, is_active)
        VALUES ('COUPON-B01', 'fixed', 10.00, 100.00, true)
        RETURNING *;
      `);
      const coupon = couponRes.rows[0];
      try {
        const subtotal = 100.0;
        const finalTotal = applyCoupon(coupon, subtotal);
        if (finalTotal !== 90.0) throw new Error(`Expected 90.00, got ${finalTotal}`);
      } finally {
        await dbClient.query("DELETE FROM coupons WHERE id = $1", [coupon.id]);
      }
    },
  },
  {
    metadata: {
      id: "TC-COUPON-B02",
      name: "Coupon below minimum spend",
      feature: "Coupon Enforcement",
      tier: 2,
    },
    async run(insforge, dbClient, context) {
      const couponRes = await dbClient.query(`
        INSERT INTO coupons (code, type, value, minimum_spend, is_active)
        VALUES ('COUPON-B02', 'fixed', 10.00, 100.00, true)
        RETURNING *;
      `);
      const coupon = couponRes.rows[0];
      try {
        const subtotal = 99.99;
        let rejected = false;
        try {
          applyCoupon(coupon, subtotal);
        } catch (err) {
          if (err.message.includes("Minimum spend not met")) rejected = true;
        }
        if (!rejected) throw new Error("Coupon below minimum spend was not rejected");
      } finally {
        await dbClient.query("DELETE FROM coupons WHERE id = $1", [coupon.id]);
      }
    },
  },
  {
    metadata: {
      id: "TC-COUPON-B03",
      name: "Percentage discount coupon > 100% value",
      feature: "Coupon Enforcement",
      tier: 2,
    },
    async run(insforge, dbClient, context) {
      const couponRes = await dbClient.query(`
        INSERT INTO coupons (code, type, value, minimum_spend, is_active)
        VALUES ('COUPON-B03', 'percentage', 110.00, 0, true)
        RETURNING *;
      `);
      const coupon = couponRes.rows[0];
      try {
        const subtotal = 50.0;
        const finalTotal = applyCoupon(coupon, subtotal);
        if (finalTotal !== 0.0) throw new Error(`Expected 0.00, got ${finalTotal}`);
      } finally {
        await dbClient.query("DELETE FROM coupons WHERE id = $1", [coupon.id]);
      }
    },
  },
  {
    metadata: {
      id: "TC-COUPON-B04",
      name: "Fixed value coupon discount exceeding subtotal",
      feature: "Coupon Enforcement",
      tier: 2,
    },
    async run(insforge, dbClient, context) {
      const couponRes = await dbClient.query(`
        INSERT INTO coupons (code, type, value, minimum_spend, is_active)
        VALUES ('COUPON-B04', 'fixed', 50.00, 0, true)
        RETURNING *;
      `);
      const coupon = couponRes.rows[0];
      try {
        const subtotal = 40.0;
        const finalTotal = applyCoupon(coupon, subtotal);
        if (finalTotal !== 0.0) throw new Error(`Expected 0.00, got ${finalTotal}`);
      } finally {
        await dbClient.query("DELETE FROM coupons WHERE id = $1", [coupon.id]);
      }
    },
  },
  {
    metadata: {
      id: "TC-COUPON-B05",
      name: "Expired coupon check",
      feature: "Coupon Enforcement",
      tier: 2,
    },
    async run(insforge, dbClient, context) {
      const couponRes = await dbClient.query(`
        INSERT INTO coupons (code, type, value, valid_until, is_active)
        VALUES ('COUPON-B05', 'fixed', 10.00, NOW() - INTERVAL '1 second', true)
        RETURNING *;
      `);
      const coupon = couponRes.rows[0];
      try {
        const subtotal = 50.0;
        let rejected = false;
        try {
          applyCoupon(coupon, subtotal);
        } catch (err) {
          if (err.message.includes("expired")) rejected = true;
        }
        if (!rejected) throw new Error("Expired coupon was not rejected");
      } finally {
        await dbClient.query("DELETE FROM coupons WHERE id = $1", [coupon.id]);
      }
    },
  },

  // ==========================================
  // FEATURE 5: REVIEWS & RATINGS
  // ==========================================
  {
    metadata: {
      id: "TC-REVIEW-B01",
      name: "Rating lower boundary",
      feature: "Reviews & Ratings",
      tier: 2,
    },
    async run(insforge, dbClient, context) {
      const { client: customerClient, userId } = await getAuthCustomer(context, dbClient);
      const prodRes = await dbClient.query("SELECT id FROM products LIMIT 1");
      const productId = prodRes.rows[0].id;

      const { data: review, error } = await customerClient.database
        .from("reviews")
        .insert({
          product_id: productId,
          user_id: userId,
          rating: 1,
          comment: "Lowest valid rating",
        })
        .select()
        .single();
      if (error) throw error;

      try {
        if (review.rating !== 1) throw new Error("Rating was not stored correctly");
      } finally {
        await dbClient.query("DELETE FROM reviews WHERE id = $1", [review.id]);
      }
    },
  },
  {
    metadata: {
      id: "TC-REVIEW-B02",
      name: "Rating upper boundary",
      feature: "Reviews & Ratings",
      tier: 2,
    },
    async run(insforge, dbClient, context) {
      const { client: customerClient, userId } = await getAuthCustomer(context, dbClient);
      const prodRes = await dbClient.query("SELECT id FROM products LIMIT 1");
      const productId = prodRes.rows[0].id;

      const { data: review, error } = await customerClient.database
        .from("reviews")
        .insert({
          product_id: productId,
          user_id: userId,
          rating: 5,
          comment: "Highest valid rating",
        })
        .select()
        .single();
      if (error) throw error;

      try {
        if (review.rating !== 5) throw new Error("Rating was not stored correctly");
      } finally {
        await dbClient.query("DELETE FROM reviews WHERE id = $1", [review.id]);
      }
    },
  },
  {
    metadata: {
      id: "TC-REVIEW-B03",
      name: "Rating below lower boundary",
      feature: "Reviews & Ratings",
      tier: 2,
    },
    async run(insforge, dbClient, context) {
      const { client: customerClient, userId } = await getAuthCustomer(context, dbClient);
      const prodRes = await dbClient.query("SELECT id FROM products LIMIT 1");
      const productId = prodRes.rows[0].id;

      const { error } = await customerClient.database.from("reviews").insert({
        product_id: productId,
        user_id: userId,
        rating: 0,
        comment: "Invalid zero rating",
      });

      if (!error) {
        throw new Error("Database failed to block rating below 1");
      }
    },
  },
  {
    metadata: {
      id: "TC-REVIEW-B04",
      name: "Rating above upper boundary",
      feature: "Reviews & Ratings",
      tier: 2,
    },
    async run(insforge, dbClient, context) {
      const { client: customerClient, userId } = await getAuthCustomer(context, dbClient);
      const prodRes = await dbClient.query("SELECT id FROM products LIMIT 1");
      const productId = prodRes.rows[0].id;

      const { error } = await customerClient.database.from("reviews").insert({
        product_id: productId,
        user_id: userId,
        rating: 6,
        comment: "Invalid six rating",
      });

      if (!error) {
        throw new Error("Database failed to block rating above 5");
      }
    },
  },
  {
    metadata: {
      id: "TC-REVIEW-B05",
      name: "Empty comment review",
      feature: "Reviews & Ratings",
      tier: 2,
    },
    async run(insforge, dbClient, context) {
      const { client: customerClient, userId } = await getAuthCustomer(context, dbClient);
      const prodRes = await dbClient.query("SELECT id FROM products LIMIT 1");
      const productId = prodRes.rows[0].id;

      const { data: review, error } = await customerClient.database
        .from("reviews")
        .insert({
          product_id: productId,
          user_id: userId,
          rating: 4,
          comment: "",
        })
        .select()
        .single();
      if (error) throw error;

      try {
        if (review.comment !== "") throw new Error("Empty comment was not stored correctly");
      } finally {
        await dbClient.query("DELETE FROM reviews WHERE id = $1", [review.id]);
      }
    },
  },

  // ==========================================
  // FEATURE 6: WISHLIST SYNC
  // ==========================================
  {
    metadata: {
      id: "TC-WISHLIST-B01",
      name: "Non-existent product ID wishlist entry",
      feature: "Wishlist Sync",
      tier: 2,
    },
    async run(insforge, dbClient, context) {
      const { client: customerClient, userId } = await getAuthCustomer(context, dbClient);
      const fakeProductId = "00000000-0000-0000-0000-000000000000";

      const { error } = await customerClient.database.from("wishlists").insert({
        user_id: userId,
        product_id: fakeProductId,
      });

      if (!error) {
        throw new Error("Database foreign key check failed to block invalid product ID");
      }
    },
  },
  {
    metadata: {
      id: "TC-WISHLIST-B02",
      name: "Non-existent user ID wishlist entry",
      feature: "Wishlist Sync",
      tier: 2,
    },
    async run(insforge, dbClient, context) {
      const { client: customerClient } = await getAuthCustomer(context, dbClient);
      const fakeUserId = "00000000-0000-0000-0000-000000000000";
      const prodRes = await dbClient.query("SELECT id FROM products LIMIT 1");
      const productId = prodRes.rows[0].id;

      const { error } = await customerClient.database.from("wishlists").insert({
        user_id: fakeUserId,
        product_id: productId,
      });

      if (!error) {
        throw new Error(
          "Expected RLS policy or database check to reject invalid user ID insertion",
        );
      }
    },
  },
  {
    metadata: {
      id: "TC-WISHLIST-B03",
      name: "Duplicate wishlist entry",
      feature: "Wishlist Sync",
      tier: 2,
    },
    async run(insforge, dbClient, context) {
      const { client: customerClient, userId } = await getAuthCustomer(context, dbClient);
      const prodRes = await dbClient.query("SELECT id FROM products LIMIT 1");
      const productId = prodRes.rows[0].id;

      const { data: wishlist, error } = await customerClient.database
        .from("wishlists")
        .insert({ user_id: userId, product_id: productId })
        .select()
        .single();
      if (error) throw error;

      try {
        const { error: dupError } = await customerClient.database
          .from("wishlists")
          .insert({ user_id: userId, product_id: productId });
        if (!dupError) {
          throw new Error("Duplicate wishlist insertion should have failed");
        }
      } finally {
        await dbClient.query("DELETE FROM wishlists WHERE id = $1", [wishlist.id]);
      }
    },
  },
  {
    metadata: {
      id: "TC-WISHLIST-B04",
      name: "Deleting non-existent wishlist item",
      feature: "Wishlist Sync",
      tier: 2,
    },
    async run(insforge, dbClient, context) {
      const { client: customerClient } = await getAuthCustomer(context, dbClient);
      const fakeWishlistId = "00000000-0000-0000-0000-000000000000";

      const { error } = await customerClient.database
        .from("wishlists")
        .delete()
        .eq("id", fakeWishlistId);
      if (error) throw error;
    },
  },
  {
    metadata: {
      id: "TC-WISHLIST-B05",
      name: "Multiple wishlist items sync",
      feature: "Wishlist Sync",
      tier: 2,
    },
    async run(insforge, dbClient, context) {
      const { client: customerClient, userId } = await getAuthCustomer(context, dbClient);
      const p1Res = await dbClient.query(`
        INSERT INTO products (name, price, stock, is_active, sku, user_id)
        VALUES ('Wish Product 1', 10.00, 10, true, 'WISH-1', '85ee740e-032e-416f-b2cb-4b5b23366721')
        RETURNING id;
      `);
      const p2Res = await dbClient.query(`
        INSERT INTO products (name, price, stock, is_active, sku, user_id)
        VALUES ('Wish Product 2', 20.00, 10, true, 'WISH-2', '85ee740e-032e-416f-b2cb-4b5b23366721')
        RETURNING id;
      `);
      const pid1 = p1Res.rows[0].id;
      const pid2 = p2Res.rows[0].id;

      let w1, w2;
      try {
        const res1 = await customerClient.database
          .from("wishlists")
          .insert({ user_id: userId, product_id: pid1 })
          .select()
          .single();
        if (res1.error) throw res1.error;
        w1 = res1.data;

        const res2 = await customerClient.database
          .from("wishlists")
          .insert({ user_id: userId, product_id: pid2 })
          .select()
          .single();
        if (res2.error) throw res2.error;
        w2 = res2.data;

        const { data: list, error: fetchError } = await customerClient.database
          .from("wishlists")
          .select("id, product_id");
        if (fetchError) throw fetchError;

        const found1 = list.find((item) => item.id === w1.id);
        const found2 = list.find((item) => item.id === w2.id);
        if (!found1 || !found2) {
          throw new Error("Not all wishlisted products were retrieved");
        }
      } finally {
        if (w1) await dbClient.query("DELETE FROM wishlists WHERE id = $1", [w1.id]);
        if (w2) await dbClient.query("DELETE FROM wishlists WHERE id = $1", [w2.id]);
        await dbClient.query("DELETE FROM products WHERE id IN ($1, $2)", [pid1, pid2]);
      }
    },
  },

  // ==========================================
  // FEATURE 7: ORDER TRACKING & CRM
  // ==========================================
  {
    metadata: {
      id: "TC-TRACK-B01",
      name: "Track non-existent order",
      feature: "Order Tracking & CRM",
      tier: 2,
    },
    async run(insforge, dbClient, context) {
      const guestClient = getGuestClient(context);
      const fakeOrderId = "00000000-0000-0000-0000-000000000000";
      const { data, error } = await guestClient.database
        .from("orders")
        .select("id, status")
        .eq("id", fakeOrderId)
        .maybeSingle();
      if (error) throw error;
      if (data !== null) {
        throw new Error("Expected track order to return null for non-existent order");
      }
    },
  },
  {
    metadata: {
      id: "TC-TRACK-B02",
      name: "CRM LTV with 0 orders",
      feature: "Order Tracking & CRM",
      tier: 2,
    },
    async run(insforge, dbClient, context) {
      const { userId } = await getAuthCustomer(context, dbClient);
      const ltvRes = await dbClient.query(
        `
        SELECT COALESCE(SUM(total_amount), 0) as ltv
        FROM orders
        WHERE user_id = $1 AND status = 'delivered'
      `,
        [userId],
      );
      const ltv = Number(ltvRes.rows[0].ltv);
      if (ltv !== 0) {
        throw new Error(`Expected LTV to be 0, but got ${ltv}`);
      }
    },
  },
  {
    metadata: {
      id: "TC-TRACK-B03",
      name: "Incomplete order with negative completeness",
      feature: "Order Tracking & CRM",
      tier: 2,
    },
    async run(insforge, dbClient, context) {
      let insertError = null;
      try {
        await dbClient.query(`
          INSERT INTO incomplete_orders (customer_name, customer_email, customer_phone, completeness)
          VALUES ('Test User', 'test@test.com', '123456', -10)
        `);
      } catch (err) {
        insertError = err;
      }
      if (!insertError) {
        throw new Error("Expected insert with negative completeness to fail, but it succeeded");
      }
    },
  },
  {
    metadata: {
      id: "TC-TRACK-B04",
      name: "Incomplete order recovery with zero cart total",
      feature: "Order Tracking & CRM",
      tier: 2,
    },
    async run(insforge, dbClient, context) {
      const incRes = await dbClient.query(`
        INSERT INTO incomplete_orders (customer_name, customer_email, customer_phone, cart_total, status)
        VALUES ('Zero Cart Joe', 'zero@test.com', '+8801700000000', 0.00, 'incomplete')
        RETURNING id;
      `);
      const incId = incRes.rows[0].id;
      try {
        let recoveryFailed = false;
        try {
          const orderRes = await dbClient.query(`
            INSERT INTO orders (user_id, items, total_amount, shipping_address, payment_method)
            VALUES (null, '[]'::jsonb, 0.00, 'Dhaka', 'COD') RETURNING id
          `);
          const orderId = orderRes.rows[0].id;
          await dbClient.query(
            `
            UPDATE incomplete_orders 
            SET status = 'recovered', recovered_order_id = $1
            WHERE id = $2
          `,
            [orderId, incId],
          );
        } catch (err) {
          recoveryFailed = true;
        }
        if (!recoveryFailed) {
          throw new Error("Order recovery with zero cart total should have failed");
        }
      } finally {
        await dbClient.query("DELETE FROM incomplete_orders WHERE id = $1", [incId]);
      }
    },
  },
  {
    metadata: {
      id: "TC-TRACK-B05",
      name: "Tracking status transition from delivered to pending",
      feature: "Order Tracking & CRM",
      tier: 2,
    },
    async run(insforge, dbClient, context) {
      const validateTransition = (from, to) => {
        const invalidTransitions = {
          delivered: ["pending", "processing", "shipped"],
          cancelled: ["pending", "processing", "shipped", "delivered"],
          shipped: ["pending", "processing"],
        };
        if (invalidTransitions[from] && invalidTransitions[from].includes(to)) {
          throw new Error(`Invalid transition from ${from} to ${to}`);
        }
      };

      let rejected = false;
      try {
        validateTransition("delivered", "pending");
      } catch (err) {
        if (err.message.includes("Invalid transition")) {
          rejected = true;
        }
      }
      if (!rejected) {
        throw new Error("State machine validation failed to reject invalid transition");
      }
    },
  },
];
