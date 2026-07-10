import pg from "pg";
const { Client } = pg;

const connectionString =
  "postgresql://postgres:303e6c20a88e5e760d25701c650cb80e@tpgs5a5v.us-east.database.insforge.app:5432/insforge?sslmode=require";

async function queryAuth() {
  const email = "asmani027bd@gmail.com";
  const client = new Client({ connectionString });

  try {
    await client.connect();
    // Supabase auth.users table is in 'auth' schema
    const res = await client.query("SELECT id FROM auth.users WHERE email = $1", [email]);
    console.log("User query result:", res.rows);
  } catch (err) {
    console.error(err);
  } finally {
    await client.end();
  }
}

queryAuth();
