import pg from "pg";
const { Client } = pg;

const connectionString =
  "postgresql://postgres:303e6c20a88e5e760d25701c650cb80e@tpgs5a5v.us-east.database.insforge.app:5432/insforge?sslmode=require";
const client = new Client({ connectionString });

async function main() {
  try {
    await client.connect();

    console.log("Adding completeness check constraint...");
    await client.query(`
      ALTER TABLE incomplete_orders 
      ADD CONSTRAINT incomplete_orders_completeness_check CHECK (completeness >= 0);
    `);
    console.log("Constraint added successfully.");
  } catch (err) {
    console.error("Error adding constraint:", err.message);
  } finally {
    await client.end();
  }
}
main();
