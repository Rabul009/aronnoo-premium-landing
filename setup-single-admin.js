import { createClient } from "@insforge/sdk";
import pg from "pg";

const { Client } = pg;

const connectionString =
  "postgresql://postgres:303e6c20a88e5e760d25701c650cb80e@tpgs5a5v.us-east.database.insforge.app:5432/insforge?sslmode=require";

const insforgeUrl = "https://tpgs5a5v.us-east.insforge.app";
const insforgeAnonKey = "anon_b042c4a3d0c22b0372e3e88143a434c85bc582c41ed3237bd6e22589e6b4173d";

const insforge = createClient({ baseUrl: insforgeUrl, anonKey: insforgeAnonKey });

async function setupSingleAdmin() {
  const email = "asmani027bd@gmail.com";
  const password = "rabul123";

  console.log(`Setting up single admin account for: ${email}`);

  try {
    let { data, error } = await insforge.auth.signUp({
      email,
      password,
    });

    if (error) {
      if (
        error.message.includes("already registered") ||
        error.message.includes("already exists")
      ) {
        console.log("User already exists. Attempting to sign in...");
        const signInRes = await insforge.auth.signInWithPassword({ email, password });
        if (signInRes.error) throw signInRes.error;
        data = signInRes.data;
      } else {
        throw error;
      }
    }

    const userId = data?.user?.id;

    if (!userId) {
      throw new Error("Could not retrieve user ID.");
    }

    console.log(`User ID retrieved: ${userId}`);

    const client = new Client({ connectionString });
    await client.connect();

    console.log("Emptying admins table...");
    await client.query("TRUNCATE TABLE admins CASCADE;");

    console.log("Inserting user into admins table...");
    await client.query(`INSERT INTO admins (user_id) VALUES ($1);`, [userId]);

    await client.end();
    console.log("Successfully set user as the ONLY Admin!");
  } catch (err) {
    console.error("Failed to setup single admin:", err);
  }
}

setupSingleAdmin();
