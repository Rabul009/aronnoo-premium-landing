-- Public catalog media bucket. Reads are public; writes are restricted to
-- authenticated Aronnoo admins and catalog-specific key prefixes.
INSERT INTO storage.buckets (name, public, cors_rules)
VALUES (
  'product_media',
  true,
  '[{"allowedOrigins":["http://127.0.0.1:8083","http://localhost:8083","https://aronnoo.store","https://www.aronnoo.store"],"allowedMethods":["GET","POST","PUT","DELETE","HEAD","OPTIONS"],"allowedHeaders":["authorization","content-type","x-client-info"],"exposeHeaders":["etag"],"maxAgeSeconds":3600}]'::jsonb
) ON CONFLICT (name) DO UPDATE SET
  public = EXCLUDED.public,
  cors_rules = EXCLUDED.cors_rules;

ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS storage_admin_media_insert ON storage.objects;
CREATE POLICY storage_admin_media_insert
  ON storage.objects
  FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket IN ('products', 'uploads', 'product_media')
    AND (storage.foldername(key))[1] IN ('products', 'categories')
    AND public.is_admin()
  );

DROP POLICY IF EXISTS storage_admin_media_update ON storage.objects;
CREATE POLICY storage_admin_media_update
  ON storage.objects
  FOR UPDATE
  TO authenticated
  USING (
    bucket IN ('products', 'uploads', 'product_media')
    AND (storage.foldername(key))[1] IN ('products', 'categories')
    AND public.is_admin()
  )
  WITH CHECK (
    bucket IN ('products', 'uploads', 'product_media')
    AND (storage.foldername(key))[1] IN ('products', 'categories')
    AND public.is_admin()
  );

DROP POLICY IF EXISTS storage_admin_media_delete ON storage.objects;
CREATE POLICY storage_admin_media_delete
  ON storage.objects
  FOR DELETE
  TO authenticated
  USING (
    bucket IN ('products', 'uploads', 'product_media')
    AND (storage.foldername(key))[1] IN ('products', 'categories')
    AND public.is_admin()
  );

DROP POLICY IF EXISTS storage_public_media_select ON storage.objects;
CREATE POLICY storage_public_media_select
  ON storage.objects
  FOR SELECT
  TO anon, authenticated
  USING (bucket IN ('products', 'uploads', 'product_media'));

GRANT USAGE ON SCHEMA storage TO anon, authenticated;
GRANT SELECT ON storage.objects TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON storage.objects TO authenticated;
