import pg from "pg";
const { Client } = pg;

const connectionString =
  "postgresql://postgres:303e6c20a88e5e760d25701c650cb80e@tpgs5a5v.us-east.database.insforge.app:5432/insforge?sslmode=require";

async function applyVacuumFixes() {
  const client = new Client({ connectionString });

  try {
    await client.connect();

    console.log("Setting autovacuum options for products...");
    await client.query(`
      ALTER TABLE products SET (
        autovacuum_vacuum_scale_factor = 0.05,
        autovacuum_analyze_scale_factor = 0.02
      );
    `);

    console.log("Setting autovacuum options for users...");
    await client.query(`
      ALTER TABLE users SET (
        autovacuum_vacuum_scale_factor = 0.05,
        autovacuum_analyze_scale_factor = 0.02
      );
    `);

    console.log("Running VACUUM ANALYZE on products and users...");
    await client.query("VACUUM ANALYZE products;");
    await client.query("VACUUM ANALYZE users;");

    console.log("Fixes applied successfully.");
  } catch (err) {
    console.error("Error applying fixes:", err.message);
  } finally {
    await client.end();
  }
}

applyVacuumFixes();
