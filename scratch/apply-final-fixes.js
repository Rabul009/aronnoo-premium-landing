import pg from "pg";
const { Client } = pg;

const connectionString =
  "postgresql://postgres:303e6c20a88e5e760d25701c650cb80e@tpgs5a5v.us-east.database.insforge.app:5432/insforge?sslmode=require";

async function applyFixes() {
  const client = new Client({ connectionString });

  try {
    await client.connect();

    console.log("Creating is_admin() function...");
    await client.query(`
      CREATE OR REPLACE FUNCTION public.is_admin()
      RETURNS boolean AS $$
        SELECT EXISTS (
          SELECT 1 FROM public.admins 
          WHERE user_id = (SELECT auth.uid())
        );
      $$ LANGUAGE sql STABLE SECURITY DEFINER;
    `);

    console.log("Updating admin RLS policies...");
    const policiesToUpdate = [
      { table: "users", name: "Admins can view all profiles", type: "SELECT" },
      { table: "categories", name: "Categories deletable by admins", type: "DELETE" },
      { table: "categories", name: "Categories editable by admins", type: "UPDATE" },
      { table: "coupons", name: "Admins can delete coupons", type: "DELETE" },
      { table: "coupons", name: "Admins can update coupons", type: "UPDATE" },
      { table: "delivery_zones", name: "Admins can delete delivery zones", type: "DELETE" },
      { table: "delivery_zones", name: "Admins can update delivery zones", type: "UPDATE" },
      { table: "store_settings", name: "Store settings editable by admins", type: "UPDATE" },
    ];

    for (const p of policiesToUpdate) {
      await client.query(`DROP POLICY IF EXISTS "${p.name}" ON public.${p.table};`);
      await client.query(`
        CREATE POLICY "${p.name}" ON public.${p.table} 
        FOR ${p.type} 
        USING (public.is_admin());
      `);
      console.log(`Updated policy: ${p.name}`);
    }

    // Also update the 'Orders editable by admins' and 'Orders viewable by admins' just in case the advisor flags them later
    console.log("Updating orders admin RLS policies...");
    await client.query(`DROP POLICY IF EXISTS "Orders viewable by admins" ON public.orders;`);
    await client.query(`
      CREATE POLICY "Orders viewable by admins" ON public.orders 
      FOR SELECT 
      USING (public.is_admin());
    `);

    await client.query(`DROP POLICY IF EXISTS "Orders editable by admins" ON public.orders;`);
    await client.query(`
      CREATE POLICY "Orders editable by admins" ON public.orders 
      FOR UPDATE 
      USING (public.is_admin());
    `);

    console.log("Creating index on reviews.user_id...");
    await client.query(`
      CREATE INDEX IF NOT EXISTS idx_reviews_user_id ON public.reviews(user_id);
    `);

    console.log("Updating admins table policies...");
    await client.query(`
      CREATE POLICY "Admins can insert own record" ON public.admins FOR INSERT WITH CHECK (user_id = (SELECT auth.uid()));
    `);
    await client.query(`
      CREATE POLICY "Admins can update own record" ON public.admins FOR UPDATE USING (user_id = (SELECT auth.uid()));
    `);
    await client.query(`
      CREATE POLICY "Admins can delete own record" ON public.admins FOR DELETE USING (user_id = (SELECT auth.uid()));
    `);

    console.log("Setting autovacuum options for users...");
    await client.query(`
      ALTER TABLE users SET (
        autovacuum_vacuum_scale_factor = 0.05,
        autovacuum_analyze_scale_factor = 0.02
      );
    `);

    console.log("All fixes applied successfully.");
  } catch (err) {
    console.error("Error applying fixes:", err.message);
  } finally {
    await client.end();
  }

  // Vacuum must run outside the transaction block, we can just run it in a separate client session but without a block. Actually `client.query` doesn't wrap in transaction by default unless we do BEGIN, so it should be fine. But VACUUM cannot run if there's any active transaction snapshot.
  const vacClient = new Client({ connectionString });
  try {
    await vacClient.connect();
    console.log("Running VACUUM ANALYZE users...");
    await vacClient.query("VACUUM ANALYZE users;");
    console.log("Vacuum complete.");
  } catch (err) {
    console.error("Vacuum failed:", err.message);
  } finally {
    await vacClient.end();
  }
}

applyFixes();
