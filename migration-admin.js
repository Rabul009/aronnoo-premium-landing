import pg from "pg";
const { Client } = pg;

const connectionString =
  "postgresql://postgres:303e6c20a88e5e760d25701c650cb80e@tpgs5a5v.us-east.database.insforge.app:5432/insforge?sslmode=require";

const client = new Client({ connectionString });

async function runMigration() {
  try {
    await client.connect();
    console.log("Connected to database...");

    const sql = `
      -- 1. Create Admins Table
      CREATE TABLE IF NOT EXISTS admins (
        user_id UUID PRIMARY KEY,
        created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
      );

      -- Seed an initial admin user if needed (Optional: we can leave it empty and manually add)

      -- 2. Update RLS on Products
      DROP POLICY IF EXISTS "Admins can insert products" ON products;
      DROP POLICY IF EXISTS "Admins can update products" ON products;
      DROP POLICY IF EXISTS "Admins can delete products" ON products;
      CREATE POLICY "Admins can insert products" ON products FOR INSERT WITH CHECK (EXISTS (SELECT 1 FROM admins WHERE user_id = auth.uid()));
      CREATE POLICY "Admins can update products" ON products FOR UPDATE USING (EXISTS (SELECT 1 FROM admins WHERE user_id = auth.uid()));
      CREATE POLICY "Admins can delete products" ON products FOR DELETE USING (EXISTS (SELECT 1 FROM admins WHERE user_id = auth.uid()));

      -- 3. Update RLS on Orders
      DROP POLICY IF EXISTS "Admins can view all orders" ON orders;
      DROP POLICY IF EXISTS "Admins can update orders" ON orders;
      DROP POLICY IF EXISTS "Admins can delete orders" ON orders;
      CREATE POLICY "Admins can view all orders" ON orders FOR SELECT USING (EXISTS (SELECT 1 FROM admins WHERE user_id = auth.uid()));
      CREATE POLICY "Admins can update orders" ON orders FOR UPDATE USING (EXISTS (SELECT 1 FROM admins WHERE user_id = auth.uid()));
      CREATE POLICY "Admins can delete orders" ON orders FOR DELETE USING (EXISTS (SELECT 1 FROM admins WHERE user_id = auth.uid()));

      -- 4. Update RLS on Coupons
      DROP POLICY IF EXISTS "Admins can insert coupons" ON coupons;
      DROP POLICY IF EXISTS "Admins can update coupons" ON coupons;
      DROP POLICY IF EXISTS "Admins can delete coupons" ON coupons;
      CREATE POLICY "Admins can insert coupons" ON coupons FOR INSERT WITH CHECK (EXISTS (SELECT 1 FROM admins WHERE user_id = auth.uid()));
      CREATE POLICY "Admins can update coupons" ON coupons FOR UPDATE USING (EXISTS (SELECT 1 FROM admins WHERE user_id = auth.uid()));
      CREATE POLICY "Admins can delete coupons" ON coupons FOR DELETE USING (EXISTS (SELECT 1 FROM admins WHERE user_id = auth.uid()));

      -- 5. Update RLS on Delivery Zones
      DROP POLICY IF EXISTS "Admins can insert delivery zones" ON delivery_zones;
      DROP POLICY IF EXISTS "Admins can update delivery zones" ON delivery_zones;
      DROP POLICY IF EXISTS "Admins can delete delivery zones" ON delivery_zones;
      CREATE POLICY "Admins can insert delivery zones" ON delivery_zones FOR INSERT WITH CHECK (EXISTS (SELECT 1 FROM admins WHERE user_id = auth.uid()));
      CREATE POLICY "Admins can update delivery zones" ON delivery_zones FOR UPDATE USING (EXISTS (SELECT 1 FROM admins WHERE user_id = auth.uid()));
      CREATE POLICY "Admins can delete delivery zones" ON delivery_zones FOR DELETE USING (EXISTS (SELECT 1 FROM admins WHERE user_id = auth.uid()));

      -- 6. Setup Incomplete Orders (Abandoned Carts) RLS
      ALTER TABLE incomplete_orders ENABLE ROW LEVEL SECURITY;
      DROP POLICY IF EXISTS "Public can insert incomplete orders" ON incomplete_orders;
      DROP POLICY IF EXISTS "Admins can view incomplete orders" ON incomplete_orders;
      DROP POLICY IF EXISTS "Admins can update incomplete orders" ON incomplete_orders;
      CREATE POLICY "Public can insert incomplete orders" ON incomplete_orders FOR INSERT WITH CHECK (true);
      CREATE POLICY "Admins can view incomplete orders" ON incomplete_orders FOR SELECT USING (EXISTS (SELECT 1 FROM admins WHERE user_id = auth.uid()));
      CREATE POLICY "Admins can update incomplete orders" ON incomplete_orders FOR UPDATE USING (EXISTS (SELECT 1 FROM admins WHERE user_id = auth.uid()));
    `;

    await client.query(sql);
    console.log("Migration successful!");
  } catch (err) {
    console.error("Migration failed:", err);
  } finally {
    await client.end();
  }
}

runMigration();
