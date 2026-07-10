import pg from "pg";
const { Client } = pg;

const connectionString =
  "postgresql://postgres:303e6c20a88e5e760d25701c650cb80e@tpgs5a5v.us-east.database.insforge.app:5432/insforge?sslmode=require";

const client = new Client({ connectionString });

async function fixOrders() {
  try {
    await client.connect();

    // We need to allow guest checkout to retrieve the inserted order via RETURNING *.
    // Previously we had USING (true) which was insecure.
    // We will change it to USING (user_id = (SELECT auth.uid()) OR user_id IS NULL)

    await client.query(`
      DROP POLICY IF EXISTS "Orders viewable by owner" ON public.orders;
      CREATE POLICY "Orders viewable by owner" ON public.orders FOR SELECT USING (
        user_id = (SELECT auth.uid()) OR user_id IS NULL
      );
    `);

    console.log("Updated orders SELECT policy for guest checkouts.");
  } catch (err) {
    console.error(err);
  } finally {
    await client.end();
  }
}

fixOrders();
