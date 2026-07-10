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
      DROP POLICY IF EXISTS "Reviews deletable by owner" ON reviews;
      CREATE POLICY "Reviews deletable by owner" ON reviews FOR DELETE USING (auth.uid() = user_id);
    `;

    await client.query(sql);
    console.log("Added delete policy on reviews successfully!");
  } catch (err) {
    console.error("Failed to add delete policy:", err);
  } finally {
    await client.end();
  }
}

fixRLS();
