import { createClient } from "@insforge/sdk";

const insforgeUrl = "https://tpgs5a5v.us-east.insforge.app";
const insforgeAnonKey = "anon_b042c4a3d0c22b0372e3e88143a434c85bc582c41ed3237bd6e22589e6b4173d";

const insforge = createClient({ baseUrl: insforgeUrl, anonKey: insforgeAnonKey });

async function e2eTest() {
  console.log("Starting E2E Flow Simulation...");
  const testEmail = "asmani027bd@gmail.com";
  const password = "rabbul123";

  try {
    // Auto-confirm the email via direct DB access for the test user
    console.log(`[0] Auto-confirming email for: ${testEmail}`);
    const pg = await import("pg");
    const client = new pg.default.Client({
      connectionString:
        "postgresql://postgres:303e6c20a88e5e760d25701c650cb80e@tpgs5a5v.us-east.database.insforge.app:5432/insforge?sslmode=require",
    });
    await client.connect();
    await client.query("UPDATE auth.users SET email_verified = true WHERE email = $1", [testEmail]);
    await client.end();

    console.log(`[1] Signing in with test user: ${testEmail}`);
    const { data: signInData, error: signInErr } = await insforge.auth.signInWithPassword({
      email: testEmail,
      password: password,
    });

    if (signInErr) throw signInErr;
    console.log(`[1] User signed in successfully. ID: ${signInData.user.id}`);

    if (signInErr) throw signInErr;
    console.log(`[1] User signed in successfully. ID: ${signInData.user.id}`);

    // 2. Fetch products
    console.log("[2] Fetching active products from Shop...");
    const { data: products, error: prodErr } = await insforge.database
      .from("products")
      .select("*")
      .eq("is_active", true)
      .limit(10);

    if (prodErr) throw prodErr;
    console.log(`[2] Found ${products.length} products to choose from.`);

    // 3. Simulate adding to cart (select 7 random products)
    const cartItems = [];
    let cartTotal = 0;

    const itemsToBuy = products.slice(0, 7);
    console.log(`[3] Adding ${itemsToBuy.length} items to cart...`);

    for (const p of itemsToBuy) {
      const qty = Math.floor(Math.random() * 2) + 1; // 1 or 2
      cartItems.push({
        product: p,
        quantity: qty,
      });
      cartTotal += Number(p.price) * qty;
      console.log(`    - Added ${qty}x ${p.name} ($${p.price})`);
    }

    console.log(`[3] Cart Total: $${cartTotal.toFixed(2)}`);

    // 4. Place the order
    console.log("[4] Placing Order...");
    const { data: orderData, error: orderErr } = await insforge.database
      .from("orders")
      .insert({
        user_id: signInData.user.id,
        items: cartItems,
        total_amount: cartTotal,
        shipping_address: "123 Automation Lane, Test City, 99999",
        payment_method: "E2E Automated Script",
        status: "processing",
      })
      .select()
      .single();

    if (orderErr) throw orderErr;
    console.log(`[4] Order placed successfully! Order ID: ${orderData.id}`);

    // 5. Verify the order is readable by the user
    console.log("[5] Verifying user can read their own order...");
    const { data: verifyOrder, error: verifyErr } = await insforge.database
      .from("orders")
      .select("*")
      .eq("id", orderData.id)
      .single();

    if (verifyErr) throw verifyErr;
    console.log(`[5] Verification passed. User read order for $${verifyOrder.total_amount}`);

    console.log("E2E TEST COMPLETED SUCCESSFULLY! ✅");
  } catch (err) {
    console.error("E2E TEST FAILED! ❌", err);
  }
}

e2eTest();
