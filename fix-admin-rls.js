import pg from "pg";

const { Client } = pg;

const connectionString =
  "postgresql://postgres:303e6c20a88e5e760d25701c650cb80e@tpgs5a5v.us-east.database.insforge.app:5432/insforge?sslmode=require";

const client = new Client({ connectionString });

async function fixRLS() {
  try {
    await client.connect();
    console.log("Connected to database. Fixing RLS and Constraints...");

    // 1. Make orders.user_id nullable to allow guest cart recovery
    await client.query(`
      ALTER TABLE orders ALTER COLUMN user_id DROP NOT NULL;
    `);
    console.log("Made orders.user_id nullable.");

    // 2. Enable RLS on incomplete_orders
    await client.query(`
      ALTER TABLE incomplete_orders ENABLE ROW LEVEL SECURITY;
      DROP POLICY IF EXISTS "Incomplete orders insertable by public" ON incomplete_orders;
      DROP POLICY IF EXISTS "Incomplete orders viewable by admins" ON incomplete_orders;
      DROP POLICY IF EXISTS "Incomplete orders editable by admins" ON incomplete_orders;
      
      -- Public can insert (e.g. guests abandoning cart)
      CREATE POLICY "Incomplete orders insertable by public" ON incomplete_orders FOR INSERT WITH CHECK (true);
      -- Admins can do everything
      CREATE POLICY "Incomplete orders viewable by admins" ON incomplete_orders FOR SELECT USING (
        EXISTS (SELECT 1 FROM admins WHERE user_id = auth.uid())
      );
      CREATE POLICY "Incomplete orders editable by admins" ON incomplete_orders FOR UPDATE USING (
        EXISTS (SELECT 1 FROM admins WHERE user_id = auth.uid())
      );
    `);
    console.log("Fixed incomplete_orders RLS.");

    // 3. Add Admin policies to orders
    await client.query(`
      DROP POLICY IF EXISTS "Orders viewable by admins" ON orders;
      DROP POLICY IF EXISTS "Orders insertable by admins" ON orders;
      DROP POLICY IF EXISTS "Orders editable by admins" ON orders;
      DROP POLICY IF EXISTS "Orders deletable by admins" ON orders;

      CREATE POLICY "Orders viewable by admins" ON orders FOR SELECT USING (
        EXISTS (SELECT 1 FROM admins WHERE user_id = auth.uid())
      );
      CREATE POLICY "Orders insertable by admins" ON orders FOR INSERT WITH CHECK (
        EXISTS (SELECT 1 FROM admins WHERE user_id = auth.uid())
      );
      CREATE POLICY "Orders editable by admins" ON orders FOR UPDATE USING (
        EXISTS (SELECT 1 FROM admins WHERE user_id = auth.uid())
      );
      CREATE POLICY "Orders deletable by admins" ON orders FOR DELETE USING (
        EXISTS (SELECT 1 FROM admins WHERE user_id = auth.uid())
      );
    `);
    console.log("Fixed orders RLS for admins.");

    // 4. Products Admin Policies (if missing)
    await client.query(`
      DROP POLICY IF EXISTS "Products insertable by admins" ON products;
      DROP POLICY IF EXISTS "Products editable by admins" ON products;
      DROP POLICY IF EXISTS "Products deletable by admins" ON products;

      CREATE POLICY "Products insertable by admins" ON products FOR INSERT WITH CHECK (
        EXISTS (SELECT 1 FROM admins WHERE user_id = auth.uid())
      );
      CREATE POLICY "Products editable by admins" ON products FOR UPDATE USING (
        EXISTS (SELECT 1 FROM admins WHERE user_id = auth.uid())
      );
      CREATE POLICY "Products deletable by admins" ON products FOR DELETE USING (
        EXISTS (SELECT 1 FROM admins WHERE user_id = auth.uid())
      );
    `);
    console.log("Fixed products RLS for admins.");

    console.log("All fixes applied successfully!");
  } catch (err) {
    console.error("Failed to fix RLS:", err);
  } finally {
    await client.end();
  }
}

fixRLS();
