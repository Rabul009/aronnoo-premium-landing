import pg from "pg";
const { Client } = pg;

const connectionString =
  "postgresql://postgres:303e6c20a88e5e760d25701c650cb80e@tpgs5a5v.us-east.database.insforge.app:5432/insforge?sslmode=require";
const client = new Client({ connectionString });

async function seed() {
  try {
    await client.connect();

    const seedDelivery = `
      INSERT INTO delivery_zones (zone_name, charge, estimated_days, is_active) VALUES 
      ('Inside Dhaka', 60, '1-2 days', true),
      ('Outside Dhaka', 120, '3-5 days', true)
      ON CONFLICT DO NOTHING;
    `;
    await client.query(seedDelivery);
    console.log("Seeded delivery zones");
  } catch (err) {
    console.error(err);
  } finally {
    await client.end();
  }
}
seed();
