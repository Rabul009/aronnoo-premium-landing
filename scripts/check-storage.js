import pg from "pg";

const { Client } = pg;
const client = new Client({
  connectionString:
    "postgresql://postgres:303e6c20a88e5e760d25701c650cb80e@tpgs5a5v.us-east.database.insforge.app:5432/insforge?sslmode=require",
});

async function checkSchema() {
  await client.connect();
  try {
    const res = await client.query(`
      SELECT column_name, data_type 
      FROM information_schema.columns 
      WHERE table_schema = 'storage' AND table_name = 'buckets';
    `);
    console.log("Columns:", res.rows);
  } catch (err) {
    console.error(err);
  } finally {
    await client.end();
  }
}

checkSchema();
