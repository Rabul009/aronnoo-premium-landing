import { createClient } from "@insforge/sdk";
import pg from "pg";

const { Client } = pg;

const connectionString =
  "postgresql://postgres:303e6c20a88e5e760d25701c650cb80e@tpgs5a5v.us-east.database.insforge.app:5432/insforge?sslmode=require";

const insforgeUrl = "https://tpgs5a5v.us-east.insforge.app";
const insforgeAnonKey = "anon_b042c4a3d0c22b0372e3e88143a434c85bc582c41ed3237bd6e22589e6b4173d";

const insforge = createClient({ baseUrl: insforgeUrl, anonKey: insforgeAnonKey });

async function createAdmin() {
  const email = "asmani027bd@gmail.com";
  const password = "rabul123";

  console.log(`Attempting to create admin account for: ${email}`);

  try {
    // 1. Sign up the user (or sign in if already exists)
    let { data, error } = await insforge.auth.signUp({
      email,
      password,
    });

    if (error) {
      if (
        error.message.includes("already registered") ||
        error.message.includes("already exists")
      ) {
        console.log("User already exists. Attempting to sign in to get UUID...");
        const signInRes = await insforge.auth.signInWithPassword({ email, password });
        if (signInRes.error) throw signInRes.error;
        data = signInRes.data;
      } else {
        throw error;
      }
    }

    const userId = data?.user?.id;

    if (!userId) {
      throw new Error("Could not retrieve user ID after sign up/in.");
    }

    console.log(`User ID retrieved: ${userId}`);
    console.log("Inserting user into admins table...");

    // 2. Connect to DB to insert into admins table directly
    const client = new Client({ connectionString });
    await client.connect();

    await client.query(
      `INSERT INTO admins (user_id) VALUES ($1) ON CONFLICT (user_id) DO NOTHING;`,
      [userId],
    );

    await client.end();
    console.log("Successfully set user as an Admin!");
  } catch (err) {
    console.error("Failed to create admin:", err);
  }
}

createAdmin();
