import pg from "pg";

const { Client } = pg;

// Use the existing connection string from setup-settings.js
const connectionString =
  "postgresql://postgres:303e6c20a88e5e760d25701c650cb80e@tpgs5a5v.us-east.database.insforge.app:5432/insforge?sslmode=require";

const client = new Client({ connectionString });

async function setupPixelSettings() {
  try {
    await client.connect();
    console.log("Connected to database. Setting up Pixel tracking fields...");

    // Enable pgcrypto for encryption
    await client.query(`CREATE EXTENSION IF NOT EXISTS pgcrypto;`);
    console.log("pgcrypto extension verified.");

    // Alter store_settings table to add pixel fields
    const alterQuery = `
      ALTER TABLE store_settings
      ADD COLUMN IF NOT EXISTS meta_pixel_enabled BOOLEAN DEFAULT false,
      ADD COLUMN IF NOT EXISTS meta_pixel_id TEXT,
      ADD COLUMN IF NOT EXISTS meta_capi_enabled BOOLEAN DEFAULT false,
      ADD COLUMN IF NOT EXISTS meta_capi_token BYTEA,
      ADD COLUMN IF NOT EXISTS meta_test_event_code TEXT,
      ADD COLUMN IF NOT EXISTS meta_advanced_matching BOOLEAN DEFAULT true,
      ADD COLUMN IF NOT EXISTS meta_debug_logging BOOLEAN DEFAULT false;
    `;

    await client.query(alterQuery);
    console.log("store_settings table altered successfully.");
  } catch (err) {
    console.error("Failed to setup pixel tracking settings:", err);
  } finally {
    await client.end();
  }
}

setupPixelSettings();
