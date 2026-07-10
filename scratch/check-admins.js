import pg from "pg";
const { Client } = pg;

const connectionString =
  "postgresql://postgres:303e6c20a88e5e760d25701c650cb80e@tpgs5a5v.us-east.database.insforge.app:5432/insforge?sslmode=require";

const client = new Client({ connectionString });

async function checkAdmins() {
  try {
    await client.connect();

    // Check indexes on admins
    const indexRes = await client.query(`
      SELECT indexname, indexdef 
      FROM pg_indexes 
      WHERE tablename = 'admins';
    `);
    console.log("Indexes on admins:", indexRes.rows);
  } catch (err) {
    console.error(err);
  } finally {
    await client.end();
  }
}

checkAdmins();
