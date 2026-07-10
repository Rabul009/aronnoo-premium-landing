import pg from "pg";
const { Client } = pg;

const connectionString =
  "postgresql://postgres:303e6c20a88e5e760d25701c650cb80e@tpgs5a5v.us-east.database.insforge.app:5432/insforge?sslmode=require";

async function setAdmin() {
  const userId = "5c952e0b-8a14-403b-9e63-5b1cb502aa8d";
  const client = new Client({ connectionString });

  try {
    await client.connect();
    await client.query(
      `INSERT INTO admins (user_id) VALUES ($1) ON CONFLICT (user_id) DO NOTHING;`,
      [userId],
    );
    console.log("Successfully set user as Admin!");
  } catch (err) {
    console.error(err);
  } finally {
    await client.end();
  }
}

setAdmin();
