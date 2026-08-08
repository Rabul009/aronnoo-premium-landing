import { Pool } from 'pg';
import * as dotenv from 'dotenv';
dotenv.config();

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false }
});

async function main() {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    
    console.log("Adding columns...");
    await client.query(`
      ALTER TABLE public.store_settings ADD COLUMN IF NOT EXISTS contact_address TEXT;
      ALTER TABLE public.store_settings ADD COLUMN IF NOT EXISTS facebook_url TEXT;
      ALTER TABLE public.store_settings ADD COLUMN IF NOT EXISTS instagram_url TEXT;
      ALTER TABLE public.store_settings ADD COLUMN IF NOT EXISTS youtube_url TEXT;
      ALTER TABLE public.store_settings ADD COLUMN IF NOT EXISTS return_policy_enabled BOOLEAN DEFAULT false;
      ALTER TABLE public.store_settings ADD COLUMN IF NOT EXISTS return_window_days INTEGER;
      ALTER TABLE public.store_settings ADD COLUMN IF NOT EXISTS privacy_policy_url TEXT;
      ALTER TABLE public.store_settings ADD COLUMN IF NOT EXISTS terms_url TEXT;
      ALTER TABLE public.store_settings ADD COLUMN IF NOT EXISTS shipping_info_url TEXT;
      ALTER TABLE public.store_settings ADD COLUMN IF NOT EXISTS meta_pixel_custom_code TEXT;
      ALTER TABLE public.store_settings ADD COLUMN IF NOT EXISTS tracking_resources JSONB DEFAULT '[]'::jsonb;
    `);

    console.log("Fixing meta_pixel_id...");
    await client.query(`
      UPDATE public.store_settings SET meta_pixel_id = '1830475385026030' WHERE meta_pixel_id LIKE ',%';
    `);

    console.log("Recreating view...");
    await client.query(`DROP VIEW IF EXISTS public.public_store_settings;`);
    await client.query(`
      CREATE VIEW public.public_store_settings AS
      SELECT 
          store_name, contact_email, contact_phone, contact_address, currency, 
          maintenance_mode, facebook_url, instagram_url, youtube_url, 
          return_policy_enabled, return_window_days, privacy_policy_url, 
          terms_url, shipping_info_url, meta_pixel_enabled, meta_pixel_id, 
          meta_pixel_custom_code, meta_capi_enabled, meta_advanced_matching, 
          tracking_enabled, tracking_resources,
          tracking_header_code, tracking_body_code, tracking_footer_code
      FROM public.store_settings;
    `);
    
    await client.query("COMMIT");
    console.log("Migration successful.");
  } catch (error) {
    await client.query("ROLLBACK");
    console.error("Migration failed:", error);
  } finally {
    client.release();
    await pool.end();
  }
}

main();
