import pg from "pg";

const { Client } = pg;

const connectionString =
  "postgresql://postgres:303e6c20a88e5e760d25701c650cb80e@tpgs5a5v.us-east.database.insforge.app:5432/insforge?sslmode=require";

const client = new Client({ connectionString });

async function setupSettings() {
  try {
    await client.connect();
    console.log("Connected to database. Setting up store_settings...");

    await client.query(`
      CREATE TABLE IF NOT EXISTS store_settings (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        store_name TEXT NOT NULL DEFAULT 'Aronnoo Store',
        contact_email TEXT NOT NULL DEFAULT 'admin@aronnoo.com',
        contact_phone TEXT NOT NULL DEFAULT '+880 1234 567 890',
        currency TEXT NOT NULL DEFAULT 'BDT',
        maintenance_mode BOOLEAN DEFAULT false,
        theme TEXT DEFAULT 'light',
        updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
      );
    `);

    // Insert default settings if empty
    const { rowCount } = await client.query("SELECT 1 FROM store_settings LIMIT 1");
    if (rowCount === 0) {
      await client.query(`
        INSERT INTO store_settings (store_name, contact_email, contact_phone, currency, maintenance_mode, theme)
        VALUES ('Aronnoo Store', 'admin@aronnoo.com', '+880 1234 567 890', 'BDT', false, 'light');
      `);
      console.log("Inserted default settings.");
    }

    // Set up RLS
    await client.query(`
      ALTER TABLE store_settings ENABLE ROW LEVEL SECURITY;
      DROP POLICY IF EXISTS "Store settings viewable by public" ON store_settings;
      DROP POLICY IF EXISTS "Store settings editable by admins" ON store_settings;
      CREATE POLICY "Store settings viewable by public" ON store_settings FOR SELECT USING (true);
      CREATE POLICY "Store settings editable by admins" ON store_settings FOR UPDATE USING (
        EXISTS (
          SELECT 1 FROM admins WHERE user_id = auth.uid()
        )
      );
    `);

    console.log("store_settings table created successfully.");
  } catch (err) {
    console.error("Failed to setup store_settings:", err);
  } finally {
    await client.end();
  }
}

setupSettings();
