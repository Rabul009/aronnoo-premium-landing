import pg from "pg";
const { Client } = pg;

const connectionString =
  "postgresql://postgres:303e6c20a88e5e760d25701c650cb80e@tpgs5a5v.us-east.database.insforge.app:5432/insforge?sslmode=require";

const client = new Client({ connectionString });

async function debugAuth() {
  try {
    await client.connect();

    // get user id for the email
    const res = await client.query(
      "SELECT id FROM auth.users WHERE email = 'asmani027bd@gmail.com'",
    );
    if (res.rows.length > 0) {
      const uid = res.rows[0].id;
      console.log("Auth UID:", uid);

      const adminRes = await client.query("SELECT * FROM admins WHERE user_id = $1", [uid]);
      console.log("Is Admin?", adminRes.rows.length > 0);
    } else {
      console.log("User not found in auth.users");
    }
  } catch (err) {
    console.error(err);
  } finally {
    await client.end();
  }
}

debugAuth();
