import pg from "pg";
const { Client } = pg;

const connectionString =
  "postgresql://postgres:303e6c20a88e5e760d25701c650cb80e@tpgs5a5v.us-east.database.insforge.app:5432/insforge?sslmode=require";
const client = new Client({ connectionString });

async function migrate() {
  try {
    await client.connect();

    const sql = `
      CREATE TABLE IF NOT EXISTS categories (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        name TEXT NOT NULL,
        slug TEXT UNIQUE NOT NULL,
        image_url TEXT,
        is_active BOOLEAN DEFAULT true,
        created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
      );

      ALTER TABLE categories ENABLE ROW LEVEL SECURITY;
      
      DROP POLICY IF EXISTS "Categories viewable by public" ON categories;
      CREATE POLICY "Categories viewable by public" ON categories FOR SELECT USING (true);
      
      DROP POLICY IF EXISTS "Categories insertable by admins" ON categories;
      CREATE POLICY "Categories insertable by admins" ON categories FOR INSERT WITH CHECK (EXISTS ( SELECT 1 FROM admins WHERE admins.user_id = auth.uid() ));
      
      DROP POLICY IF EXISTS "Categories editable by admins" ON categories;
      CREATE POLICY "Categories editable by admins" ON categories FOR UPDATE USING (EXISTS ( SELECT 1 FROM admins WHERE admins.user_id = auth.uid() ));
      
      DROP POLICY IF EXISTS "Categories deletable by admins" ON categories;
      CREATE POLICY "Categories deletable by admins" ON categories FOR DELETE USING (EXISTS ( SELECT 1 FROM admins WHERE admins.user_id = auth.uid() ));
    `;

    await client.query(sql);
    console.log("Categories migration successful!");

    // Seed some categories
    const seed = `
      INSERT INTO categories (name, slug, image_url) VALUES 
      ('Women Fashion', 'women-fashion', '/images/categories/women.png'),
      ('Men Fashion', 'men-fashion', '/images/categories/men.png'),
      ('Beauty & Skincare', 'beauty-skincare', '/images/categories/beauty.png'),
      ('Home & Decor', 'home-decor', '/images/categories/home.png'),
      ('Tech & Gadgets', 'tech-gadgets', '/images/categories/tech.png'),
      ('Accessories', 'accessories', '/images/categories/accessories.png')
      ON CONFLICT (slug) DO NOTHING;
    `;
    await client.query(seed);
    console.log("Seeded categories");
  } catch (err) {
    console.error(err);
  } finally {
    await client.end();
  }
}

migrate();
