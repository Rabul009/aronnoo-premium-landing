import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import pg from "pg";
const { Client } = pg;

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Load .env connection string
const envPath = path.join(__dirname, "../.env");
let connectionString = process.env.DATABASE_URL;
if (fs.existsSync(envPath)) {
  const envContent = fs.readFileSync(envPath, "utf-8");
  const match = envContent.match(/DATABASE_URL=(.+)/);
  if (match) {
    connectionString = match[1].trim();
  }
}

if (!connectionString) {
  console.error("Missing database connection string");
  process.exit(1);
}

async function executeCheckout(items, totalAmount) {
  const client = new Client({ connectionString });
  try {
    await client.connect();
    await client.query("BEGIN");

    // 1. Sort items by product.id to prevent parallel transaction deadlocks
    const sortedItems = [...items].sort((a, b) => a.product.id.localeCompare(b.product.id));

    // 2. Validate quantities
    for (const item of sortedItems) {
      if (!Number.isInteger(item.quantity) || item.quantity <= 0) {
        throw new Error("Invalid quantity");
      }
    }

    // 3. Lock products and verify stock/active status
    let subtotal = 0;
    for (const item of sortedItems) {
      const { rows } = await client.query(
        "SELECT stock, price, name, is_active FROM products WHERE id = $1 FOR UPDATE",
        [item.product.id],
      );
      if (rows.length === 0) {
        throw new Error("Product not found");
      }
      const dbProduct = rows[0];
      if (!dbProduct.is_active) {
        throw new Error(`Product ${dbProduct.name} is inactive`);
      }
      if (dbProduct.stock < item.quantity) {
        throw new Error(`Insufficient stock for ${dbProduct.name}`);
      }
      subtotal += Number(dbProduct.price) * item.quantity;
    }

    // 4. Verify total amount (mismatch check)
    if (Math.abs(subtotal - totalAmount) > 0.01) {
      throw new Error("Order total mismatch");
    }

    // 5. Insert order (removed manual stock update since decrement_stock_on_order trigger handles it)
    const orderResult = await client.query(
      `INSERT INTO orders (user_id, items, total_amount, shipping_address, payment_method, status) 
       VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
      [
        null,
        JSON.stringify(sortedItems),
        totalAmount,
        "Stress Test Shipping Address",
        "COD",
        "processing",
      ],
    );

    await client.query("COMMIT");
    return { success: true, orderId: orderResult.rows[0].id };
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    return { success: false, error: err.message };
  } finally {
    await client.end();
  }
}

async function setupTestProducts() {
  const client = new Client({ connectionString });
  await client.connect();

  console.log("Setting up test products...");

  // Find a valid user_id to satisfy not-null / foreign key constraint
  const checkUserRes = await client.query(
    "SELECT user_id FROM products WHERE user_id IS NOT NULL LIMIT 1",
  );
  let userId = checkUserRes.rows[0]?.user_id;
  if (!userId) {
    const userRes = await client.query("SELECT id FROM users LIMIT 1");
    userId = userRes.rows[0]?.id;
  }
  if (!userId) {
    throw new Error("Could not find any user in the database to associate test products with.");
  }

  // Clean up any old stress test products/orders just in case
  await client.query("DELETE FROM orders WHERE shipping_address = 'Stress Test Shipping Address'");
  await client.query("DELETE FROM products WHERE name LIKE 'Stress Test Product%'");

  // Create products
  const resX = await client.query(
    "INSERT INTO products (name, price, stock, is_active, user_id) VALUES ($1, $2, $3, $4, $5) RETURNING id",
    ["Stress Test Product X", 100, 5, true, userId],
  );
  const idX = resX.rows[0].id;

  const resA = await client.query(
    "INSERT INTO products (name, price, stock, is_active, user_id) VALUES ($1, $2, $3, $4, $5) RETURNING id",
    ["Stress Test Product A", 100, 20, true, userId],
  );
  const idA = resA.rows[0].id;

  const resB = await client.query(
    "INSERT INTO products (name, price, stock, is_active, user_id) VALUES ($1, $2, $3, $4, $5) RETURNING id",
    ["Stress Test Product B", 100, 20, true, userId],
  );
  const idB = resB.rows[0].id;

  await client.end();
  return { idX, idA, idB };
}

async function cleanupTestProducts() {
  const client = new Client({ connectionString });
  await client.connect();
  console.log("Cleaning up test products and orders...");
  await client.query("DELETE FROM orders WHERE shipping_address = 'Stress Test Shipping Address'");
  await client.query("DELETE FROM products WHERE name LIKE 'Stress Test Product%'");
  await client.end();
}

async function run() {
  const { idX, idA, idB } = await setupTestProducts();

  console.log(`Test Product IDs: \nX: ${idX}\nA: ${idA}\nB: ${idB}`);

  // --- Phase 1 ---
  console.log("\n--- Phase 1: 30 Concurrent Checkouts for Product X (Stock: 5) ---");
  const requests = [];
  for (let i = 0; i < 30; i++) {
    requests.push(
      executeCheckout([{ product: { id: idX, name: "Stress Test Product X" }, quantity: 1 }], 100),
    );
  }
  const results = await Promise.all(requests);

  const successes = results.filter((r) => r.success).length;
  const failures = results.filter((r) => !r.success).length;
  console.log(`Successes: ${successes}`);
  console.log(`Failures: ${failures}`);

  // Verify stock
  const checkClient = new Client({ connectionString });
  await checkClient.connect();
  const { rows } = await checkClient.query("SELECT stock FROM products WHERE id = $1", [idX]);
  const stockRemaining = rows[0].stock;
  await checkClient.end();

  console.log(`Product X stock remaining: ${stockRemaining}`);

  let phase1Passed = false;
  if (successes === 5 && failures === 25 && stockRemaining === 0) {
    console.log("✅ Phase 1 PASSED: Exactly 5 succeeded, 25 failed, and stock is 0.");
    phase1Passed = true;
  } else {
    console.log("❌ Phase 1 FAILED.");
  }

  // --- Phase 2 ---
  console.log("\n--- Phase 2: Concurrency & Deadlock Prevention (10 A->B and 10 B->A) ---");
  const deadlockRequests = [];

  // 10 requests for A then B
  for (let i = 0; i < 10; i++) {
    deadlockRequests.push(
      executeCheckout(
        [
          { product: { id: idA, name: "Stress Test Product A" }, quantity: 1 },
          { product: { id: idB, name: "Stress Test Product B" }, quantity: 1 },
        ],
        200,
      ),
    );
  }
  // 10 requests for B then A
  for (let i = 0; i < 10; i++) {
    deadlockRequests.push(
      executeCheckout(
        [
          { product: { id: idB, name: "Stress Test Product B" }, quantity: 1 },
          { product: { id: idA, name: "Stress Test Product A" }, quantity: 1 },
        ],
        200,
      ),
    );
  }

  const deadlockResults = await Promise.all(deadlockRequests);
  const deadlockSuccesses = deadlockResults.filter((r) => r.success).length;
  const deadlockFailures = deadlockResults.filter((r) => !r.success).length;

  console.log(`Successes: ${deadlockSuccesses}`);
  console.log(`Failures: ${deadlockFailures}`);

  let phase2Passed = false;
  if (deadlockSuccesses === 20 && deadlockFailures === 0) {
    console.log("✅ Phase 2 PASSED: All 20 concurrent transactions succeeded with no deadlocks.");
    phase2Passed = true;
  } else {
    console.log("❌ Phase 2 FAILED.");
    // Log errors for diagnosis
    deadlockResults.forEach((r, idx) => {
      if (!r.success) {
        console.error(`Request #${idx} failed: ${r.error}`);
      }
    });
  }

  await cleanupTestProducts();

  if (phase1Passed && phase2Passed) {
    console.log("\n🎉 ALL STRESS TESTS PASSED SUCCESSFULLY! 🎉\n");
    process.exit(0);
  } else {
    console.log("\n⚠️ SOME STRESS TESTS FAILED! ⚠️\n");
    process.exit(1);
  }
}

run().catch((err) => {
  console.error("Stress test runner encountered error:", err);
  process.exit(1);
});
