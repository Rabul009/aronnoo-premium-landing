import pg from "pg";
import https from "https";

const { Client } = pg;
const client = new Client({
  connectionString:
    "postgresql://postgres:303e6c20a88e5e760d25701c650cb80e@tpgs5a5v.us-east.database.insforge.app:5432/insforge?sslmode=require",
});

const FALLBACK_URL = "https://images.unsplash.com/photo-1576566588028-4147f3842f27?w=800&q=80";

client.connect().then(async () => {
  const res = await client.query(
    "SELECT id, name, image_url FROM products WHERE image_url IS NOT NULL",
  );
  console.log(`Checking ${res.rows.length} images...`);

  let brokenCount = 0;

  const checkImage = (row) => {
    return new Promise((resolve) => {
      https
        .get(row.image_url, async (resp) => {
          if (resp.statusCode === 404 || resp.statusCode === 403) {
            console.log(`[BROKEN] ${row.name}: HTTP ${resp.statusCode}. Updating...`);
            await client.query("UPDATE products SET image_url = $1 WHERE id = $2", [
              FALLBACK_URL,
              row.id,
            ]);
            brokenCount++;
          }
          resolve();
        })
        .on("error", (err) => {
          console.error(`[ERR] ${row.name}: ${err.message}`);
          resolve();
        });
    });
  };

  // Throttle requests slightly
  for (const row of res.rows) {
    await checkImage(row);
    await new Promise((r) => setTimeout(r, 100)); // 100ms pause
  }

  console.log(`Done! Fixed ${brokenCount} broken images.`);
  await client.end();
});
