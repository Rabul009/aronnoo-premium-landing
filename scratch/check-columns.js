import pg from "pg";
const { Client } = pg;

const connectionString =
  "postgresql://postgres:303e6c20a88e5e760d25701c650cb80e@tpgs5a5v.us-east.database.insforge.app:5432/insforge?sslmode=require";

const client = new Client({ connectionString });

async function checkDB() {
  try {
    await client.connect();

    // Check columns
    const res = await client.query(`
      SELECT table_name, column_name 
      FROM information_schema.columns 
      WHERE table_name IN ('users', 'categories', 'coupons', 'delivery_zones', 'reviews', 'store_settings')
      AND column_name IN ('user_id', 'id');
    `);
    console.log("Columns:", res.rows);

    // Check indexes
    const indexRes = await client.query(`
      SELECT indexname, indexdef 
      FROM pg_indexes 
      WHERE tablename IN ('users', 'categories', 'coupons', 'delivery_zones', 'reviews', 'store_settings');
    `);
    console.log("Indexes:", indexRes.rows);

    // Check autovacuum settings
    const vacRes = await client.query(`
      SELECT relname, reloptions 
      FROM pg_class 
      WHERE relname = 'users';
    `);
    console.log("Users Reloptions:", vacRes.rows);
  } catch (err) {
    console.error(err);
  } finally {
    await client.end();
  }
}

checkDB();
