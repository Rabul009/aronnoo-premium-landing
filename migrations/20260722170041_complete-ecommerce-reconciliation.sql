-- Aronnoo complete ecommerce reconciliation.
-- This migration intentionally follows already-applied migrations and is
-- idempotent so drifted audit databases converge without rewriting history.

CREATE EXTENSION IF NOT EXISTS pg_trgm;

DROP TRIGGER IF EXISTS on_order_insert ON public.orders;
DROP FUNCTION IF EXISTS public.decrement_stock_on_order();

CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.admins
    WHERE user_id = (SELECT auth.uid())
  );
$$;

REVOKE ALL ON FUNCTION public.is_admin() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_admin() TO anon, authenticated;

ALTER TABLE public.store_settings
  ADD COLUMN IF NOT EXISTS return_policy_enabled boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS return_window_days integer,
  ADD COLUMN IF NOT EXISTS privacy_policy_url text,
  ADD COLUMN IF NOT EXISTS terms_url text,
  ADD COLUMN IF NOT EXISTS shipping_info_url text,
  ADD COLUMN IF NOT EXISTS tracking_resources jsonb NOT NULL DEFAULT '[]'::jsonb;

ALTER TABLE public.reviews
  ADD COLUMN IF NOT EXISTS order_id uuid,
  ADD COLUMN IF NOT EXISTS verified_purchase boolean NOT NULL DEFAULT false;

DO $do$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'reviews_order_id_fkey'
      AND conrelid = 'public.reviews'::regclass
  ) THEN
    ALTER TABLE public.reviews
      ADD CONSTRAINT reviews_order_id_fkey
      FOREIGN KEY (order_id) REFERENCES public.orders(id) ON DELETE SET NULL;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'products_price_stock_check'
      AND conrelid = 'public.products'::regclass
  ) THEN
    ALTER TABLE public.products
      ADD CONSTRAINT products_price_stock_check
      CHECK (price >= 0 AND COALESCE(stock, 0) >= 0);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'orders_total_amount_check'
      AND conrelid = 'public.orders'::regclass
  ) THEN
    ALTER TABLE public.orders
      ADD CONSTRAINT orders_total_amount_check CHECK (total_amount >= 0);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'incomplete_orders_cart_total_check'
      AND conrelid = 'public.incomplete_orders'::regclass
  ) THEN
    ALTER TABLE public.incomplete_orders
      ADD CONSTRAINT incomplete_orders_cart_total_check
      CHECK (cart_total IS NULL OR cart_total >= 0);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'reviews_verified_purchase_check'
      AND conrelid = 'public.reviews'::regclass
  ) THEN
    ALTER TABLE public.reviews
      ADD CONSTRAINT reviews_verified_purchase_check
      CHECK (verified_purchase = false OR order_id IS NOT NULL);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'store_settings_return_window_check'
      AND conrelid = 'public.store_settings'::regclass
  ) THEN
    ALTER TABLE public.store_settings
      ADD CONSTRAINT store_settings_return_window_check
      CHECK (return_window_days IS NULL OR return_window_days BETWEEN 1 AND 365);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'store_settings_tracking_resources_check'
      AND conrelid = 'public.store_settings'::regclass
  ) THEN
    ALTER TABLE public.store_settings
      ADD CONSTRAINT store_settings_tracking_resources_check
      CHECK (jsonb_typeof(tracking_resources) = 'array' AND jsonb_array_length(tracking_resources) <= 20);
  END IF;
END
$do$;

CREATE TABLE IF NOT EXISTS public.return_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  reason text NOT NULL,
  status text NOT NULL DEFAULT 'requested',
  admin_note text,
  requested_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  resolved_at timestamptz,
  received_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT return_requests_status_check
    CHECK (status IN ('requested', 'approved', 'rejected', 'received', 'cancelled')),
  CONSTRAINT return_requests_reason_check
    CHECK (char_length(reason) BETWEEN 10 AND 1000),
  CONSTRAINT return_requests_admin_note_check
    CHECK (admin_note IS NULL OR char_length(admin_note) <= 1000)
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_reviews_verified_order_product
  ON public.reviews (order_id, product_id)
  WHERE order_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_reviews_product_created
  ON public.reviews (product_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_reviews_user_id
  ON public.reviews (user_id);
CREATE INDEX IF NOT EXISTS idx_reviews_order_id
  ON public.reviews (order_id);
CREATE INDEX IF NOT EXISTS idx_orders_delivery_zone_id
  ON public.orders (delivery_zone_id);
CREATE INDEX IF NOT EXISTS idx_incomplete_orders_delivery_zone_id
  ON public.incomplete_orders (delivery_zone_id);
CREATE INDEX IF NOT EXISTS idx_order_status_history_changed_by
  ON public.order_status_history (changed_by);
CREATE INDEX IF NOT EXISTS idx_return_requests_order_id
  ON public.return_requests (order_id);
CREATE INDEX IF NOT EXISTS idx_return_requests_user_requested
  ON public.return_requests (user_id, requested_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS idx_return_requests_active_order
  ON public.return_requests (order_id)
  WHERE status IN ('requested', 'approved');
CREATE INDEX IF NOT EXISTS idx_products_name_trgm
  ON public.products USING gin (lower(name) gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_products_description_trgm
  ON public.products USING gin (lower(COALESCE(description, '')) gin_trgm_ops);

ALTER TABLE public.admins ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admins FORCE ROW LEVEL SECURITY;
ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.products FORCE ROW LEVEL SECURITY;
ALTER TABLE public.categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.categories FORCE ROW LEVEL SECURITY;
ALTER TABLE public.coupons ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.coupons FORCE ROW LEVEL SECURITY;
ALTER TABLE public.delivery_zones ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.delivery_zones FORCE ROW LEVEL SECURITY;
ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.orders FORCE ROW LEVEL SECURITY;
ALTER TABLE public.incomplete_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.incomplete_orders FORCE ROW LEVEL SECURITY;
ALTER TABLE public.reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reviews FORCE ROW LEVEL SECURITY;
ALTER TABLE public.wishlists ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.wishlists FORCE ROW LEVEL SECURITY;
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.users FORCE ROW LEVEL SECURITY;
ALTER TABLE public.store_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.store_settings FORCE ROW LEVEL SECURITY;
ALTER TABLE public.newsletter_subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.newsletter_subscriptions FORCE ROW LEVEL SECURITY;
ALTER TABLE public.order_status_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_status_history FORCE ROW LEVEL SECURITY;
ALTER TABLE public.contact_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.contact_messages FORCE ROW LEVEL SECURITY;
ALTER TABLE public.api_rate_limits ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.api_rate_limits FORCE ROW LEVEL SECURITY;
ALTER TABLE public.return_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.return_requests FORCE ROW LEVEL SECURITY;

DO $do$
DECLARE
  policy_row record;
BEGIN
  FOR policy_row IN
    SELECT schemaname, tablename, policyname
    FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename IN (
        'admins', 'products', 'categories', 'coupons', 'delivery_zones',
        'orders', 'incomplete_orders', 'reviews', 'wishlists', 'users',
        'store_settings', 'newsletter_subscriptions', 'order_status_history',
        'contact_messages', 'api_rate_limits', 'return_requests'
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

CREATE POLICY admins_self_or_admin_read
ON public.admins FOR SELECT TO authenticated
USING (user_id = (SELECT auth.uid()) OR public.is_admin());

CREATE POLICY products_active_public_read
ON public.products FOR SELECT TO anon, authenticated
USING (is_active = true);
CREATE POLICY products_admin_all
ON public.products FOR ALL TO authenticated
USING (public.is_admin()) WITH CHECK (public.is_admin());

CREATE POLICY categories_active_public_read
ON public.categories FOR SELECT TO anon, authenticated
USING (is_active = true);
CREATE POLICY categories_admin_all
ON public.categories FOR ALL TO authenticated
USING (public.is_admin()) WITH CHECK (public.is_admin());

CREATE POLICY coupons_admin_all
ON public.coupons FOR ALL TO authenticated
USING (public.is_admin()) WITH CHECK (public.is_admin());

CREATE POLICY delivery_zones_active_public_read
ON public.delivery_zones FOR SELECT TO anon, authenticated
USING (is_active = true);
CREATE POLICY delivery_zones_admin_all
ON public.delivery_zones FOR ALL TO authenticated
USING (public.is_admin()) WITH CHECK (public.is_admin());

CREATE POLICY orders_owner_read
ON public.orders FOR SELECT TO authenticated
USING (user_id = (SELECT auth.uid()));
CREATE POLICY orders_admin_read
ON public.orders FOR SELECT TO authenticated
USING (public.is_admin());
CREATE POLICY orders_admin_update
ON public.orders FOR UPDATE TO authenticated
USING (public.is_admin()) WITH CHECK (public.is_admin());

CREATE POLICY incomplete_orders_admin_read
ON public.incomplete_orders FOR SELECT TO authenticated
USING (public.is_admin());
CREATE POLICY incomplete_orders_admin_update
ON public.incomplete_orders FOR UPDATE TO authenticated
USING (public.is_admin()) WITH CHECK (public.is_admin());

CREATE POLICY reviews_public_read
ON public.reviews FOR SELECT TO anon, authenticated
USING (true);

CREATE POLICY wishlists_owner_read
ON public.wishlists FOR SELECT TO authenticated
USING (user_id = (SELECT auth.uid()));
CREATE POLICY wishlists_owner_insert
ON public.wishlists FOR INSERT TO authenticated
WITH CHECK (user_id = (SELECT auth.uid()));
CREATE POLICY wishlists_owner_delete
ON public.wishlists FOR DELETE TO authenticated
USING (user_id = (SELECT auth.uid()));

CREATE POLICY users_owner_read
ON public.users FOR SELECT TO authenticated
USING (id = (SELECT auth.uid()));
CREATE POLICY users_owner_insert
ON public.users FOR INSERT TO authenticated
WITH CHECK (id = (SELECT auth.uid()));
CREATE POLICY users_owner_update
ON public.users FOR UPDATE TO authenticated
USING (id = (SELECT auth.uid())) WITH CHECK (id = (SELECT auth.uid()));

CREATE POLICY store_settings_admin_all
ON public.store_settings FOR ALL TO authenticated
USING (public.is_admin()) WITH CHECK (public.is_admin());
CREATE POLICY newsletter_subscriptions_admin_read
ON public.newsletter_subscriptions FOR SELECT TO authenticated
USING (public.is_admin());
CREATE POLICY newsletter_subscriptions_admin_update
ON public.newsletter_subscriptions FOR UPDATE TO authenticated
USING (public.is_admin()) WITH CHECK (public.is_admin());
CREATE POLICY order_status_history_admin_read
ON public.order_status_history FOR SELECT TO authenticated
USING (public.is_admin());
CREATE POLICY contact_messages_admin_read
ON public.contact_messages FOR SELECT TO authenticated
USING (public.is_admin());
CREATE POLICY contact_messages_admin_update
ON public.contact_messages FOR UPDATE TO authenticated
USING (public.is_admin()) WITH CHECK (public.is_admin());

CREATE POLICY return_requests_owner_read
ON public.return_requests FOR SELECT TO authenticated
USING (user_id = (SELECT auth.uid()));
CREATE POLICY return_requests_admin_all
ON public.return_requests FOR ALL TO authenticated
USING (public.is_admin()) WITH CHECK (public.is_admin());

REVOKE ALL ON public.admins, public.products, public.categories,
  public.coupons, public.delivery_zones, public.orders,
  public.incomplete_orders, public.reviews, public.wishlists, public.users,
  public.store_settings, public.newsletter_subscriptions,
  public.order_status_history, public.contact_messages,
  public.api_rate_limits, public.return_requests
FROM anon, authenticated;

GRANT USAGE ON SCHEMA public TO anon, authenticated;
GRANT SELECT ON public.products, public.categories, public.delivery_zones,
  public.reviews TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.products, public.categories,
  public.coupons, public.delivery_zones TO authenticated;
GRANT SELECT ON public.admins TO authenticated;
GRANT SELECT, INSERT, DELETE ON public.wishlists TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.users TO authenticated;
GRANT SELECT ON public.orders TO authenticated;
GRANT SELECT, UPDATE ON public.incomplete_orders TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.store_settings TO authenticated;
GRANT SELECT, UPDATE ON public.newsletter_subscriptions,
  public.contact_messages TO authenticated;
GRANT SELECT ON public.order_status_history TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.return_requests TO authenticated;

DROP VIEW IF EXISTS public.public_store_settings;
CREATE VIEW public.public_store_settings AS
SELECT
  store_name,
  contact_email,
  contact_phone,
  contact_address,
  currency,
  maintenance_mode,
  facebook_url,
  instagram_url,
  youtube_url,
  return_policy_enabled,
  return_window_days,
  privacy_policy_url,
  terms_url,
  shipping_info_url,
  meta_pixel_enabled,
  meta_pixel_id,
  meta_capi_enabled,
  meta_advanced_matching,
  tracking_enabled,
  tracking_resources
FROM public.store_settings;

REVOKE ALL ON public.public_store_settings FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.public_store_settings TO anon, authenticated;
