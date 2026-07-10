import pg from "pg";
const { Client } = pg;

const connectionString =
  "postgresql://postgres:303e6c20a88e5e760d25701c650cb80e@tpgs5a5v.us-east.database.insforge.app:5432/insforge?sslmode=require";
const client = new Client({ connectionString });

async function fixRLS() {
  try {
    await client.connect();
    console.log("Connected to database...");

    const sql = `
      DROP POLICY IF EXISTS "Orders insertable by owner" ON orders;
      DROP POLICY IF EXISTS "Orders insertable by owner or guest" ON orders;
      DROP POLICY IF EXISTS "Users can insert own orders" ON orders;
      DROP POLICY IF EXISTS "Orders insertable by admins" ON orders;
      
      CREATE POLICY "Anyone can insert orders" ON orders 
        FOR INSERT 
        WITH CHECK ((user_id = auth.uid()) OR (user_id IS NULL));
    `;

    await client.query(sql);
    console.log("Fixed Orders RLS policy successfully!");
  } catch (err) {
    console.error("Failed to fix RLS:", err);
  } finally {
    await client.end();
  }
}

fixRLS();
