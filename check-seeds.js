import pg from "pg";
const { Client } = pg;

const connectionString =
  "postgresql://postgres:303e6c20a88e5e760d25701c650cb80e@tpgs5a5v.us-east.database.insforge.app:5432/insforge?sslmode=require";
const client = new Client({ connectionString });

async function check() {
  try {
    await client.connect();

    const res1 = await client.query("SELECT COUNT(*) FROM delivery_zones");
    console.log("Delivery zones:", res1.rows[0].count);

    const res2 = await client.query("SELECT COUNT(*) FROM coupons");
    console.log("Coupons:", res2.rows[0].count);

    const res3 = await client.query("SELECT COUNT(*) FROM store_settings");
    console.log("Settings:", res3.rows[0].count);
  } catch (err) {
    console.error(err);
  } finally {
    await client.end();
  }
}
check();
