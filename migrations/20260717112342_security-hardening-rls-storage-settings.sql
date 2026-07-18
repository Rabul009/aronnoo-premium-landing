ALTER TABLE public.incomplete_orders
ADD COLUMN IF NOT EXISTS client_token_hash text;

CREATE INDEX IF NOT EXISTS idx_incomplete_orders_client_token_hash
ON public.incomplete_orders (client_token_hash)
WHERE client_token_hash IS NOT NULL;

DO $do$
DECLARE
  policy_row record;
BEGIN
  FOR policy_row IN
    SELECT schemaname, tablename, policyname
    FROM pg_policies
    WHERE
      (
        schemaname = 'public'
        AND tablename IN (
          'admins',
          'categories',
          'coupons',
          'delivery_zones',
          'incomplete_orders',
          'orders',
          'products',
          'store_settings'
        )
      )
      OR (
        schemaname = 'storage'
        AND tablename = 'objects'
        AND (
          policyname IN (
            'Auth Insert',
            'Auth Insert Uploads',
            'Public Access',
            'Public Access Uploads'
          )
          OR policyname LIKE 'storage_%'
          OR policyname LIKE 'Storage %'
        )
      )
  LOOP
    EXECUTE format(
      'DROP POLICY IF EXISTS %I ON %I.%I',
      policy_row.policyname,
      policy_row.schemaname,
      policy_row.tablename
    );
  END LOOP;
END
$do$;

CREATE POLICY admins_self_read
ON public.admins
FOR SELECT
TO public
USING (user_id = auth.uid());

CREATE POLICY products_active_public_read
ON public.products
FOR SELECT
TO public
USING (is_active = true);

CREATE POLICY products_admin_read
ON public.products
FOR SELECT
TO public
USING (public.is_admin());

CREATE POLICY products_admin_insert
ON public.products
FOR INSERT
TO public
WITH CHECK (public.is_admin());

CREATE POLICY products_admin_update
ON public.products
FOR UPDATE
TO public
USING (public.is_admin())
WITH CHECK (public.is_admin());

CREATE POLICY products_admin_delete
ON public.products
FOR DELETE
TO public
USING (public.is_admin());

CREATE POLICY categories_active_public_read
ON public.categories
FOR SELECT
TO public
USING (is_active = true);

CREATE POLICY categories_admin_read
ON public.categories
FOR SELECT
TO public
USING (public.is_admin());

CREATE POLICY categories_admin_insert
ON public.categories
FOR INSERT
TO public
WITH CHECK (public.is_admin());

CREATE POLICY categories_admin_update
ON public.categories
FOR UPDATE
TO public
USING (public.is_admin())
WITH CHECK (public.is_admin());

CREATE POLICY categories_admin_delete
ON public.categories
FOR DELETE
TO public
USING (public.is_admin());

CREATE POLICY coupons_active_public_read
ON public.coupons
FOR SELECT
TO public
USING (is_active = true);

CREATE POLICY coupons_admin_read
ON public.coupons
FOR SELECT
TO public
USING (public.is_admin());

CREATE POLICY coupons_admin_insert
ON public.coupons
FOR INSERT
TO public
WITH CHECK (public.is_admin());

CREATE POLICY coupons_admin_update
ON public.coupons
FOR UPDATE
TO public
USING (public.is_admin())
WITH CHECK (public.is_admin());

CREATE POLICY coupons_admin_delete
ON public.coupons
FOR DELETE
TO public
USING (public.is_admin());

CREATE POLICY delivery_zones_active_public_read
ON public.delivery_zones
FOR SELECT
TO public
USING (is_active = true);

CREATE POLICY delivery_zones_admin_read
ON public.delivery_zones
FOR SELECT
TO public
USING (public.is_admin());

CREATE POLICY delivery_zones_admin_insert
ON public.delivery_zones
FOR INSERT
TO public
WITH CHECK (public.is_admin());

CREATE POLICY delivery_zones_admin_update
ON public.delivery_zones
FOR UPDATE
TO public
USING (public.is_admin())
WITH CHECK (public.is_admin());

CREATE POLICY delivery_zones_admin_delete
ON public.delivery_zones
FOR DELETE
TO public
USING (public.is_admin());

CREATE POLICY orders_owner_read
ON public.orders
FOR SELECT
TO public
USING (user_id IS NOT NULL AND user_id = auth.uid());

CREATE POLICY orders_admin_read
ON public.orders
FOR SELECT
TO public
USING (public.is_admin());

CREATE POLICY orders_admin_update
ON public.orders
FOR UPDATE
TO public
USING (public.is_admin())
WITH CHECK (public.is_admin());

CREATE POLICY orders_admin_delete
ON public.orders
FOR DELETE
TO public
USING (public.is_admin());

CREATE POLICY incomplete_orders_admin_read
ON public.incomplete_orders
FOR SELECT
TO public
USING (public.is_admin());

CREATE POLICY incomplete_orders_admin_update
ON public.incomplete_orders
FOR UPDATE
TO public
USING (public.is_admin())
WITH CHECK (public.is_admin());

CREATE POLICY store_settings_admin_read
ON public.store_settings
FOR SELECT
TO public
USING (public.is_admin());

CREATE POLICY store_settings_admin_insert
ON public.store_settings
FOR INSERT
TO public
WITH CHECK (public.is_admin());

CREATE POLICY store_settings_admin_update
ON public.store_settings
FOR UPDATE
TO public
USING (public.is_admin())
WITH CHECK (public.is_admin());

DROP VIEW IF EXISTS public.public_store_settings;

CREATE VIEW public.public_store_settings AS
SELECT
  store_name,
  contact_email,
  contact_phone,
  currency,
  maintenance_mode,
  theme,
  meta_pixel_enabled,
  meta_pixel_id,
  meta_advanced_matching,
  tracking_enabled
FROM public.store_settings;

GRANT SELECT ON public.public_store_settings TO public;

CREATE POLICY storage_public_product_read
ON storage.objects
FOR SELECT
TO public
USING (bucket = 'products');

CREATE POLICY storage_public_upload_read
ON storage.objects
FOR SELECT
TO public
USING (bucket = 'uploads');

CREATE POLICY storage_admin_media_insert
ON storage.objects
FOR INSERT
TO public
WITH CHECK (bucket IN ('products', 'uploads') AND public.is_admin());

CREATE POLICY storage_admin_media_update
ON storage.objects
FOR UPDATE
TO public
USING (bucket IN ('products', 'uploads') AND public.is_admin())
WITH CHECK (bucket IN ('products', 'uploads') AND public.is_admin());

CREATE POLICY storage_admin_media_delete
ON storage.objects
FOR DELETE
TO public
USING (bucket IN ('products', 'uploads') AND public.is_admin());
