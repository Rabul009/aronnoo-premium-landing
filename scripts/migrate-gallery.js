import pg from "pg";

const { Client } = pg;

const connectionString = process.env.DATABASE_URL || process.env.DB_URL;
const MAX_IMAGES = 15;
const URL_PATTERN = /^(https?:\/\/|\/(?!\/))/i;

if (!connectionString) {
  console.error("Missing DATABASE_URL or DB_URL. Refusing to run gallery migration.");
  process.exit(1);
}

function stableId(value, index = 0) {
  let hash = 0;
  const source = `${value}:${index}`;
  for (let i = 0; i < source.length; i += 1) {
    hash = (hash << 5) - hash + source.charCodeAt(i);
    hash |= 0;
  }
  return `img_${Math.abs(hash).toString(36)}`;
}

function sanitizeUrl(value) {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  if (!trimmed || !URL_PATTERN.test(trimmed)) return undefined;
  if (trimmed.startsWith("/")) return trimmed;
  try {
    const parsed = new URL(trimmed);
    if (!["http:", "https:"].includes(parsed.protocol)) return undefined;
    return parsed.toString();
  } catch {
    return undefined;
  }
}

function parseImages(value) {
  if (!value) return [];
  if (Array.isArray(value)) return value;
  if (typeof value === "string") {
    try {
      const parsed = JSON.parse(value);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }
  return [];
}

function normalizeImages({ name, image_url: imageUrl, images }) {
  const seen = new Set();
  const normalized = [];
  const fallbackAlt = name || "Product image";

  parseImages(images).forEach((raw, index) => {
    const isString = typeof raw === "string";
    const url = sanitizeUrl(isString ? raw : raw?.url);
    if (!url) return;

    const key = url.toLowerCase();
    if (seen.has(key) || normalized.length >= MAX_IMAGES) return;
    seen.add(key);

    normalized.push({
      id: isString ? stableId(url, index) : raw.id || stableId(url, index),
      url,
      alt:
        !isString && typeof raw.alt === "string" && raw.alt.trim() ? raw.alt.trim() : fallbackAlt,
      isPrimary: !isString && raw.isPrimary === true,
      order: Number.isFinite(Number(raw?.order)) ? Number(raw.order) : normalized.length,
      key: !isString && typeof raw.key === "string" ? raw.key : undefined,
      width: !isString && Number.isFinite(Number(raw.width)) ? Number(raw.width) : undefined,
      height: !isString && Number.isFinite(Number(raw.height)) ? Number(raw.height) : undefined,
      size: !isString && Number.isFinite(Number(raw.size)) ? Number(raw.size) : undefined,
      mimeType: !isString && typeof raw.mimeType === "string" ? raw.mimeType : undefined,
    });
  });

  if (normalized.length === 0) {
    const legacyUrl = sanitizeUrl(imageUrl);
    if (legacyUrl) {
      normalized.push({
        id: stableId(legacyUrl),
        url: legacyUrl,
        alt: fallbackAlt,
        isPrimary: true,
        order: 0,
      });
    }
  }

  normalized.sort((a, b) => a.order - b.order);
  const primaryIndex = Math.max(
    0,
    normalized.findIndex((image) => image.isPrimary),
  );

  return normalized.map((image, index) => ({
    ...image,
    order: index,
    isPrimary: index === primaryIndex,
  }));
}

async function ensureImagesColumn(client) {
  await client.query("ALTER TABLE products ADD COLUMN IF NOT EXISTS image_url TEXT");

  const { rows } = await client.query(`
    SELECT data_type, udt_name
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'products'
      AND column_name = 'images'
    LIMIT 1
  `);

  if (rows.length === 0) {
    await client.query("ALTER TABLE products ADD COLUMN images JSONB DEFAULT '[]'::jsonb");
    return;
  }

  if (rows[0].data_type === "jsonb") {
    await client.query("ALTER TABLE products ALTER COLUMN images SET DEFAULT '[]'::jsonb");
    return;
  }

  await client.query(
    "ALTER TABLE products ADD COLUMN IF NOT EXISTS images_gallery_jsonb JSONB DEFAULT '[]'::jsonb",
  );
  await client.query(`
    UPDATE products
    SET images_gallery_jsonb = COALESCE(to_jsonb(images), '[]'::jsonb)
    WHERE images IS NOT NULL
  `);
  await client.query("ALTER TABLE products DROP COLUMN images");
  await client.query("ALTER TABLE products RENAME COLUMN images_gallery_jsonb TO images");
  await client.query("ALTER TABLE products ALTER COLUMN images SET DEFAULT '[]'::jsonb");
}

async function normalizeExistingRows(client) {
  const { rows } = await client.query("SELECT id, name, image_url, images FROM products");

  for (const row of rows) {
    const images = normalizeImages(row);
    const primaryUrl = images.find((image) => image.isPrimary)?.url || images[0]?.url || null;
    await client.query("UPDATE products SET images = $1::jsonb, image_url = $2 WHERE id = $3", [
      JSON.stringify(images),
      primaryUrl,
      row.id,
    ]);
  }
}

async function addDatabaseGuards(client) {
  await client.query(`
    CREATE OR REPLACE FUNCTION public.products_images_is_valid(value jsonb)
    RETURNS boolean
    LANGUAGE sql
    IMMUTABLE
    AS $$
      SELECT
        value IS NULL
        OR (
          jsonb_typeof(value) = 'array'
          AND jsonb_array_length(value) <= 15
          AND NOT EXISTS (
            SELECT 1
            FROM jsonb_array_elements(value) AS image
            WHERE jsonb_typeof(image) <> 'object'
              OR COALESCE(image->>'url', '') !~ '^(https?://|/(?!/))'
              OR COALESCE(image->>'id', '') = ''
              OR COALESCE(image->>'alt', '') = ''
          )
          AND (
            jsonb_array_length(value) = 0
            OR (
              SELECT count(*)
              FROM jsonb_array_elements(value) AS image
              WHERE COALESCE((image->>'isPrimary')::boolean, false)
            ) = 1
          )
        )
    $$;
  `);

  await client.query(`
    ALTER TABLE products
    DROP CONSTRAINT IF EXISTS products_images_gallery_valid
  `);

  await client.query(`
    ALTER TABLE products
    ADD CONSTRAINT products_images_gallery_valid
    CHECK (public.products_images_is_valid(images))
  `);

  await client.query(`
    CREATE OR REPLACE FUNCTION public.sync_product_primary_image()
    RETURNS trigger
    LANGUAGE plpgsql
    AS $$
    DECLARE
      primary_url text;
    BEGIN
      IF NEW.images IS NULL OR jsonb_typeof(NEW.images) <> 'array' OR jsonb_array_length(NEW.images) = 0 THEN
        NEW.image_url = NULL;
        RETURN NEW;
      END IF;

      SELECT image->>'url'
      INTO primary_url
      FROM jsonb_array_elements(NEW.images) AS image
      WHERE COALESCE((image->>'isPrimary')::boolean, false)
      ORDER BY COALESCE((image->>'order')::int, 0)
      LIMIT 1;

      IF primary_url IS NULL THEN
        SELECT image->>'url'
        INTO primary_url
        FROM jsonb_array_elements(NEW.images) AS image
        ORDER BY COALESCE((image->>'order')::int, 0)
        LIMIT 1;
      END IF;

      NEW.image_url = primary_url;
      RETURN NEW;
    END;
    $$;
  `);

  await client.query("DROP TRIGGER IF EXISTS trg_sync_product_primary_image ON products");
  await client.query(`
    CREATE TRIGGER trg_sync_product_primary_image
    BEFORE INSERT OR UPDATE OF images ON products
    FOR EACH ROW
    EXECUTE FUNCTION public.sync_product_primary_image()
  `);
}

async function runMigration() {
  const client = new Client({ connectionString });

  try {
    await client.connect();
    await client.query("BEGIN");
    await ensureImagesColumn(client);
    await client.query(
      "UPDATE products SET images = '[]'::jsonb WHERE images IS NULL OR jsonb_typeof(images) <> 'array'",
    );
    await normalizeExistingRows(client);
    await addDatabaseGuards(client);
    await client.query("COMMIT");
    console.log(
      "Gallery migration completed. products.images is JSONB and image_url mirrors the primary image.",
    );
  } catch (err) {
    await client.query("ROLLBACK").catch(() => undefined);
    console.error("Gallery migration failed:", err);
    process.exitCode = 1;
  } finally {
    await client.end();
  }
}

runMigration();
