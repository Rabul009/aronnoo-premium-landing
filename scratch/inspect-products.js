import pg from "pg";
const { Client } = pg;

const connectionString =
  "postgresql://postgres:303e6c20a88e5e760d25701c650cb80e@tpgs5a5v.us-east.database.insforge.app:5432/insforge?sslmode=require";
const client = new Client({ connectionString });

async function inspect() {
  await client.connect();
  const res = await client.query(`
    SELECT column_name, is_nullable, data_type 
    FROM information_schema.columns 
    WHERE table_name = 'products';
  `);
  console.log("Products columns:");
  console.log(res.rows);
  await client.end();
}
inspect();
