import pg from "pg";
const { Client } = pg;

const connectionString =
  "postgresql://postgres:303e6c20a88e5e760d25701c650cb80e@tpgs5a5v.us-east.database.insforge.app:5432/insforge?sslmode=require";
const client = new Client({ connectionString });

async function checkSchema() {
  try {
    await client.connect();

    // Check NOT NULL constraints
    const cols = await client.query(`
      SELECT column_name, is_nullable
      FROM information_schema.columns
      WHERE table_name = 'orders';
    `);
    console.log("Columns:", cols.rows);

    // Check policies
    const policies = await client.query(`
      SELECT policyname, permissive, roles, cmd, qual, with_check 
      FROM pg_policies 
      WHERE tablename = 'orders';
    `);
    console.log("Policies:", policies.rows);
  } catch (err) {
    console.error(err);
  } finally {
    await client.end();
  }
}
checkSchema();
