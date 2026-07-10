import { createClient } from "@insforge/sdk";

// Use the same environment variables or config as your app
const insforgeUrl = "https://tpgs5a5v.us-east.insforge.app";
const insforgeAnonKey = "anon_b042c4a3d0c22b0372e3e88143a434c85bc582c41ed3237bd6e22589e6b4173d";

const insforge = createClient({ baseUrl: insforgeUrl, anonKey: insforgeAnonKey });

async function seedAdmin() {
  const email = process.env.ADMIN_EMAIL;
  const password = process.env.ADMIN_PASSWORD;
  const name = process.env.ADMIN_NAME || "System Admin";

  if (!email || !password) {
    console.error("❌ Missing ADMIN_EMAIL or ADMIN_PASSWORD in environment variables.");
    process.exit(1);
  }

  console.log(`Creating admin account for ${email}...`);

  try {
    // 1. Sign up the user in Auth
    const { data: authData, error: authError } = await insforge.auth.signUp({
      email,
      password,
    });

    if (authError) {
      if (authError.message.includes("already registered")) {
        console.log("User already registered. Authenticating to verify admin role...");
        const { data: signInData, error: signInError } = await insforge.auth.signInWithPassword({
          email,
          password,
        });

        if (signInError) throw signInError;

        if (signInData?.user) {
          await insforge.database
            .from("users")
            .update({ role: "admin", name })
            .eq("id", signInData.user.id);
          console.log("✅ Existing user successfully updated to admin role.");
          process.exit(0);
        }
      }
      throw authError;
    }

    if (authData?.user) {
      // 2. Insert into the public users table as "admin"
      const { error: dbError } = await insforge.database.from("users").insert({
        id: authData.user.id,
        email: email,
        name: name,
        role: "admin",
      });

      if (dbError) throw dbError;

      console.log("✅ Admin account created and seeded successfully!");
    } else {
      throw new Error("User creation failed, no data returned.");
    }
  } catch (err) {
    console.error("❌ Seeding failed:", err);
  }
}

seedAdmin();
