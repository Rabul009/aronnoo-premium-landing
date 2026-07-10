import { createClient } from "@insforge/sdk";

const insforgeUrl = "https://tpgs5a5v.us-east.insforge.app";
const insforgeAnonKey = "anon_b042c4a3d0c22b0372e3e88143a434c85bc582c41ed3237bd6e22589e6b4173d";

const insforge = createClient({ baseUrl: insforgeUrl, anonKey: insforgeAnonKey });

async function testLogin() {
  const email = "asmani027bd@gmail.com";
  const password = "rabul123";

  console.log(`Testing login for: ${email}`);

  try {
    const { data: signInData, error: signInError } = await insforge.auth.signInWithPassword({
      email,
      password,
    });
    if (signInError) throw signInError;

    console.log("Logged in successfully! User ID:", signInData.user.id);

    // Simulate frontend query
    const { data: adminData, error: adminError } = await insforge.database
      .from("admins")
      .select("user_id")
      .eq("user_id", signInData.user.id)
      .single();

    if (adminError) {
      console.log("Error querying admins:", adminError);
    } else {
      console.log("Admin Data:", adminData);
    }
  } catch (err) {
    console.error("Test failed:", err);
  }
}

testLogin();
