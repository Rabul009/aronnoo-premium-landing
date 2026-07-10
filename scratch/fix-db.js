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
      ALTER TABLE orders ALTER COLUMN user_id DROP NOT NULL;
    `;
    await client.query(sql);

    console.log("Successfully dropped NOT NULL on user_id!");
  } catch (err) {
    console.error("Migration failed:", err);
  } finally {
    await client.end();
  }
}

runFix();
