import pg from "pg";
const { Client } = pg;

const connectionString =
  "postgresql://postgres:303e6c20a88e5e760d25701c650cb80e@tpgs5a5v.us-east.database.insforge.app:5432/insforge?sslmode=require";
const client = new Client({ connectionString });

async function fixUnique() {
  try {
    await client.connect();
    console.log("Connected to database...");

    // Clean up duplicates if any exist
    await client.query(`
      DELETE FROM wishlists a 
      USING wishlists b 
      WHERE a.id < b.id 
        AND a.user_id = b.user_id 
        AND a.product_id = b.product_id;
    `);

    // Add unique constraint
    await client.query(`
      ALTER TABLE wishlists 
      ADD CONSTRAINT wishlists_user_id_product_id_key UNIQUE(user_id, product_id);
    `);

    console.log("Added UNIQUE constraint on wishlists(user_id, product_id) successfully!");
  } catch (err) {
    if (err.message.includes("already exists")) {
      console.log("Constraint already exists.");
    } else {
      console.error("Failed to add constraint:", err);
    }
  } finally {
    await client.end();
  }
}

fixUnique();
