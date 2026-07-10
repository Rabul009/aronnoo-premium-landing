import pg from "pg";

const { Client } = pg;

const connectionString =
  "postgresql://postgres:303e6c20a88e5e760d25701c650cb80e@tpgs5a5v.us-east.database.insforge.app:5432/insforge?sslmode=require";

const client = new Client({ connectionString });

async function checkRealtime() {
  try {
    await client.connect();
    console.log("Connected to database...");

    // Create publication if it doesn't exist
    await client.query(`
      DO $$
      BEGIN
        IF NOT EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
          CREATE PUBLICATION supabase_realtime;
        END IF;
      END
      $$;
    `);

    // Add tables to realtime publication
    const tables = ["orders", "products", "incomplete_orders", "store_settings"];

    for (const table of tables) {
      try {
        await client.query(`ALTER PUBLICATION supabase_realtime ADD TABLE ${table};`);
        console.log(`Added ${table} to supabase_realtime`);
      } catch (e) {
        if (e.message.includes("already in publication")) {
          console.log(`${table} is already in realtime publication`);
        } else {
          console.error(`Error adding ${table}:`, e.message);
        }
      }

      // Also ensure replica identity is full for updates/deletes to send old record
      try {
        await client.query(`ALTER TABLE ${table} REPLICA IDENTITY FULL;`);
        console.log(`Set REPLICA IDENTITY FULL for ${table}`);
      } catch (e) {
        console.error(`Error setting replica identity for ${table}:`, e.message);
      }
    }
  } catch (err) {
    console.error("Failed to setup realtime:", err);
  } finally {
    await client.end();
  }
}

checkRealtime();
