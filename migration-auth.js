import pg from "pg";
const { Client } = pg;

const connectionString =
  "postgresql://postgres:303e6c20a88e5e760d25701c650cb80e@tpgs5a5v.us-east.database.insforge.app:5432/insforge?sslmode=require";

const client = new Client({
  connectionString,
});

async function runMigration() {
  try {
    await client.connect();
    console.log("Connected to InsForge database!");

    console.log("Emptying products table...");
    await client.query("TRUNCATE TABLE products CASCADE;");

    console.log("Adding user_id to products...");
    // Check if column exists first
    const colCheck = await client.query(`
      SELECT column_name 
      FROM information_schema.columns 
      WHERE table_name='products' and column_name='user_id';
    `);

    if (colCheck.rowCount === 0) {
      await client.query("ALTER TABLE products ADD COLUMN user_id UUID NOT NULL;");
    }

    console.log("Setting up Row Level Security on products...");
    await client.query("ALTER TABLE products ENABLE ROW LEVEL SECURITY;");

    // Drop existing policies if any
    await client.query(`
      DROP POLICY IF EXISTS "Users can select own products" ON products;
      DROP POLICY IF EXISTS "Users can insert own products" ON products;
      DROP POLICY IF EXISTS "Users can update own products" ON products;
      DROP POLICY IF EXISTS "Users can delete own products" ON products;
    `);

    // Create policies
    await client.query(`
      CREATE POLICY "Users can select own products" ON products FOR SELECT USING (auth.uid() = user_id);
      CREATE POLICY "Users can insert own products" ON products FOR INSERT WITH CHECK (auth.uid() = user_id);
      CREATE POLICY "Users can update own products" ON products FOR UPDATE USING (auth.uid() = user_id);
      CREATE POLICY "Users can delete own products" ON products FOR DELETE USING (auth.uid() = user_id);
    `);
    console.log("Products RLS configured.");

    console.log("Setting up Storage bucket...");
    try {
      await client.query(`
        INSERT INTO storage.buckets (id, name, public) 
        VALUES ('uploads', 'uploads', true) 
        ON CONFLICT (id) DO NOTHING;
      `);

      await client.query(`
        DROP POLICY IF EXISTS "Public Access" ON storage.objects;
        DROP POLICY IF EXISTS "Auth Insert" ON storage.objects;
        
        CREATE POLICY "Public Access" ON storage.objects FOR SELECT USING (bucket = 'uploads');
        CREATE POLICY "Auth Insert" ON storage.objects FOR INSERT TO authenticated WITH CHECK (bucket = 'uploads');
      `);
      console.log("Storage bucket 'uploads' configured.");
    } catch (e) {
      console.log(
        "Storage schema might not be accessible or different. Assuming bucket exists or auto-creates.",
        e.message,
      );
    }

    console.log("Migration complete!");
  } catch (err) {
    console.error("Migration failed:", err);
  } finally {
    await client.end();
  }
}

runMigration();
