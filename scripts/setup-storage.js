import pg from "pg";

const { Client } = pg;
const client = new Client({
  connectionString:
    "postgresql://postgres:303e6c20a88e5e760d25701c650cb80e@tpgs5a5v.us-east.database.insforge.app:5432/insforge?sslmode=require",
});

async function setupStorage() {
  await client.connect();
  try {
    // Drop existing
    await client.query(`
      DROP POLICY IF EXISTS "Public Access Uploads" ON storage.objects;
      DROP POLICY IF EXISTS "Auth Insert Uploads" ON storage.objects;
    `);

    // Create bucket
    await client.query(`
      INSERT INTO storage.buckets (name, public)
      VALUES ('uploads', true)
      ON CONFLICT (name) DO UPDATE SET public = true;
    `);

    // Create policies
    await client.query(`
      CREATE POLICY "Public Access Uploads" ON storage.objects
      FOR SELECT USING (bucket = 'uploads');
    `);

    await client.query(`
      CREATE POLICY "Auth Insert Uploads" ON storage.objects
      FOR INSERT WITH CHECK (bucket = 'uploads' AND auth.role() = 'authenticated');
    `);

    console.log("Uploads bucket and policies created successfully.");
  } catch (err) {
    console.error("Error:", err);
  } finally {
    await client.end();
  }
}

setupStorage();
