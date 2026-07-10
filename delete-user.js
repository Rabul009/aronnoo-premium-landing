import pg from "pg";

const { Client } = pg;

const connectionString =
  "postgresql://postgres:303e6c20a88e5e760d25701c650cb80e@tpgs5a5v.us-east.database.insforge.app:5432/insforge?sslmode=require";

async function deleteUser() {
  const client = new Client({ connectionString });
  try {
    await client.connect();

    const email = "asmani027bd@gmail.com";

    const res = await client.query(
      `
      DELETE FROM auth.users 
      WHERE email = $1
      RETURNING id, email;
    `,
      [email],
    );

    if (res.rowCount > 0) {
      console.log(`Deleted user: ${res.rows[0].email}`);
    } else {
      console.log("User not found in auth.users table");
    }
  } catch (err) {
    console.error("Failed to delete user:", err);
  } finally {
    await client.end();
  }
}

deleteUser();
