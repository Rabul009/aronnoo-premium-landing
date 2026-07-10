import pg from "pg";
const { Client } = pg;

const connectionString =
  "postgresql://postgres:303e6c20a88e5e760d25701c650cb80e@tpgs5a5v.us-east.database.insforge.app:5432/insforge?sslmode=require";
const client = new Client({ connectionString });

async function main() {
  try {
    await client.connect();

    console.log("Adding price check constraint...");
    await client.query(`
      ALTER TABLE products 
      ADD CONSTRAINT products_price_check CHECK (price >= 0);
    `);
    console.log("Price constraint added successfully.");

    console.log("Adding stock check constraint...");
    await client.query(`
      ALTER TABLE products 
      ADD CONSTRAINT products_stock_check CHECK (stock >= 0);
    `);
    console.log("Stock constraint added successfully.");
  } catch (err) {
    console.error("Error adding constraints:", err.message);
  } finally {
    await client.end();
  }
}
main();
