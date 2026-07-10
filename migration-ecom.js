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
      -- Make Products public again for E-commerce viewing
      DROP POLICY IF EXISTS "Users can select own products" ON products;
      CREATE POLICY "Products viewable by public" ON products FOR SELECT USING (true);

      -- Add new columns to products
      ALTER TABLE products 
        ADD COLUMN IF NOT EXISTS compare_price NUMERIC,
        ADD COLUMN IF NOT EXISTS images TEXT[],
        ADD COLUMN IF NOT EXISTS badge TEXT,
        ADD COLUMN IF NOT EXISTS stock INT DEFAULT 10,
        ADD COLUMN IF NOT EXISTS is_active BOOLEAN DEFAULT true,
        ADD COLUMN IF NOT EXISTS is_featured BOOLEAN DEFAULT false,
        ADD COLUMN IF NOT EXISTS sku TEXT;

      -- Orders Table
      CREATE TABLE IF NOT EXISTS orders (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id UUID NOT NULL,
        items JSONB NOT NULL,
        total_amount NUMERIC NOT NULL,
        shipping_address TEXT NOT NULL,
        status TEXT DEFAULT 'pending',
        tracking_id TEXT,
        payment_method TEXT,
        payment_status TEXT DEFAULT 'unpaid',
        trashed_at TIMESTAMP WITH TIME ZONE,
        created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
      );

      -- Incomplete Orders
      CREATE TABLE IF NOT EXISTS incomplete_orders (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id UUID,
        customer_name TEXT,
        customer_email TEXT,
        customer_phone TEXT,
        items JSONB,
        cart_total NUMERIC,
        status TEXT DEFAULT 'incomplete',
        completeness INT DEFAULT 0,
        recovered_order_id UUID REFERENCES orders(id),
        created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
      );

      -- Coupons
      CREATE TABLE IF NOT EXISTS coupons (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        code TEXT UNIQUE NOT NULL,
        type TEXT NOT NULL,
        value NUMERIC NOT NULL,
        minimum_spend NUMERIC,
        usage_limit INT,
        used_count INT DEFAULT 0,
        valid_until TIMESTAMP WITH TIME ZONE,
        is_active BOOLEAN DEFAULT true,
        created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
      );

      -- Delivery Zones
      CREATE TABLE IF NOT EXISTS delivery_zones (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        zone_name TEXT NOT NULL,
        charge NUMERIC NOT NULL,
        estimated_days TEXT,
        is_active BOOLEAN DEFAULT true,
        created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
      );

      -- Wishlists
      CREATE TABLE IF NOT EXISTS wishlists (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id UUID NOT NULL,
        product_id UUID NOT NULL REFERENCES products(id) ON DELETE CASCADE,
        created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
        UNIQUE(user_id, product_id)
      );

      -- Reviews
      CREATE TABLE IF NOT EXISTS reviews (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        product_id UUID NOT NULL REFERENCES products(id) ON DELETE CASCADE,
        user_id UUID NOT NULL,
        rating INT NOT NULL CHECK (rating >= 1 AND rating <= 5),
        comment TEXT,
        created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
      );

      -- Setup RLS
      ALTER TABLE wishlists ENABLE ROW LEVEL SECURITY;
      DROP POLICY IF EXISTS "Wishlists viewable by owner" ON wishlists;
      DROP POLICY IF EXISTS "Wishlists insertable by owner" ON wishlists;
      DROP POLICY IF EXISTS "Wishlists deletable by owner" ON wishlists;
      CREATE POLICY "Wishlists viewable by owner" ON wishlists FOR SELECT USING (auth.uid() = user_id);
      CREATE POLICY "Wishlists insertable by owner" ON wishlists FOR INSERT WITH CHECK (auth.uid() = user_id);
      CREATE POLICY "Wishlists deletable by owner" ON wishlists FOR DELETE USING (auth.uid() = user_id);

      ALTER TABLE orders ENABLE ROW LEVEL SECURITY;
      DROP POLICY IF EXISTS "Orders viewable by owner" ON orders;
      DROP POLICY IF EXISTS "Orders insertable by owner" ON orders;
      CREATE POLICY "Orders viewable by owner" ON orders FOR SELECT USING (auth.uid() = user_id);
      CREATE POLICY "Orders insertable by owner" ON orders FOR INSERT WITH CHECK (auth.uid() = user_id);

      ALTER TABLE coupons ENABLE ROW LEVEL SECURITY;
      DROP POLICY IF EXISTS "Coupons viewable by public" ON coupons;
      CREATE POLICY "Coupons viewable by public" ON coupons FOR SELECT USING (is_active = true);

      ALTER TABLE delivery_zones ENABLE ROW LEVEL SECURITY;
      DROP POLICY IF EXISTS "Delivery zones viewable by public" ON delivery_zones;
      CREATE POLICY "Delivery zones viewable by public" ON delivery_zones FOR SELECT USING (is_active = true);

      ALTER TABLE reviews ENABLE ROW LEVEL SECURITY;
      DROP POLICY IF EXISTS "Reviews viewable by public" ON reviews;
      DROP POLICY IF EXISTS "Reviews insertable by owner" ON reviews;
      CREATE POLICY "Reviews viewable by public" ON reviews FOR SELECT USING (true);
      CREATE POLICY "Reviews insertable by owner" ON reviews FOR INSERT WITH CHECK (auth.uid() = user_id);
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
