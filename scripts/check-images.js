import pg from "pg";
import https from "https";

const { Client } = pg;
const client = new Client({
  connectionString:
    "postgresql://postgres:303e6c20a88e5e760d25701c650cb80e@tpgs5a5v.us-east.database.insforge.app:5432/insforge?sslmode=require",
});

client.connect().then(async () => {
  const res = await client.query(
    "SELECT id, name, image_url FROM products WHERE image_url IS NOT NULL",
  );
  console.log(`Checking ${res.rows.length} images...`);

  for (const row of res.rows.slice(0, 10)) {
    https
      .get(row.image_url, (resp) => {
        console.log(`${row.name}: HTTP ${resp.statusCode}`);
      })
      .on("error", (err) => {
        console.error(`${row.name}: ERR ${err.message}`);
      });
  }

  setTimeout(() => client.end(), 5000);
});
