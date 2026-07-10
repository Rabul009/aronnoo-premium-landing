import pkg from "pg";
const { Client } = pkg;

const client = new Client({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false },
});

async function runMigration() {
  try {
    await client.connect();
    console.log("Connected to database.");

    const query = `
      ALTER TABLE store_settings 
      ADD COLUMN IF NOT EXISTS tracking_header_code text,
      ADD COLUMN IF NOT EXISTS tracking_footer_code text,
      ADD COLUMN IF NOT EXISTS tracking_body_code text,
      ADD COLUMN IF NOT EXISTS tracking_enabled boolean DEFAULT false;
    `;

    await client.query(query);
    console.log("Migration successful: tracking columns added.");
  } catch (err) {
    console.error("Migration failed:", err);
  } finally {
    await client.end();
  }
}

runMigration();
