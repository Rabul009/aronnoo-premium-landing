import pg from "pg";

const { Client } = pg;
const client = new Client({
  connectionString:
    "postgresql://postgres:303e6c20a88e5e760d25701c650cb80e@tpgs5a5v.us-east.database.insforge.app:5432/insforge?sslmode=require",
});

async function checkRLS() {
  await client.connect();
  const res = await client.query(`
    SELECT tablename, policyname, cmd, qual, with_check 
    FROM pg_policies 
    WHERE tablename = 'products';
  `);
  console.log("Products Policies:", res.rows);
  await client.end();
}

checkRLS();
