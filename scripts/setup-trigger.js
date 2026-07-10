import pg from "pg";

const { Client } = pg;
const client = new Client({
  connectionString:
    "postgresql://postgres:303e6c20a88e5e760d25701c650cb80e@tpgs5a5v.us-east.database.insforge.app:5432/insforge?sslmode=require",
});

async function setupTrigger() {
  await client.connect();
  try {
    await client.query(`
      CREATE OR REPLACE FUNCTION decrement_stock_on_order()
      RETURNS TRIGGER AS $$
      DECLARE
        item jsonb;
      BEGIN
        FOR item IN SELECT * FROM jsonb_array_elements(NEW.items)
        LOOP
          UPDATE products
          SET stock = GREATEST(0, COALESCE(stock, 0) - (item->>'quantity')::int)
          WHERE id = (item->'product'->>'id')::uuid;
        END LOOP;
        RETURN NEW;
      END;
      $$ LANGUAGE plpgsql SECURITY DEFINER;

      DROP TRIGGER IF EXISTS on_order_insert ON orders;
      CREATE TRIGGER on_order_insert
      AFTER INSERT ON orders
      FOR EACH ROW
      EXECUTE FUNCTION decrement_stock_on_order();
    `);
    console.log("Trigger created successfully.");
  } catch (err) {
    console.error("Error creating trigger:", err);
  } finally {
    await client.end();
  }
}

setupTrigger();
