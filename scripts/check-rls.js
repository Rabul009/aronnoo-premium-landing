import pg from "pg";

const { Client } = pg;
const client = new Client({
  connectionString:
    "postgresql://postgres:303e6c20a88e5e760d25701c650cb80e@tpgs5a5v.us-east.database.insforge.app:5432/insforge?sslmode=require",
});

client.connect().then(async () => {
  const res = await client.query("SELECT relrowsecurity FROM pg_class WHERE relname = 'admins'");
  console.log("Admins RLS Enabled:", res.rows);
  await client.end();
});
