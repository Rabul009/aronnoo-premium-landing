import pg from "pg";

const { Client } = pg;

const connectionString =
  "postgresql://postgres:303e6c20a88e5e760d25701c650cb80e@tpgs5a5v.us-east.database.insforge.app:5432/insforge?sslmode=require";

async function updatePasswordDirectly() {
  const client = new Client({ connectionString });
  try {
    await client.connect();

    const email = "asmani027bd@gmail.com";
    const password = "rabul123";

    const res = await client.query(
      `
      UPDATE auth.users 
      SET encrypted_password = crypt($1, gen_salt('bf'))
      WHERE email = $2
      RETURNING id, email;
    `,
      [password, email],
    );

    if (res.rowCount > 0) {
      console.log(`Password updated successfully for: ${res.rows[0].email}`);
    } else {
      console.log("User not found in auth.users table");
    }
  } catch (err) {
    console.error("Failed to update password in DB:", err);
  } finally {
    await client.end();
  }
}

updatePasswordDirectly();
