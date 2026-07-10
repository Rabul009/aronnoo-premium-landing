import pg from "pg";
const { Client } = pg;

const connectionString =
  "postgresql://postgres:303e6c20a88e5e760d25701c650cb80e@tpgs5a5v.us-east.database.insforge.app:5432/insforge?sslmode=require";

const client = new Client({ connectionString });

async function debug() {
  try {
    await client.connect();

    // Check admins
    const res = await client.query("SELECT * FROM admins");
    console.log("Admins:", res.rows);

    // Check users
    const res2 = await client.query(
      "SELECT id, email FROM users WHERE email = 'asmani027bd@gmail.com'",
    );
    console.log("User:", res2.rows);
  } catch (err) {
    console.error(err);
  } finally {
    await client.end();
  }
}

debug();
