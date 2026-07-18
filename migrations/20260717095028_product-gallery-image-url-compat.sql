ALTER TABLE public.products
ADD COLUMN IF NOT EXISTS image_url text;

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
          WHERE image->'isPrimary' = 'true'::jsonb
        ) = 1
      )
    )
$$;

UPDATE public.products AS product
SET image_url = COALESCE(
  (
    SELECT image->>'url'
    FROM jsonb_array_elements(product.images) WITH ORDINALITY AS gallery(image, position)
    WHERE image->'isPrimary' = 'true'::jsonb
      AND COALESCE(image->>'url', '') ~ '^(https?://|/(?!/))'
    ORDER BY
      CASE
        WHEN COALESCE(image->>'order', '') ~ '^-?[0-9]+$' THEN (image->>'order')::int
        ELSE position::int
      END,
      position
    LIMIT 1
  ),
  (
    SELECT image->>'url'
    FROM jsonb_array_elements(product.images) WITH ORDINALITY AS gallery(image, position)
    WHERE COALESCE(image->>'url', '') ~ '^(https?://|/(?!/))'
    ORDER BY
      CASE
        WHEN COALESCE(image->>'order', '') ~ '^-?[0-9]+$' THEN (image->>'order')::int
        ELSE position::int
      END,
      position
    LIMIT 1
  )
)
WHERE product.images IS NOT NULL
  AND jsonb_typeof(product.images) = 'array';

UPDATE public.products
SET image_url = NULL
WHERE images IS NULL
  OR jsonb_typeof(images) <> 'array'
  OR jsonb_array_length(images) = 0;

ALTER TABLE public.products
DROP CONSTRAINT IF EXISTS products_images_gallery_valid;

ALTER TABLE public.products
ADD CONSTRAINT products_images_gallery_valid
CHECK (public.products_images_is_valid(images));

CREATE OR REPLACE FUNCTION public.sync_product_primary_image()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  primary_url text;
BEGIN
  IF NEW.images IS NULL
     OR jsonb_typeof(NEW.images) <> 'array'
     OR jsonb_array_length(NEW.images) = 0 THEN
    NEW.image_url = NULL;
    RETURN NEW;
  END IF;

  SELECT image->>'url'
  INTO primary_url
  FROM jsonb_array_elements(NEW.images) WITH ORDINALITY AS gallery(image, position)
  WHERE image->'isPrimary' = 'true'::jsonb
    AND COALESCE(image->>'url', '') ~ '^(https?://|/(?!/))'
  ORDER BY
    CASE
      WHEN COALESCE(image->>'order', '') ~ '^-?[0-9]+$' THEN (image->>'order')::int
      ELSE position::int
    END,
    position
  LIMIT 1;

  IF primary_url IS NULL THEN
    SELECT image->>'url'
    INTO primary_url
    FROM jsonb_array_elements(NEW.images) WITH ORDINALITY AS gallery(image, position)
    WHERE COALESCE(image->>'url', '') ~ '^(https?://|/(?!/))'
    ORDER BY
      CASE
        WHEN COALESCE(image->>'order', '') ~ '^-?[0-9]+$' THEN (image->>'order')::int
        ELSE position::int
      END,
      position
    LIMIT 1;
  END IF;

  NEW.image_url = primary_url;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_sync_product_primary_image ON public.products;

CREATE TRIGGER trg_sync_product_primary_image
BEFORE INSERT OR UPDATE OF images ON public.products
FOR EACH ROW
EXECUTE FUNCTION public.sync_product_primary_image();
