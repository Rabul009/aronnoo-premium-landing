import pg from "pg";
const { Client } = pg;

const connectionString =
  "postgresql://postgres:303e6c20a88e5e760d25701c650cb80e@tpgs5a5v.us-east.database.insforge.app:5432/insforge?sslmode=require";

const client = new Client({
  connectionString,
});

async function runSeed() {
  try {
    await client.connect();
    console.log("Connected to InsForge database!");

    // Create the products table
    console.log("Creating products table...");
    await client.query(`
      CREATE TABLE IF NOT EXISTS products (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        name TEXT NOT NULL,
        description TEXT,
        price NUMERIC NOT NULL,
        image_url TEXT,
        category TEXT,
        created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
      );
    `);
    console.log('Table "products" is ready.');

    // Clear existing data to avoid duplicates on re-runs
    await client.query(`TRUNCATE TABLE products CASCADE;`);

    // Insert sample data
    console.log("Inserting sample products...");
    const insertQuery = `
      INSERT INTO products (name, description, price, image_url, category)
      VALUES 
      ($1, $2, $3, $4, $5),
      ($6, $7, $8, $9, $10),
      ($11, $12, $13, $14, $15),
      ($16, $17, $18, $19, $20),
      ($21, $22, $23, $24, $25),
      ($26, $27, $28, $29, $30),
      ($31, $32, $33, $34, $35),
      ($36, $37, $38, $39, $40)
    `;

    const values = [
      "Premium Leather Handbag",
      "Elegant women fashion handbag made of premium leather.",
      299.99,
      "/assets/p-handbag.jpg",
      "Women Fashion",
      "Classic Men Watch",
      "A timeless classic watch for men.",
      199.5,
      "/assets/p-watch.jpg",
      "Men Fashion",
      "Luxury Perfume",
      "A fragrance that defines luxury.",
      120.0,
      "/assets/p-perfume.jpg",
      "Fragrance",
      "Noise Cancelling Headphones",
      "High-quality electronics for the best audio experience.",
      349.99,
      "/assets/p-headphones.jpg",
      "Electronics",
      "Ceramic Vase",
      "Beautiful home decor ceramic vase.",
      45.0,
      "/assets/p-vase.jpg",
      "Home Decor",
      "Organic Skin Serum",
      "Rejuvenating skincare serum with organic ingredients.",
      85.0,
      "/assets/p-serum.jpg",
      "Skincare",
      "Modern Desk Lamp",
      "Sleek lighting solution for modern spaces.",
      65.0,
      "/assets/p-lamp.jpg",
      "Lighting",
      "Insulated Water Bottle",
      "Durable accessories for everyday hydration.",
      35.0,
      "/assets/p-bottle.jpg",
      "Accessories",
    ];

    await client.query(insertQuery, values);
    console.log("Sample products inserted successfully.");

    // Verify insertion
    const res = await client.query("SELECT * FROM products;");
    console.log("\\n--- Seeded Data ---");
    console.table(res.rows);
  } catch (err) {
    console.error("Error during database seeding:", err);
  } finally {
    await client.end();
    console.log("Database connection closed.");
  }
}

runSeed();
