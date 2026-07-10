import pg from "pg";
const { Client } = pg;

const connectionString =
  "postgresql://postgres:303e6c20a88e5e760d25701c650cb80e@tpgs5a5v.us-east.database.insforge.app:5432/insforge?sslmode=require";

const client = new Client({ connectionString });

async function tryFix() {
  try {
    await client.connect();

    // Try Issue 1
    console.log("Trying Issue 1 on users...");
    await client.query("CREATE INDEX idx_users_user_id ON public.users(user_id);");
  } catch (err) {
    console.error("Failed Issue 1:", err.message);
  } finally {
    await client.end();
  }
}

tryFix();
