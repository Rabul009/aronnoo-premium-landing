import pg from "pg";
const { Client } = pg;

const connectionString =
  "postgresql://postgres:303e6c20a88e5e760d25701c650cb80e@tpgs5a5v.us-east.database.insforge.app:5432/insforge?sslmode=require";

async function promoteLatestUser() {
  const client = new Client({ connectionString });

  try {
    await client.connect();
    // Get the most recently created user
    const res = await client.query(
      "SELECT id, email FROM auth.users ORDER BY created_at DESC LIMIT 1",
    );

    if (res.rows.length === 0) {
      console.log("No users found in the database.");
      return;
    }

    const latestUser = res.rows[0];
    console.log(`Promoting latest user: ${latestUser.email} (ID: ${latestUser.id})`);

    await client.query(
      `INSERT INTO admins (user_id) VALUES ($1) ON CONFLICT (user_id) DO NOTHING;`,
      [latestUser.id],
    );
    console.log("Successfully promoted user as Admin!");
  } catch (err) {
    console.error(err);
  } finally {
    await client.end();
  }
}

promoteLatestUser();
