import { createClient } from "@insforge/sdk";
import pg from "pg";
const { Client } = pg;

const insforgeUrl = "https://tpgs5a5v.us-east.insforge.app";
const insforgeAnonKey = "anon_b042c4a3d0c22b0372e3e88143a434c85bc582c41ed3237bd6e22589e6b4173d";
const connectionString =
  "postgresql://postgres:303e6c20a88e5e760d25701c650cb80e@tpgs5a5v.us-east.database.insforge.app:5432/insforge?sslmode=require";

async function testAdmin() {
  const adminClient = createClient({ baseUrl: insforgeUrl, anonKey: insforgeAnonKey });
  await adminClient.auth.signInWithPassword({
    email: "asmani027bd@gmail.com",
    password: "rabul123",
  });

  const client = new Client({ connectionString });
  await client.connect();

  // Re-apply the (SELECT auth.uid()) policy
  await client.query(`
    DROP POLICY IF EXISTS "Orders editable by admins" ON public.orders;
    CREATE POLICY "Orders editable by admins" ON public.orders FOR UPDATE USING (EXISTS (SELECT 1 FROM admins WHERE admins.user_id = (SELECT auth.uid())));
  `);

  const insertRes = await client.query(`
    INSERT INTO orders (user_id, items, total_amount, shipping_address, payment_method, status)
    VALUES (null, '[]', 20.00, 'Dhaka', 'COD', 'pending')
    RETURNING id;
  `);
  const orderId = insertRes.rows[0].id;

  const { data: updated, error: updErr } = await adminClient.database
    .from("orders")
    .update({ status: "processing" })
    .eq("id", orderId)
    .select();
  console.log("Update result with (SELECT auth.uid()):", updated, updErr);

  await client.query("DELETE FROM orders WHERE id = $1", [orderId]);
  await client.end();
}

testAdmin();
