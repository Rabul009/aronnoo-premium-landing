import { createClient } from "@insforge/sdk";

const insforgeUrl = "https://tpgs5a5v.us-east.insforge.app";
const insforgeAnonKey = "anon_b042c4a3d0c22b0372e3e88143a434c85bc582c41ed3237bd6e22589e6b4173d";

const insforge = createClient({ baseUrl: insforgeUrl, anonKey: insforgeAnonKey });

async function updatePassword() {
  const email = "asmani027bd@gmail.com";
  const oldPassword = "rabbul123";
  const newPassword = "rabul123";

  console.log(`Attempting to sign in to update password for: ${email}`);

  try {
    const signInRes = await insforge.auth.signInWithPassword({ email, password: oldPassword });
    if (signInRes.error) throw signInRes.error;

    console.log("Signed in successfully. Updating password...");

    const updateRes = await insforge.auth.updateUser({ password: newPassword });

    if (updateRes.error) throw updateRes.error;

    console.log("Password updated successfully to:", newPassword);
  } catch (err) {
    console.error("Failed to update password:", err);
  }
}

updatePassword();
