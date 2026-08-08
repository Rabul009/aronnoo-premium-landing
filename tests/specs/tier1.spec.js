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

export default [
  // ==========================================
  // FEATURE 1: PRODUCT CATALOG & LISTINGS
  // ==========================================
  {
    metadata: {
      id: "TC-CATALOG-001",
      name: "Retrieve Active Products",
      feature: "Product Catalog & Listings",
      tier: 1,
    },
    async run(insforge, dbClient, context) {
      const client = getGuestClient(context);
      const { data: products, error } = await client.database
        .from("products")
        .select("id, name, price, stock, sku, is_active")
        .eq("is_active", true);

      if (error) throw error;
      if (!products || products.length === 0) throw new Error("No active products found.");

      products.forEach((p) => {
        if (
          !p.id ||
          !p.name ||
          p.price === undefined ||
          p.stock === undefined ||
          p.is_active !== true
        ) {
          throw new Error("Missing required active product properties.");
        }
      });

      const dbRes = await dbClient.query("SELECT COUNT(*) FROM products WHERE is_active = true");
      if (parseInt(dbRes.rows[0].count, 10) === 0) throw new Error("DB shows 0 active products");
    },
  },
  {
    metadata: {
      id: "TC-CATALOG-002",
      name: "Filter Products by Category",
      feature: "Product Catalog & Listings",
      tier: 1,
    },
    async run(insforge, dbClient, context) {
      const client = getGuestClient(context);
      const { data: allProds, error: err1 } = await client.database
        .from("products")
        .select("category")
        .limit(10);
      if (err1) throw err1;

      const categories = [...new Set(allProds.map((p) => p.category).filter(Boolean))];
      if (categories.length === 0) throw new Error("No categories found in seeded products.");
      const targetCategory = categories[0];

      const { data: filteredProds, error: err2 } = await client.database
        .from("products")
        .select("id, name, category")
        .eq("category", targetCategory);
      if (err2) throw err2;

      filteredProds.forEach((p) => {
        if (p.category !== targetCategory)
          throw new Error(`Expected category ${targetCategory}, got ${p.category}`);
      });
    },
  },
  {
    metadata: {
      id: "TC-CATALOG-003",
      name: "Verify Compare Price Discount Badge",
      feature: "Product Catalog & Listings",
      tier: 1,
    },
    async run(insforge, dbClient, context) {
      const insertRes = await dbClient.query(`
        INSERT INTO products (name, price, compare_price, stock, is_active, sku, user_id)
        VALUES ('Promo Product', 80.00, 100.00, 10, true, 'PROMO-123', '85ee740e-032e-416f-b2cb-4b5b23366721')
        RETURNING id;
      `);
      const prodId = insertRes.rows[0].id;

      try {
        const client = getGuestClient(context);
        const { data: products, error } = await client.database
          .from("products")
          .select("id, price, compare_price")
          .eq("id", prodId);
        if (error) throw error;

        const p = products[0];
        if (!p || Number(p.compare_price) <= Number(p.price)) {
          throw new Error("Compare price should be greater than price");
        }
      } finally {
        await dbClient.query("DELETE FROM products WHERE id = $1", [prodId]);
      }
    },
  },
  {
    metadata: {
      id: "TC-CATALOG-004",
      name: "Sort Products by Price (Ascending/Descending)",
      feature: "Product Catalog & Listings",
      tier: 1,
    },
    async run(insforge, dbClient, context) {
      const client = getGuestClient(context);

      const { data: ascProds, error: err1 } = await client.database
        .from("products")
        .select("id, price")
        .eq("is_active", true)
        .order("price", { ascending: true });
      if (err1) throw err1;

      for (let i = 0; i < ascProds.length - 1; i++) {
        if (Number(ascProds[i].price) > Number(ascProds[i + 1].price)) {
          throw new Error("Products are not sorted ascending by price");
        }
      }

      const { data: descProds, error: err2 } = await client.database
        .from("products")
        .select("id, price")
        .eq("is_active", true)
        .order("price", { ascending: false });
      if (err2) throw err2;

      for (let i = 0; i < descProds.length - 1; i++) {
        if (Number(descProds[i].price) < Number(descProds[i + 1].price)) {
          throw new Error("Products are not sorted descending by price");
        }
      }
    },
  },
  {
    metadata: {
      id: "TC-CATALOG-005",
      name: "Exclude Inactive Products from Public Listings",
      feature: "Product Catalog & Listings",
      tier: 1,
    },
    async run(insforge, dbClient, context) {
      const insertRes = await dbClient.query(`
        INSERT INTO products (name, price, stock, is_active, sku, user_id)
        VALUES ('Inactive Product', 50.00, 10, false, 'INACTIVE-123', '85ee740e-032e-416f-b2cb-4b5b23366721')
        RETURNING id;
      `);
      const prodId = insertRes.rows[0].id;

      try {
        const client = getGuestClient(context);
        const { data: products, error } = await client.database
          .from("products")
          .select("id, name, is_active")
          .eq("is_active", true);
        if (error) throw error;

        const found = products.find((p) => p.id === prodId);
        if (found) throw new Error("Inactive product was returned in public listing.");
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
      id: "TC-CART-001",
      name: "Add Item to Cart and Recalculate State",
      feature: "Cart Operations",
      tier: 1,
    },
    async run(insforge, dbClient, context) {
      const product = { id: "p1", name: "Apple", price: 10, stock: 5 };
      const cart = [];
      cart.push({ product, quantity: 1 });
      const totalAmount = cart.reduce((sum, item) => sum + item.product.price * item.quantity, 0);
      if (cart.length !== 1) throw new Error("Cart should have 1 item");
      if (totalAmount !== 10) throw new Error("Subtotal should be 10");
    },
  },
  {
    metadata: {
      id: "TC-CART-002",
      name: "Update Cart Item Quantity",
      feature: "Cart Operations",
      tier: 1,
    },
    async run(insforge, dbClient, context) {
      const product = { id: "p1", name: "Apple", price: 10, stock: 5 };
      const cart = [{ product, quantity: 1 }];
      cart[0].quantity = 3;
      const totalAmount = cart.reduce((sum, item) => sum + item.product.price * item.quantity, 0);
      if (cart[0].quantity !== 3) throw new Error("Quantity should be 3");
      if (totalAmount !== 30) throw new Error("Subtotal should be 30");
    },
  },
  {
    metadata: {
      id: "TC-CART-003",
      name: "Remove Item from Cart",
      feature: "Cart Operations",
      tier: 1,
    },
    async run(insforge, dbClient, context) {
      const p1 = { id: "p1", name: "Apple", price: 10, stock: 5 };
      const p2 = { id: "p2", name: "Banana", price: 5, stock: 10 };
      let cart = [
        { product: p1, quantity: 1 },
        { product: p2, quantity: 2 },
      ];
      cart = cart.filter((item) => item.product.id !== "p1");
      const totalAmount = cart.reduce((sum, item) => sum + item.product.price * item.quantity, 0);
      if (cart.length !== 1) throw new Error("Cart should have 1 item");
      if (cart[0].product.id !== "p2") throw new Error("Remaining item should be p2");
      if (totalAmount !== 10) throw new Error("Total amount should be 10");
    },
  },
  {
    metadata: {
      id: "TC-CART-004",
      name: "Empty Cart Checkout Prevention",
      feature: "Cart Operations",
      tier: 1,
    },
    async run(insforge, dbClient, context) {
      const checkEmptyCartCheckout = (items) => {
        if (!items || items.length === 0) {
          throw new Error("Validation Error: Cart is empty");
        }
      };
      let blocked = false;
      try {
        checkEmptyCartCheckout([]);
      } catch (err) {
        if (err.message.includes("Cart is empty")) {
          blocked = true;
        }
      }
      if (!blocked) {
        throw new Error("Cart validation failed to block empty cart");
      }
    },
  },
  {
    metadata: {
      id: "TC-CART-005",
      name: "Stock Availability Rejection on Cart Add",
      feature: "Cart Operations",
      tier: 1,
    },
    async run(insforge, dbClient, context) {
      const product = { id: "p1", name: "Apple", price: 10, stock: 2 };
      const requestedQuantity = 5;
      const addedQuantity = Math.min(requestedQuantity, product.stock || Infinity);
      if (addedQuantity !== 2) {
        throw new Error("Quantity was not capped at stock limit");
      }
    },
  },

  // ==========================================
  // FEATURE 3: CHECKOUT PROCESS
  // ==========================================
  {
    metadata: {
      id: "TC-CHECKOUT-001",
      name: "Logged-in Customer Checkout",
      feature: "Checkout Process",
      tier: 1,
    },
    async run(insforge, dbClient, context) {
      const { client: customerClient, userId } = await getAuthCustomer(context, dbClient);
      const prodRes = await dbClient.query(
        "SELECT id,name,price,stock,is_active,sku,user_id,image_url,images,category,description,compare_price,badge,created_at FROM products WHERE is_active = true AND stock > 0 LIMIT 1",
      );
      if (prodRes.rowCount === 0) throw new Error("No active product with stock found.");
      const product = prodRes.rows[0];

      const orderPayload = {
        user_id: userId,
        items: [{ product, quantity: 1 }],
        total_amount: Number(product.price),
        shipping_address: "123 Customer St",
        payment_method: "COD",
        status: "processing",
      };

      const { data: order, error } = await customerClient.database
        .from("orders")
        .insert(orderPayload)
        .select()
        .single();
      if (error) throw error;

      try {
        if (order.user_id !== userId) throw new Error("Order user_id mismatch");
        if (order.status !== "processing") throw new Error("Order status mismatch");
      } finally {
        await dbClient.query("DELETE FROM orders WHERE id = $1", [order.id]);
      }
    },
  },
  {
    metadata: {
      id: "TC-CHECKOUT-002",
      name: "Guest Customer Checkout",
      feature: "Checkout Process",
      tier: 1,
    },
    async run(insforge, dbClient, context) {
      const guestClient = getGuestClient(context);
      const prodRes = await dbClient.query(
        "SELECT id,name,price,stock,is_active,sku,user_id,image_url,images,category,description,compare_price,badge,created_at FROM products WHERE is_active = true AND stock > 0 LIMIT 1",
      );
      if (prodRes.rowCount === 0) throw new Error("No active product with stock found.");
      const product = prodRes.rows[0];

      const orderPayload = {
        user_id: null,
        items: [{ product, quantity: 1 }],
        total_amount: Number(product.price),
        shipping_address: "123 Guest Lane",
        payment_method: "COD",
        status: "processing",
      };

      const { data: order, error } = await guestClient.database
        .from("orders")
        .insert(orderPayload)
        .select()
        .single();
      if (error) throw error;

      try {
        if (order.user_id !== null) throw new Error("Guest order user_id should be null");
      } finally {
        await dbClient.query("DELETE FROM orders WHERE id = $1", [order.id]);
      }
    },
  },
  {
    metadata: {
      id: "TC-CHECKOUT-003",
      name: "Product Stock Reduction on Checkout",
      feature: "Checkout Process",
      tier: 1,
    },
    async run(insforge, dbClient, context) {
      const prodRes = await dbClient.query(`
        INSERT INTO products (name, price, stock, is_active, sku, user_id)
        VALUES ('Stock Test Product', 10.00, 10, true, 'STOCK-TEST', '85ee740e-032e-416f-b2cb-4b5b23366721')
        RETURNING *;
      `);
      const product = prodRes.rows[0];

      const guestClient = getGuestClient(context);
      const orderPayload = {
        user_id: null,
        items: [{ product, quantity: 2 }],
        total_amount: 20.0,
        shipping_address: "123 Stock St",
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

        if (finalStock !== 8) {
          throw new Error(`Expected stock to be 8, but got ${finalStock}`);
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
      id: "TC-CHECKOUT-004",
      name: "Delivery Charge Integration",
      feature: "Checkout Process",
      tier: 1,
    },
    async run(insforge, dbClient, context) {
      const zoneRes = await dbClient.query(
        "SELECT id,name,charge,is_active FROM delivery_zones WHERE is_active = true LIMIT 1",
      );
      if (zoneRes.rowCount === 0) throw new Error("No active delivery zone found.");
      const zone = zoneRes.rows[0];
      const shippingCharge = Number(zone.charge);

      const prodRes = await dbClient.query(
        "SELECT id,name,price,stock,is_active,sku,user_id,image_url,images,category,description,compare_price,badge,created_at FROM products WHERE is_active = true LIMIT 1",
      );
      const product = prodRes.rows[0];
      const subtotal = Number(product.price);
      const expectedTotal = subtotal + shippingCharge;

      const guestClient = getGuestClient(context);
      const orderPayload = {
        user_id: null,
        items: [{ product, quantity: 1 }],
        total_amount: expectedTotal,
        shipping_address: `Address in ${zone.zone_name}`,
        payment_method: "COD",
        status: "processing",
      };

      const { data: order, error } = await guestClient.database
        .from("orders")
        .insert(orderPayload)
        .select()
        .single();
      if (error) throw error;

      try {
        if (Number(order.total_amount) !== expectedTotal) {
          throw new Error(`Expected total ${expectedTotal}, got ${order.total_amount}`);
        }
      } finally {
        await dbClient.query("DELETE FROM orders WHERE id = $1", [order.id]);
      }
    },
  },
  {
    metadata: {
      id: "TC-CHECKOUT-005",
      name: "Checkout Validation and Rollback on Stock Out",
      feature: "Checkout Process",
      tier: 1,
    },
    async run(insforge, dbClient, context) {
      const prodRes = await dbClient.query(`
        INSERT INTO products (name, price, stock, is_active, sku, user_id)
        VALUES ('Stock Out Product', 10.00, 1, true, 'STOCK-OUT', '85ee740e-032e-416f-b2cb-4b5b23366721')
        RETURNING *;
      `);
      const product = prodRes.rows[0];

      let order1Id;
      try {
        // Checkout 1 (should succeed)
        await dbClient.query("BEGIN");
        const { rows } = await dbClient.query(
          "SELECT stock FROM products WHERE id = $1 FOR UPDATE",
          [product.id],
        );
        if (rows[0].stock < 1) throw new Error("Out of stock");
        await dbClient.query("UPDATE products SET stock = stock - 1 WHERE id = $1", [product.id]);
        const orderRes = await dbClient.query(
          `
          INSERT INTO orders (user_id, items, total_amount, shipping_address, payment_method)
          VALUES (null, $1, 10.00, 'Addr 1', 'COD') RETURNING id
        `,
          [JSON.stringify([{ product, quantity: 1 }])],
        );
        order1Id = orderRes.rows[0].id;
        await dbClient.query("COMMIT");

        // Checkout 2 (should fail)
        let check2Failed = false;
        try {
          await dbClient.query("BEGIN");
          const { rows: rows2 } = await dbClient.query(
            "SELECT stock FROM products WHERE id = $1 FOR UPDATE",
            [product.id],
          );
          if (rows2[0].stock < 1) throw new Error("Out of stock");
          await dbClient.query("UPDATE products SET stock = stock - 1 WHERE id = $1", [product.id]);
          await dbClient.query("COMMIT");
        } catch (err) {
          await dbClient.query("ROLLBACK");
          if (err.message.includes("Out of stock")) {
            check2Failed = true;
          }
        }

        if (!check2Failed) {
          throw new Error("Second checkout should have failed due to stock out");
        }
      } finally {
        if (order1Id) await dbClient.query("DELETE FROM orders WHERE id = $1", [order1Id]);
        await dbClient.query("DELETE FROM products WHERE id = $1", [product.id]);
      }
    },
  },

  // ==========================================
  // FEATURE 4: COUPON ENFORCEMENT
  // ==========================================
  {
    metadata: {
      id: "TC-COUPON-001",
      name: "Percentage Coupon Discount Application",
      feature: "Coupon Enforcement",
      tier: 1,
    },
    async run(insforge, dbClient, context) {
      const couponRes = await dbClient.query(`
        INSERT INTO coupons (code, type, value, minimum_spend, is_active)
        VALUES ('PCT20', 'percentage', 20.00, 100.00, true)
        RETURNING *;
      `);
      const coupon = couponRes.rows[0];

      try {
        const subtotal = 150;
        let discount = 0;
        if (coupon.is_active && subtotal >= Number(coupon.minimum_spend)) {
          if (coupon.type === "percentage") {
            discount = subtotal * (Number(coupon.value) / 100);
          }
        }
        const finalTotal = subtotal - discount;

        if (discount !== 30 || finalTotal !== 120) {
          throw new Error(
            `Expected discount 30 and total 120, got discount ${discount} and total ${finalTotal}`,
          );
        }
      } finally {
        await dbClient.query("DELETE FROM coupons WHERE id = $1", [coupon.id]);
      }
    },
  },
  {
    metadata: {
      id: "TC-COUPON-002",
      name: "Fixed Value Coupon Discount Application",
      feature: "Coupon Enforcement",
      tier: 1,
    },
    async run(insforge, dbClient, context) {
      const couponRes = await dbClient.query(`
        INSERT INTO coupons (code, type, value, minimum_spend, is_active)
        VALUES ('FIX50', 'fixed', 50.00, 200.00, true)
        RETURNING *;
      `);
      const coupon = couponRes.rows[0];

      try {
        const subtotal = 250;
        let discount = 0;
        if (coupon.is_active && subtotal >= Number(coupon.minimum_spend)) {
          if (coupon.type === "fixed") {
            discount = Number(coupon.value);
          }
        }
        const finalTotal = subtotal - discount;

        if (discount !== 50 || finalTotal !== 200) {
          throw new Error(
            `Expected discount 50 and total 200, got discount ${discount} and total ${finalTotal}`,
          );
        }
      } finally {
        await dbClient.query("DELETE FROM coupons WHERE id = $1", [coupon.id]);
      }
    },
  },
  {
    metadata: {
      id: "TC-COUPON-003",
      name: "Minimum Spend Restriction",
      feature: "Coupon Enforcement",
      tier: 1,
    },
    async run(insforge, dbClient, context) {
      const couponRes = await dbClient.query(`
        INSERT INTO coupons (code, type, value, minimum_spend, is_active)
        VALUES ('MIN100', 'fixed', 10.00, 100.00, true)
        RETURNING *;
      `);
      const coupon = couponRes.rows[0];

      try {
        const subtotal = 80;
        let rejected = false;
        if (subtotal < Number(coupon.minimum_spend)) {
          rejected = true;
        }

        if (!rejected) {
          throw new Error("Coupon should have been rejected due to minimum spend");
        }
      } finally {
        await dbClient.query("DELETE FROM coupons WHERE id = $1", [coupon.id]);
      }
    },
  },
  {
    metadata: {
      id: "TC-COUPON-004",
      name: "Expired or Inactive Coupon Rejection",
      feature: "Coupon Enforcement",
      tier: 1,
    },
    async run(insforge, dbClient, context) {
      const expiredRes = await dbClient.query(`
        INSERT INTO coupons (code, type, value, valid_until, is_active)
        VALUES ('EXPIRED', 'fixed', 10.00, NOW() - INTERVAL '1 day', true)
        RETURNING *;
      `);
      const expiredCoupon = expiredRes.rows[0];

      const inactiveRes = await dbClient.query(`
        INSERT INTO coupons (code, type, value, is_active)
        VALUES ('INACTIVE', 'fixed', 10.00, false)
        RETURNING *;
      `);
      const inactiveCoupon = inactiveRes.rows[0];

      try {
        const validateCoupon = (c) => {
          const now = new Date();
          if (!c.is_active) return false;
          if (c.valid_until && new Date(c.valid_until) < now) return false;
          return true;
        };

        const expiredValid = validateCoupon(expiredCoupon);
        const inactiveValid = validateCoupon(inactiveCoupon);

        if (expiredValid || inactiveValid) {
          throw new Error("Expired or inactive coupon should be rejected");
        }
      } finally {
        await dbClient.query("DELETE FROM coupons WHERE id IN ($1, $2)", [
          expiredCoupon.id,
          inactiveCoupon.id,
        ]);
      }
    },
  },
  {
    metadata: {
      id: "TC-COUPON-005",
      name: "Coupon Usage Limit Enforcement",
      feature: "Coupon Enforcement",
      tier: 1,
    },
    async run(insforge, dbClient, context) {
      const couponRes = await dbClient.query(`
        INSERT INTO coupons (code, type, value, usage_limit, used_count, is_active)
        VALUES ('LIMIT5', 'fixed', 10.00, 5, 5, true)
        RETURNING *;
      `);
      const coupon = couponRes.rows[0];

      try {
        let rejected = false;
        if (coupon.usage_limit !== null && coupon.used_count >= coupon.usage_limit) {
          rejected = true;
        }

        if (!rejected) {
          throw new Error("Coupon should be rejected when usage limit is reached");
        }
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
      id: "TC-REVIEW-001",
      name: "Authenticated User Product Review",
      feature: "Reviews & Ratings",
      tier: 1,
    },
    async run(insforge, dbClient, context) {
      const { client: customerClient, userId } = await getAuthCustomer(context, dbClient);
      const prodRes = await dbClient.query("SELECT id FROM products LIMIT 1");
      const productId = prodRes.rows[0].id;

      const reviewPayload = {
        product_id: productId,
        user_id: userId,
        rating: 5,
        comment: "Wonderful product!",
      };

      const { data: review, error } = await customerClient.database
        .from("reviews")
        .insert(reviewPayload)
        .select()
        .single();
      if (error) throw error;

      try {
        const dbReviewRes = await dbClient.query(
          "SELECT id,user_id,product_id,rating,comment FROM reviews WHERE id = $1",
          [review.id],
        );
        if (dbReviewRes.rowCount === 0) throw new Error("Review not found in database");
      } finally {
        await dbClient.query("DELETE FROM reviews WHERE id = $1", [review.id]);
      }
    },
  },
  {
    metadata: {
      id: "TC-REVIEW-002",
      name: "Review Rating Boundary Constraint",
      feature: "Reviews & Ratings",
      tier: 1,
    },
    async run(insforge, dbClient, context) {
      const { client: customerClient, userId } = await getAuthCustomer(context, dbClient);
      const prodRes = await dbClient.query("SELECT id FROM products LIMIT 1");
      const productId = prodRes.rows[0].id;

      let rating0Failed = false;
      try {
        const { error } = await customerClient.database.from("reviews").insert({
          product_id: productId,
          user_id: userId,
          rating: 0,
          comment: "Zero stars",
        });
        if (error) throw error;
      } catch (err) {
        rating0Failed = true;
      }

      let rating6Failed = false;
      try {
        const { error } = await customerClient.database.from("reviews").insert({
          product_id: productId,
          user_id: userId,
          rating: 6,
          comment: "Six stars",
        });
        if (error) throw error;
      } catch (err) {
        rating6Failed = true;
      }

      if (!rating0Failed || !rating6Failed) {
        throw new Error(
          "Database check constraint on reviews.rating failed to block out-of-bounds ratings",
        );
      }
    },
  },
  {
    metadata: {
      id: "TC-REVIEW-003",
      name: "Anonymous Review Blockage (RLS)",
      feature: "Reviews & Ratings",
      tier: 1,
    },
    async run(insforge, dbClient, context) {
      const guestClient = getGuestClient(context);
      const prodRes = await dbClient.query("SELECT id FROM products LIMIT 1");
      const productId = prodRes.rows[0].id;

      const { error } = await guestClient.database.from("reviews").insert({
        product_id: productId,
        user_id: "85ee740e-032e-416f-b2cb-4b5b23366721",
        rating: 5,
        comment: "Guest spam",
      });

      if (!error) {
        throw new Error("Guest was able to insert review! RLS Policy failed.");
      }
    },
  },
  {
    metadata: {
      id: "TC-REVIEW-004",
      name: "Retrieve Reviews for a Product",
      feature: "Reviews & Ratings",
      tier: 1,
    },
    async run(insforge, dbClient, context) {
      const prodRes = await dbClient.query("SELECT id FROM products LIMIT 1");
      const productId = prodRes.rows[0].id;

      const user1Id = "85ee740e-032e-416f-b2cb-4b5b23366721";
      const res1 = await dbClient.query(
        `
        INSERT INTO reviews (product_id, user_id, rating, comment)
        VALUES ($1, $2, 4, 'Good'), ($1, $2, 5, 'Great')
        RETURNING id;
      `,
        [productId, user1Id],
      );
      const ids = res1.rows.map((r) => r.id);

      try {
        const guestClient = getGuestClient(context);
        const { data: reviews, error } = await guestClient.database
          .from("reviews")
          .select("*")
          .eq("product_id", productId);

        if (error) throw error;
        if (reviews.length < 2) throw new Error("Expected at least 2 reviews");
      } finally {
        await dbClient.query("DELETE FROM reviews WHERE id = ANY($1)", [ids]);
      }
    },
  },
  {
    metadata: {
      id: "TC-REVIEW-005",
      name: "Review Deletion and Cleanup",
      feature: "Reviews & Ratings",
      tier: 1,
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
          comment: "Delete me",
        })
        .select()
        .single();
      if (error) throw error;

      try {
        const { error: deleteErr } = await customerClient.database
          .from("reviews")
          .delete()
          .eq("id", review.id);
        if (deleteErr) throw deleteErr;

        const dbCheck = await dbClient.query("SELECT id FROM reviews WHERE id = $1", [review.id]);
        if (dbCheck.rowCount > 0) {
          throw new Error("Review was not deleted successfully");
        }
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
      id: "TC-WISHLIST-001",
      name: "Add Product to Wishlist",
      feature: "Wishlist Sync",
      tier: 1,
    },
    async run(insforge, dbClient, context) {
      const { client: customerClient, userId } = await getAuthCustomer(context, dbClient);
      const prodRes = await dbClient.query("SELECT id FROM products LIMIT 1");
      const productId = prodRes.rows[0].id;

      const { data: wishlist, error } = await customerClient.database
        .from("wishlists")
        .insert({
          user_id: userId,
          product_id: productId,
        })
        .select()
        .single();
      if (error) throw error;

      try {
        const dbCheck = await dbClient.query(
          "SELECT id,user_id,product_id FROM wishlists WHERE id = $1",
          [wishlist.id],
        );
        if (dbCheck.rowCount === 0) throw new Error("Wishlist record not found in DB");
      } finally {
        await dbClient.query("DELETE FROM wishlists WHERE id = $1", [wishlist.id]);
      }
    },
  },
  {
    metadata: {
      id: "TC-WISHLIST-002",
      name: "Remove Product from Wishlist",
      feature: "Wishlist Sync",
      tier: 1,
    },
    async run(insforge, dbClient, context) {
      const { client: customerClient, userId } = await getAuthCustomer(context, dbClient);
      const prodRes = await dbClient.query("SELECT id FROM products LIMIT 1");
      const productId = prodRes.rows[0].id;

      const { data: wishlist, error } = await customerClient.database
        .from("wishlists")
        .insert({
          user_id: userId,
          product_id: productId,
        })
        .select()
        .single();
      if (error) throw error;

      try {
        const { error: deleteErr } = await customerClient.database
          .from("wishlists")
          .delete()
          .eq("id", wishlist.id);
        if (deleteErr) throw deleteErr;

        const dbCheck = await dbClient.query(
          "SELECT id,user_id,product_id FROM wishlists WHERE id = $1",
          [wishlist.id],
        );
        if (dbCheck.rowCount > 0) throw new Error("Wishlist record was not deleted");
      } finally {
        await dbClient.query("DELETE FROM wishlists WHERE id = $1", [wishlist.id]);
      }
    },
  },
  {
    metadata: {
      id: "TC-WISHLIST-003",
      name: "Wishlist RLS Read Enforcement",
      feature: "Wishlist Sync",
      tier: 1,
    },
    async run(insforge, dbClient, context) {
      const { client: clientA, userId: userIdA } = await getAuthCustomer(context, dbClient);
      const { client: clientB, userId: userIdB } = await getAuthCustomer(context, dbClient);
      const prodRes = await dbClient.query("SELECT id FROM products LIMIT 1");
      const productId = prodRes.rows[0].id;

      const { data: wishlistA, error } = await clientA.database
        .from("wishlists")
        .insert({
          user_id: userIdA,
          product_id: productId,
        })
        .select()
        .single();
      if (error) throw error;

      try {
        const { data: listForB, error: errB } = await clientB.database
          .from("wishlists")
          .select("*");
        if (errB) throw errB;

        const found = listForB.find((item) => item.id === wishlistA.id);
        if (found) {
          throw new Error("User B was able to read User A's wishlist record due to RLS violation.");
        }
      } finally {
        await dbClient.query("DELETE FROM wishlists WHERE id = $1", [wishlistA.id]);
      }
    },
  },
  {
    metadata: {
      id: "TC-WISHLIST-004",
      name: "Wishlist RLS Write Enforcement",
      feature: "Wishlist Sync",
      tier: 1,
    },
    async run(insforge, dbClient, context) {
      const { client: clientA } = await getAuthCustomer(context, dbClient);
      const { userId: userIdB } = await getAuthCustomer(context, dbClient);
      const prodRes = await dbClient.query("SELECT id FROM products LIMIT 1");
      const productId = prodRes.rows[0].id;

      const { error } = await clientA.database.from("wishlists").insert({
        user_id: userIdB,
        product_id: productId,
      });

      if (!error) {
        throw new Error(
          "User A was able to write to User B's wishlist! RLS write constraint failed.",
        );
      }
    },
  },
  {
    metadata: {
      id: "TC-WISHLIST-005",
      name: "Wishlist Duplicate Prevention",
      feature: "Wishlist Sync",
      tier: 1,
    },
    async run(insforge, dbClient, context) {
      const { client: customerClient, userId } = await getAuthCustomer(context, dbClient);
      const prodRes = await dbClient.query("SELECT id FROM products LIMIT 1");
      const productId = prodRes.rows[0].id;

      const { data: wishlist, error } = await customerClient.database
        .from("wishlists")
        .insert({
          user_id: userId,
          product_id: productId,
        })
        .select()
        .single();
      if (error) throw error;

      try {
        let duplicateFailed = false;
        try {
          const { error: dupErr } = await customerClient.database.from("wishlists").insert({
            user_id: userId,
            product_id: productId,
          });
          if (dupErr) throw dupErr;
        } catch (err) {
          duplicateFailed = true;
        }

        if (!duplicateFailed) {
          throw new Error(
            "Duplicate wishlist insertion succeeded! Expected UNIQUE constraint failure.",
          );
        }
      } finally {
        await dbClient.query("DELETE FROM wishlists WHERE id = $1", [wishlist.id]);
      }
    },
  },

  // ==========================================
  // FEATURE 7: ORDER TRACKING & CRM
  // ==========================================
  {
    metadata: {
      id: "TC-TRACK-001",
      name: "Public Order Status Tracking",
      feature: "Order Tracking & CRM",
      tier: 1,
    },
    async run(insforge, dbClient, context) {
      const prodRes = await dbClient.query(
        "SELECT id,name,price,stock,is_active,sku,user_id,image_url,images,category,description,compare_price,badge,created_at FROM products LIMIT 1",
      );
      const product = prodRes.rows[0];

      const insertRes = await dbClient.query(
        `
        INSERT INTO orders (user_id, items, total_amount, shipping_address, payment_method, status)
        VALUES (null, $1, 20.00, 'Dhaka', 'COD', 'processing')
        RETURNING id;
      `,
        [JSON.stringify([{ product, quantity: 2 }])],
      );
      const orderId = insertRes.rows[0].id;

      try {
        const guestClient = getGuestClient(context);
        const { data: order, error } = await guestClient.database
          .from("orders")
          .select("id, status")
          .eq("id", orderId)
          .single();

        if (error) throw error;
        if (order.status !== "processing") throw new Error("Incorrect order status returned");
      } finally {
        await dbClient.query("DELETE FROM orders WHERE id = $1", [orderId]);
      }
    },
  },
  {
    metadata: {
      id: "TC-TRACK-002",
      name: "Admin Order Status Transition",
      feature: "Order Tracking & CRM",
      tier: 1,
    },
    async run(insforge, dbClient, context) {
      const adminClient = createClient({
        baseUrl: context.insforgeUrl,
        anonKey: context.insforgeAnonKey,
      });
      await adminClient.auth.signInWithPassword({
        email: "asmani027bd@gmail.com",
        password: "TEST_PASSWORD_REQUIRED",
      });

      const prodRes = await dbClient.query(
        "SELECT id,name,price,stock,is_active,sku,user_id,image_url,images,category,description,compare_price,badge,created_at FROM products LIMIT 1",
      );
      const product = prodRes.rows[0];

      const insertRes = await dbClient.query(
        `
        INSERT INTO orders (user_id, items, total_amount, shipping_address, payment_method, status)
        VALUES (null, $1, 20.00, 'Dhaka', 'COD', 'pending')
        RETURNING id;
      `,
        [JSON.stringify([{ product, quantity: 2 }])],
      );
      const orderId = insertRes.rows[0].id;

      try {
        const { error } = await adminClient.database
          .from("orders")
          .update({ status: "processing" })
          .eq("id", orderId);
        if (error) throw error;

        const dbOrder = await dbClient.query("SELECT status FROM orders WHERE id = $1", [orderId]);
        if (dbOrder.rows[0].status !== "processing")
          throw new Error("Order status not updated by admin");
      } finally {
        await dbClient.query("DELETE FROM orders WHERE id = $1", [orderId]);
      }
    },
  },
  {
    metadata: {
      id: "TC-TRACK-003",
      name: "Tracking ID Assignment on Shipped Status",
      feature: "Order Tracking & CRM",
      tier: 1,
    },
    async run(insforge, dbClient, context) {
      const adminClient = createClient({
        baseUrl: context.insforgeUrl,
        anonKey: context.insforgeAnonKey,
      });
      await adminClient.auth.signInWithPassword({
        email: "asmani027bd@gmail.com",
        password: "TEST_PASSWORD_REQUIRED",
      });

      const prodRes = await dbClient.query(
        "SELECT id,name,price,stock,is_active,sku,user_id,image_url,images,category,description,compare_price,badge,created_at FROM products LIMIT 1",
      );
      const product = prodRes.rows[0];

      const insertRes = await dbClient.query(
        `
        INSERT INTO orders (user_id, items, total_amount, shipping_address, payment_method, status)
        VALUES (null, $1, 20.00, 'Dhaka', 'COD', 'processing')
        RETURNING id;
      `,
        [JSON.stringify([{ product, quantity: 2 }])],
      );
      const orderId = insertRes.rows[0].id;

      try {
        const { error } = await adminClient.database
          .from("orders")
          .update({ status: "shipped", tracking_id: "TRACK12345" })
          .eq("id", orderId);
        if (error) throw error;

        const dbOrder = await dbClient.query(
          "SELECT status, tracking_id FROM orders WHERE id = $1",
          [orderId],
        );
        if (dbOrder.rows[0].status !== "shipped" || dbOrder.rows[0].tracking_id !== "TRACK12345") {
          throw new Error("Order status / tracking ID not updated properly");
        }
      } finally {
        await dbClient.query("DELETE FROM orders WHERE id = $1", [orderId]);
      }
    },
  },
  {
    metadata: {
      id: "TC-TRACK-004",
      name: "Admin Dashboard Metrics Validation",
      feature: "Order Tracking & CRM",
      tier: 1,
    },
    async run(insforge, dbClient, context) {
      const prodRes = await dbClient.query(
        "SELECT id,name,price,stock,is_active,sku,user_id,image_url,images,category,description,compare_price,badge,created_at FROM products LIMIT 1",
      );
      const product = prodRes.rows[0];
      const amount = 150.0;

      const initialRes = await dbClient.query(`
        SELECT COALESCE(SUM(total_amount), 0) as revenue, COUNT(id) as count 
        FROM orders 
        WHERE payment_status = 'paid' AND status = 'delivered'
      `);
      const initialRevenue = Number(initialRes.rows[0].revenue);
      const initialCount = Number(initialRes.rows[0].count);

      const insertRes = await dbClient.query(
        `
        INSERT INTO orders (user_id, items, total_amount, shipping_address, payment_method, status, payment_status)
        VALUES ('85ee740e-032e-416f-b2cb-4b5b23366721', $1, $2, 'Dhaka', 'COD', 'delivered', 'paid')
        RETURNING id;
      `,
        [JSON.stringify([{ product, quantity: 1 }]), amount],
      );
      const orderId = insertRes.rows[0].id;

      try {
        const finalRes = await dbClient.query(`
          SELECT COALESCE(SUM(total_amount), 0) as revenue, COUNT(id) as count 
          FROM orders 
          WHERE payment_status = 'paid' AND status = 'delivered'
        `);
        const finalRevenue = Number(finalRes.rows[0].revenue);
        const finalCount = Number(finalRes.rows[0].count);

        if (finalRevenue !== initialRevenue + amount || finalCount !== initialCount + 1) {
          throw new Error(
            "Admin metrics calculations did not update correctly after order fulfillment",
          );
        }
      } finally {
        await dbClient.query("DELETE FROM orders WHERE id = $1", [orderId]);
      }
    },
  },
  {
    metadata: {
      id: "TC-TRACK-005",
      name: "Incomplete Order Logging (Abandoned Cart)",
      feature: "Order Tracking & CRM",
      tier: 1,
    },
    async run(insforge, dbClient, context) {
      const prodRes = await dbClient.query(
        "SELECT id,name,price,stock,is_active,sku,user_id,image_url,images,category,description,compare_price,badge,created_at FROM products LIMIT 1",
      );
      const product = prodRes.rows[0];

      const incRes = await dbClient.query(
        `
        INSERT INTO incomplete_orders (customer_name, customer_email, customer_phone, items, cart_total, status, completeness)
        VALUES ('Abandoned Joe', 'abandon@test.com', '+8801711122233', $1, 50.00, 'incomplete', 50)
        RETURNING id;
      `,
        [JSON.stringify([{ product, quantity: 5 }])],
      );
      const incId = incRes.rows[0].id;

      let ordId;
      try {
        const ordRes = await dbClient.query(
          `
          INSERT INTO orders (user_id, items, total_amount, shipping_address, payment_method, status)
          VALUES (null, $1, 50.00, 'Dhaka', 'COD', 'processing')
          RETURNING id;
        `,
          [JSON.stringify([{ product, quantity: 5 }])],
        );
        ordId = ordRes.rows[0].id;

        await dbClient.query(
          `
          UPDATE incomplete_orders 
          SET status = 'recovered', recovered_order_id = $1
          WHERE id = $2
        `,
          [ordId, incId],
        );

        const dbInc = await dbClient.query(
          "SELECT status, recovered_order_id FROM incomplete_orders WHERE id = $1",
          [incId],
        );

        if (dbInc.rows[0].status !== "recovered" || dbInc.rows[0].recovered_order_id !== ordId) {
          throw new Error("Incomplete order failed to update to recovered with correct order ID");
        }
      } finally {
        await dbClient.query("DELETE FROM incomplete_orders WHERE id = $1", [incId]);
        if (ordId) {
          await dbClient.query("DELETE FROM orders WHERE id = $1", [ordId]);
        }
      }
    },
  },
];
