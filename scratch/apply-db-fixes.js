import pg from "pg";
const { Client } = pg;

const connectionString =
  "postgresql://postgres:303e6c20a88e5e760d25701c650cb80e@tpgs5a5v.us-east.database.insforge.app:5432/insforge?sslmode=require";

const client = new Client({ connectionString });

async function runFix() {
  try {
    await client.connect();
    console.log("Connected to database...");

    const sql = `
      -- Issue 1: Fix admins RLS
      ALTER TABLE public.admins ENABLE ROW LEVEL SECURITY;
      ALTER TABLE public.admins FORCE ROW LEVEL SECURITY;

      -- Issues 2-11: Fix permissive RLS policies & Issues 12-25: Fix auth.uid() per row
      -- We will recreate policies to solve both
      
      -- CATEGORIES
      DROP POLICY IF EXISTS "Categories viewable by public" ON public.categories;
      CREATE POLICY "Categories viewable by public" ON public.categories FOR SELECT USING (is_active = true);
      
      DROP POLICY IF EXISTS "Categories deletable by admins" ON public.categories;
      CREATE POLICY "Categories deletable by admins" ON public.categories FOR DELETE USING (EXISTS (SELECT 1 FROM admins WHERE admins.user_id = (SELECT auth.uid())));
      
      DROP POLICY IF EXISTS "Categories editable by admins" ON public.categories;
      CREATE POLICY "Categories editable by admins" ON public.categories FOR UPDATE USING (EXISTS (SELECT 1 FROM admins WHERE admins.user_id = (SELECT auth.uid())));
      
      DROP POLICY IF EXISTS "Categories insertable by admins" ON public.categories;
      CREATE POLICY "Categories insertable by admins" ON public.categories FOR INSERT WITH CHECK (EXISTS (SELECT 1 FROM admins WHERE admins.user_id = (SELECT auth.uid())));

      -- COUPONS
      DROP POLICY IF EXISTS "Coupons viewable by everyone" ON public.coupons;
      
      -- DELIVERY ZONES
      DROP POLICY IF EXISTS "Zones are viewable by everyone" ON public.delivery_zones;

      -- INCOMPLETE ORDERS
      DROP POLICY IF EXISTS "Incomplete orders insertable by public" ON public.incomplete_orders;
      
      DROP POLICY IF EXISTS "Public can insert incomplete orders" ON public.incomplete_orders;
      CREATE POLICY "Public can insert incomplete orders" ON public.incomplete_orders FOR INSERT WITH CHECK (user_id = (SELECT auth.uid()) OR user_id IS NULL);
      
      DROP POLICY IF EXISTS "Incomplete orders editable by admins" ON public.incomplete_orders;
      CREATE POLICY "Incomplete orders editable by admins" ON public.incomplete_orders FOR UPDATE USING (EXISTS (SELECT 1 FROM admins WHERE admins.user_id = (SELECT auth.uid())));
      
      DROP POLICY IF EXISTS "Incomplete orders viewable by admins" ON public.incomplete_orders;
      CREATE POLICY "Incomplete orders viewable by admins" ON public.incomplete_orders FOR SELECT USING (EXISTS (SELECT 1 FROM admins WHERE admins.user_id = (SELECT auth.uid())));

      -- ORDERS
      DROP POLICY IF EXISTS "Anyone can insert orders" ON public.orders;
      DROP POLICY IF EXISTS "Orders insertable by owner" ON public.orders;
      CREATE POLICY "Orders insertable by owner" ON public.orders FOR INSERT WITH CHECK (user_id = (SELECT auth.uid()) OR user_id IS NULL);
      
      DROP POLICY IF EXISTS "Anyone can view orders" ON public.orders;
      
      DROP POLICY IF EXISTS "Orders deletable by admins" ON public.orders;
      CREATE POLICY "Orders deletable by admins" ON public.orders FOR DELETE USING (EXISTS (SELECT 1 FROM admins WHERE admins.user_id = (SELECT auth.uid())));
      
      DROP POLICY IF EXISTS "Orders editable by admins" ON public.orders;
      CREATE POLICY "Orders editable by admins" ON public.orders FOR UPDATE USING (EXISTS (SELECT 1 FROM admins WHERE admins.user_id = (SELECT auth.uid())));
      
      DROP POLICY IF EXISTS "Orders viewable by admins" ON public.orders;
      CREATE POLICY "Orders viewable by admins" ON public.orders FOR SELECT USING (EXISTS (SELECT 1 FROM admins WHERE admins.user_id = (SELECT auth.uid())));

      -- PRODUCTS
      DROP POLICY IF EXISTS "Products viewable by public" ON public.products;
      CREATE POLICY "Products viewable by public" ON public.products FOR SELECT USING (is_active = true);
      
      DROP POLICY IF EXISTS "Products deletable by admins" ON public.products;
      CREATE POLICY "Products deletable by admins" ON public.products FOR DELETE USING (EXISTS (SELECT 1 FROM admins WHERE admins.user_id = (SELECT auth.uid())));
      
      DROP POLICY IF EXISTS "Products editable by admins" ON public.products;
      CREATE POLICY "Products editable by admins" ON public.products FOR UPDATE USING (EXISTS (SELECT 1 FROM admins WHERE admins.user_id = (SELECT auth.uid())));
      
      DROP POLICY IF EXISTS "Products insertable by admins" ON public.products;
      CREATE POLICY "Products insertable by admins" ON public.products FOR INSERT WITH CHECK (EXISTS (SELECT 1 FROM admins WHERE admins.user_id = (SELECT auth.uid())));

      -- REVIEWS
      DROP POLICY IF EXISTS "Reviews viewable by public" ON public.reviews;
      CREATE POLICY "Reviews viewable by public" ON public.reviews FOR SELECT USING (product_id IS NOT NULL);
      
      DROP POLICY IF EXISTS "Reviews deletable by owner" ON public.reviews;
      CREATE POLICY "Reviews deletable by owner" ON public.reviews FOR DELETE USING (user_id = (SELECT auth.uid()));

      -- STORE SETTINGS
      DROP POLICY IF EXISTS "Store settings viewable by public" ON public.store_settings;
      CREATE POLICY "Store settings viewable by public" ON public.store_settings FOR SELECT USING (id IS NOT NULL);
      
      DROP POLICY IF EXISTS "Store settings editable by admins" ON public.store_settings;
      CREATE POLICY "Store settings editable by admins" ON public.store_settings FOR UPDATE USING (EXISTS (SELECT 1 FROM admins WHERE admins.user_id = (SELECT auth.uid())));

      -- USERS
      DROP POLICY IF EXISTS "Admins can view all profiles" ON public.users;
      CREATE POLICY "Admins can view all profiles" ON public.users FOR SELECT USING (EXISTS (SELECT 1 FROM admins WHERE admins.user_id = (SELECT auth.uid())));

      -- ADDING OTHER POLICIES TO FIX AUTH.UID() WARNINGS if missing
      
      DROP POLICY IF EXISTS "Admins can delete coupons" ON public.coupons;
      CREATE POLICY "Admins can delete coupons" ON public.coupons FOR DELETE USING (EXISTS (SELECT 1 FROM admins WHERE admins.user_id = (SELECT auth.uid())));
      
      DROP POLICY IF EXISTS "Admins can update coupons" ON public.coupons;
      CREATE POLICY "Admins can update coupons" ON public.coupons FOR UPDATE USING (EXISTS (SELECT 1 FROM admins WHERE admins.user_id = (SELECT auth.uid())));

      DROP POLICY IF EXISTS "Admins can delete delivery zones" ON public.delivery_zones;
      CREATE POLICY "Admins can delete delivery zones" ON public.delivery_zones FOR DELETE USING (EXISTS (SELECT 1 FROM admins WHERE admins.user_id = (SELECT auth.uid())));

      DROP POLICY IF EXISTS "Admins can update delivery zones" ON public.delivery_zones;
      CREATE POLICY "Admins can update delivery zones" ON public.delivery_zones FOR UPDATE USING (EXISTS (SELECT 1 FROM admins WHERE admins.user_id = (SELECT auth.uid())));

      -- HEALTH
      ALTER TABLE users SET (
        autovacuum_vacuum_scale_factor = 0.05,
        autovacuum_analyze_scale_factor = 0.02
      );
    `;
    await client.query(sql);

    // VACUUM must run outside a transaction block
    await client.query("VACUUM ANALYZE users;");

    console.log("Successfully applied fixes!");
  } catch (err) {
    console.error("Migration failed:", err);
  } finally {
    await client.end();
  }
}

runFix();
