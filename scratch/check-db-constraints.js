import pg from "pg";
const { Client } = pg;

const connectionString =
  "postgresql://postgres:303e6c20a88e5e760d25701c650cb80e@tpgs5a5v.us-east.database.insforge.app:5432/insforge?sslmode=require";
const client = new Client({ connectionString });

async function main() {
  try {
    await client.connect();

    const res = await client.query(`
      SELECT tgname, proname, prosrc 
      FROM pg_trigger 
      JOIN pg_proc ON pg_proc.oid = tgfoid 
      WHERE tgrelid = 'orders'::regclass;
    `);
    console.log("=== Triggers and Functions ===");
    res.rows.forEach((r) => {
      console.log(`Trigger: ${r.tgname}, Function: ${r.proname}`);
      console.log(`Source:\n${r.prosrc}\n`);
    });
  } catch (err) {
    console.error("Error:", err);
  } finally {
    await client.end();
  }
}
main();
