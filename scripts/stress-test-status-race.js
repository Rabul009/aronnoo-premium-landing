import pg from "pg";
const { Client } = pg;

const connectionString = process.env.DATABASE_URL || process.env.DB_URL || "";

// Mock Courier API call with a configurable network delay
let courierCallCount = 0;
async function mockCreateCourierConsignment(orderId, shippingAddress, codAmount) {
  courierCallCount++;
  const callId = courierCallCount;
  // Simulate network latency of 300ms
  await new Promise((resolve) => setTimeout(resolve, 300));
  return {
    success: true,
    tracking_code: `TRACK-MOCK-${orderId.substring(0, 5)}-${callId}`,
  };
}

// Simulates the order status update logic from src/routes/admin/orders.tsx
async function handleStatusTransitionToShipped(orderId, dbClient) {
  // 1. Fetch order details to check if tracking_id is already assigned
  const { rows } = await dbClient.query(
    "SELECT id, status, tracking_id, shipping_address, total_amount, payment_status FROM orders WHERE id = $1",
    [orderId],
  );

  if (rows.length === 0) {
    throw new Error("Order not found");
  }

  const order = rows[0];

  let courierUpdate = {};

  // Check tracking_id
  if (!order.tracking_id) {
    // Call Courier API
    const res = await mockCreateCourierConsignment(
      order.id,
      order.shipping_address,
      order.payment_status === "paid" ? 0 : Number(order.total_amount),
    );

    if (res.success) {
      courierUpdate = { tracking_id: res.tracking_code };
    } else {
      throw new Error("Courier API failed");
    }
  }

  // 2. Update DB
  await dbClient.query(
    "UPDATE orders SET status = 'shipped', tracking_id = COALESCE($1, tracking_id) WHERE id = $2",
    [courierUpdate.tracking_id || null, orderId],
  );
}

// Transaction-safe version using SELECT FOR UPDATE lock
async function handleStatusTransitionToShippedSafe(orderId, dbClient) {
  await dbClient.query("BEGIN");
  try {
    // Use SELECT ... FOR UPDATE to lock the row
    const { rows } = await dbClient.query(
      "SELECT id, status, tracking_id, shipping_address, total_amount, payment_status FROM orders WHERE id = $1 FOR UPDATE",
      [orderId],
    );

    if (rows.length === 0) {
      throw new Error("Order not found");
    }

    const order = rows[0];
    let courierUpdate = {};

    if (!order.tracking_id) {
      const res = await mockCreateCourierConsignment(
        order.id,
        order.shipping_address,
        order.payment_status === "paid" ? 0 : Number(order.total_amount),
      );

      if (res.success) {
        courierUpdate = { tracking_id: res.tracking_code };
      } else {
        throw new Error("Courier API failed");
      }
    }

    await dbClient.query(
      "UPDATE orders SET status = 'shipped', tracking_id = COALESCE($1, tracking_id) WHERE id = $2",
      [courierUpdate.tracking_id || null, orderId],
    );
    await dbClient.query("COMMIT");
  } catch (err) {
    await dbClient.query("ROLLBACK");
    throw err;
  }
}

async function runStressTest() {
  const setupClient = new Client({ connectionString });
  await setupClient.connect();

  console.log("Setting up a test order...");
  // Create products to make a valid order if needed, but since orders schema just expects items jsonb, we can insert dummy items.
  const orderRes = await setupClient.query(`
    INSERT INTO orders (user_id, items, total_amount, shipping_address, payment_method, status)
    VALUES (null, '[]'::jsonb, 100.00, 'Name: Jane Doe\\nPhone: 01800000000\\nAddress: Dhaka', 'COD', 'processing')
    RETURNING id;
  `);
  const orderId = orderRes.rows[0].id;
  console.log(`Created test order with ID: ${orderId}`);

  try {
    // --- SCENARIO 1: Unsafe concurrent execution (as currently implemented in frontend) ---
    console.log("\n--- Running Unsafe Concurrent Status Updates (5 concurrent requests) ---");
    courierCallCount = 0;

    const concurrentClients = [];
    for (let i = 0; i < 5; i++) {
      const c = new Client({ connectionString });
      await c.connect();
      concurrentClients.push(c);
    }

    // Fire them concurrently
    const promises = concurrentClients.map((client) =>
      handleStatusTransitionToShipped(orderId, client)
        .then(() => ({ success: true }))
        .catch((err) => ({ success: false, error: err.message })),
    );

    const results = await Promise.all(promises);
    console.log("Results of concurrent unsafe requests:", results);
    console.log(
      `Courier API call count: ${courierCallCount} (Expected: 1, Actual: ${courierCallCount})`,
    );

    // Check database state
    const checkRes = await setupClient.query(
      "SELECT status, tracking_id FROM orders WHERE id = $1",
      [orderId],
    );
    console.log("Database state after unsafe test:", checkRes.rows[0]);

    const unsafeCalls = courierCallCount;

    // Reset status and tracking_id for Scenario 2
    await setupClient.query(
      "UPDATE orders SET status = 'processing', tracking_id = null WHERE id = $1",
      [orderId],
    );

    // --- SCENARIO 2: Transaction-safe concurrent execution (FOR UPDATE lock) ---
    console.log("\n--- Running Safe Concurrent Status Updates (5 concurrent requests) ---");
    courierCallCount = 0;

    const safePromises = concurrentClients.map((client) =>
      handleStatusTransitionToShippedSafe(orderId, client)
        .then(() => ({ success: true }))
        .catch((err) => ({ success: false, error: err.message })),
    );

    const safeResults = await Promise.all(safePromises);
    console.log("Results of concurrent safe requests:", safeResults);
    console.log(
      `Courier API call count: ${courierCallCount} (Expected: 1, Actual: ${courierCallCount})`,
    );

    const safeCheckRes = await setupClient.query(
      "SELECT status, tracking_id FROM orders WHERE id = $1",
      [orderId],
    );
    console.log("Database state after safe test:", safeCheckRes.rows[0]);

    const safeCalls = courierCallCount;

    // Cleanup clients
    for (const c of concurrentClients) {
      await c.end();
    }

    console.log("\n--- Summary ---");
    if (unsafeCalls > 1) {
      console.log(
        `❌ UNSAFE transition allowed duplicate Courier API calls: ${unsafeCalls} calls instead of 1.`,
      );
    } else {
      console.log(
        "✅ UNSAFE transition did not cause duplicate calls (unexpected, check test setup).",
      );
    }

    if (safeCalls === 1) {
      console.log(
        "✅ SAFE transition successfully serialized requests and allowed exactly 1 Courier API call.",
      );
    } else {
      console.log(`❌ SAFE transition failed, allowed: ${safeCalls} calls.`);
    }
  } finally {
    console.log("\nCleaning up test order...");
    await setupClient.query("DELETE FROM orders WHERE id = $1", [orderId]);
    await setupClient.end();
  }
}

runStressTest().catch(console.error);
