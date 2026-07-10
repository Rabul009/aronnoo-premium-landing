import pg from "pg";
const { Client } = pg;

const connectionString =
  "postgresql://postgres:303e6c20a88e5e760d25701c650cb80e@tpgs5a5v.us-east.database.insforge.app:5432/insforge?sslmode=require";

const client = new Client({ connectionString });

async function fixAdmins() {
  try {
    await client.connect();

    // Admins must be able to select their own record so that EXISTS(SELECT 1 FROM admins...) works!
    await client.query(`
      CREATE POLICY "Admins can view own record" ON public.admins FOR SELECT USING (user_id = (SELECT auth.uid()));
    `);

    console.log("Added SELECT policy to admins table.");
  } catch (err) {
    console.error(err);
  } finally {
    await client.end();
  }
}

fixAdmins();
