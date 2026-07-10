import pg from "pg";
const { Client } = pg;
const client = new Client({
  connectionString:
    "postgresql://postgres:303e6c20a88e5e760d25701c650cb80e@tpgs5a5v.us-east.database.insforge.app:5432/insforge?sslmode=require",
});
client.connect().then(async () => {
  const res = await client.query(
    "SELECT column_name FROM information_schema.columns WHERE table_schema = 'auth' AND table_name = 'users'",
  );
  console.log(res.rows.map((r) => r.column_name).join(", "));
  await client.end();
});
