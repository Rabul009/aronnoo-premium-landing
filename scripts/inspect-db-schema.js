import pg from "pg";
const { Client } = pg;

const connectionString = process.env.DATABASE_URL || process.env.DB_URL || "";

async function main() {
  const client = new Client({ connectionString });
  await client.connect();
  try {
    console.log("--- Triggers on orders table ---");
    const triggersRes = await client.query(`
      SELECT trigger_name, event_manipulation, action_statement, action_timing
      FROM information_schema.triggers
      WHERE event_object_table = 'orders';
    `);
    console.log(triggersRes.rows);

    console.log("\n--- Check Constraints on orders table ---");
    const constraintsRes = await client.query(`
      SELECT conname, pg_get_constraintdef(c.oid)
      FROM pg_constraint c
      JOIN pg_namespace n ON n.oid = c.connamespace
      WHERE c.conrelid = 'orders'::regclass;
    `);
    console.log(constraintsRes.rows);

    console.log("\n--- Table Columns of orders table ---");
    const columnsRes = await client.query(`
      SELECT column_name, data_type, is_nullable, column_default
      FROM information_schema.columns
      WHERE table_name = 'orders';
    `);
    console.log(columnsRes.rows);
  } catch (err) {
    console.error(err);
  } finally {
    await client.end();
  }
}

main();
