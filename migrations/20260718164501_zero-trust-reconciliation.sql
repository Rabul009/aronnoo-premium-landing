-- Zero-trust reconciliation for drifted Aronnoo databases.
-- The migration is intentionally idempotent and repairs known legacy data before
-- adding foreign keys or unique constraints.

DROP TRIGGER IF EXISTS on_order_insert ON public.orders;
DROP FUNCTION IF EXISTS public.decrement_stock_on_order();

CREATE TABLE IF NOT EXISTS public.api_rate_limits (
  key_hash text PRIMARY KEY,
  request_count integer NOT NULL DEFAULT 0 CHECK (request_count >= 0),
  reset_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_api_rate_limits_reset_at
  ON public.api_rate_limits (reset_at);

CREATE OR REPLACE FUNCTION public.consume_api_rate_limit(
  p_key_hash text,
  p_limit integer,
  p_window_seconds integer
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  request_allowed boolean;
BEGIN
  IF p_key_hash IS NULL
     OR length(p_key_hash) <> 64
     OR p_limit < 1
     OR p_window_seconds < 1 THEN
    RETURN false;
  END IF;

  DELETE FROM public.api_rate_limits
  WHERE reset_at < CURRENT_TIMESTAMP - interval '1 day';

  INSERT INTO public.api_rate_limits AS limits (
    key_hash, request_count, reset_at, updated_at
  ) VALUES (
    p_key_hash,
    1,
    CURRENT_TIMESTAMP + make_interval(secs => p_window_seconds),
    CURRENT_TIMESTAMP
  )
  ON CONFLICT (key_hash) DO UPDATE
  SET request_count = CASE
        WHEN limits.reset_at <= CURRENT_TIMESTAMP THEN 1
        ELSE limits.request_count + 1
      END,
      reset_at = CASE
        WHEN limits.reset_at <= CURRENT_TIMESTAMP
          THEN CURRENT_TIMESTAMP + make_interval(secs => p_window_seconds)
        ELSE limits.reset_at
      END,
      updated_at = CURRENT_TIMESTAMP
  RETURNING request_count <= p_limit INTO request_allowed;

  RETURN request_allowed;
END;
$$;

REVOKE ALL ON FUNCTION public.consume_api_rate_limit(text, integer, integer)
  FROM PUBLIC, anon, authenticated;

-- Repair legacy auth references before enforcing foreign keys.
UPDATE public.orders AS row
SET user_id = NULL
WHERE row.user_id IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM auth.users AS account WHERE account.id = row.user_id);

ALTER TABLE public.products ALTER COLUMN user_id DROP NOT NULL;
UPDATE public.products AS row
SET user_id = NULL
WHERE row.user_id IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM auth.users AS account WHERE account.id = row.user_id);

UPDATE public.incomplete_orders AS row
SET user_id = NULL
WHERE row.user_id IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM auth.users AS account WHERE account.id = row.user_id);

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'admins_user_id_fkey') THEN
    ALTER TABLE public.admins
      ADD CONSTRAINT admins_user_id_fkey
      FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'users_id_fkey') THEN
    ALTER TABLE public.users
      ADD CONSTRAINT users_id_fkey
      FOREIGN KEY (id) REFERENCES auth.users(id) ON DELETE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'products_user_id_fkey') THEN
    ALTER TABLE public.products
      ADD CONSTRAINT products_user_id_fkey
      FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE SET NULL;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'orders_user_id_fkey') THEN
    ALTER TABLE public.orders
      ADD CONSTRAINT orders_user_id_fkey
      FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE SET NULL;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'incomplete_orders_user_id_fkey') THEN
    ALTER TABLE public.incomplete_orders
      ADD CONSTRAINT incomplete_orders_user_id_fkey
      FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE SET NULL;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'reviews_user_id_fkey') THEN
    ALTER TABLE public.reviews
      ADD CONSTRAINT reviews_user_id_fkey
      FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'wishlists_user_id_fkey') THEN
    ALTER TABLE public.wishlists
      ADD CONSTRAINT wishlists_user_id_fkey
      FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
  END IF;
END;
$$;

ALTER TABLE public.products DROP CONSTRAINT IF EXISTS products_compare_price_check;
ALTER TABLE public.products
  ADD CONSTRAINT products_compare_price_check
  CHECK (compare_price IS NULL OR compare_price >= price);

CREATE INDEX IF NOT EXISTS idx_products_active_created_at
  ON public.products (is_active, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_products_active_category
  ON public.products (is_active, category);
CREATE INDEX IF NOT EXISTS idx_products_active_price
  ON public.products (is_active, price);
CREATE UNIQUE INDEX IF NOT EXISTS idx_coupons_code_case_insensitive
  ON public.coupons (lower(code));

-- Preserve only the earliest recovery if a legacy database contains duplicates.
WITH ranked AS (
  SELECT id,
         row_number() OVER (
           PARTITION BY recovered_order_id
           ORDER BY updated_at ASC, created_at ASC, id ASC
         ) AS recovery_rank
  FROM public.incomplete_orders
  WHERE recovered_order_id IS NOT NULL
)
UPDATE public.incomplete_orders AS draft
SET recovered_order_id = NULL,
    status = 'abandoned',
    updated_at = CURRENT_TIMESTAMP
FROM ranked
WHERE ranked.id = draft.id
  AND ranked.recovery_rank > 1;

ALTER TABLE public.incomplete_orders
  DROP CONSTRAINT IF EXISTS incomplete_orders_status_check;
ALTER TABLE public.incomplete_orders
  ADD CONSTRAINT incomplete_orders_status_check
  CHECK (status IN ('incomplete', 'recovered', 'abandoned'));

DROP INDEX IF EXISTS public.idx_incomplete_orders_recovered_order_id;
CREATE UNIQUE INDEX idx_incomplete_orders_recovered_order_id
  ON public.incomplete_orders (recovered_order_id)
  WHERE recovered_order_id IS NOT NULL;

ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS guest_tracking_token_hash text,
  ADD COLUMN IF NOT EXISTS inventory_released_at timestamptz,
  ADD COLUMN IF NOT EXISTS coupon_released_at timestamptz,
  ADD COLUMN IF NOT EXISTS courier_status text NOT NULL DEFAULT 'not_requested',
  ADD COLUMN IF NOT EXISTS courier_attempt_id uuid,
  ADD COLUMN IF NOT EXISTS courier_consignment_id text,
  ADD COLUMN IF NOT EXISTS courier_error text,
  ADD COLUMN IF NOT EXISTS courier_updated_at timestamptz;

ALTER TABLE public.orders DROP CONSTRAINT IF EXISTS orders_status_check;
ALTER TABLE public.orders
  ADD CONSTRAINT orders_status_check
  CHECK (status IN (
    'pending', 'processing', 'shipped', 'delivered',
    'return_requested', 'returned', 'cancelled'
  ));

ALTER TABLE public.orders DROP CONSTRAINT IF EXISTS orders_courier_status_check;
ALTER TABLE public.orders
  ADD CONSTRAINT orders_courier_status_check
  CHECK (courier_status IN (
    'not_requested', 'creating', 'created', 'reconcile_required', 'failed'
  ));

CREATE UNIQUE INDEX IF NOT EXISTS idx_orders_guest_tracking_token_hash
  ON public.orders (guest_tracking_token_hash)
  WHERE guest_tracking_token_hash IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.order_status_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  from_status text,
  to_status text NOT NULL,
  changed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  note text,
  created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT order_status_history_status_check
    CHECK (to_status IN (
      'pending', 'processing', 'shipped', 'delivered',
      'return_requested', 'returned', 'cancelled'
    )),
  CONSTRAINT order_status_history_note_check
    CHECK (note IS NULL OR char_length(note) <= 500)
);
CREATE INDEX IF NOT EXISTS idx_order_status_history_order_created
  ON public.order_status_history (order_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.newsletter_subscriptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL,
  normalized_email text GENERATED ALWAYS AS (lower(btrim(email))) STORED,
  status text NOT NULL DEFAULT 'active',
  consented_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  unsubscribed_at timestamptz,
  source text NOT NULL DEFAULT 'footer',
  created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT newsletter_subscriptions_email_check
    CHECK (char_length(email) BETWEEN 3 AND 254),
  CONSTRAINT newsletter_subscriptions_status_check
    CHECK (status IN ('active', 'unsubscribed')),
  CONSTRAINT newsletter_subscriptions_source_check
    CHECK (char_length(source) BETWEEN 1 AND 64)
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_newsletter_normalized_email
  ON public.newsletter_subscriptions (normalized_email);
CREATE INDEX IF NOT EXISTS idx_newsletter_status_created_at
  ON public.newsletter_subscriptions (status, created_at DESC);

ALTER TABLE public.store_settings
  ALTER COLUMN contact_email DROP NOT NULL,
  ALTER COLUMN contact_email DROP DEFAULT,
  ALTER COLUMN contact_phone DROP NOT NULL,
  ALTER COLUMN contact_phone DROP DEFAULT,
  ADD COLUMN IF NOT EXISTS contact_address text,
  ADD COLUMN IF NOT EXISTS facebook_url text,
  ADD COLUMN IF NOT EXISTS instagram_url text,
  ADD COLUMN IF NOT EXISTS youtube_url text;

UPDATE public.store_settings
SET contact_email = NULL
WHERE lower(contact_email) = 'admin@aronnoo.com';
UPDATE public.store_settings
SET contact_phone = NULL
WHERE regexp_replace(contact_phone, '[^0-9]+', '', 'g') IN ('8801234567890', '1234567890');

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
  meta_pixel_enabled,
  meta_pixel_id,
  meta_capi_enabled,
  meta_advanced_matching,
  tracking_enabled
FROM public.store_settings;

ALTER TABLE public.newsletter_subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.newsletter_subscriptions FORCE ROW LEVEL SECURITY;
ALTER TABLE public.order_status_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_status_history FORCE ROW LEVEL SECURITY;

DO $$
DECLARE
  policy_row record;
BEGIN
  FOR policy_row IN
    SELECT schemaname, tablename, policyname
    FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename IN ('newsletter_subscriptions', 'order_status_history')
  LOOP
    EXECUTE format(
      'DROP POLICY IF EXISTS %I ON %I.%I',
      policy_row.policyname,
      policy_row.schemaname,
      policy_row.tablename
    );
  END LOOP;
END;
$$;

CREATE POLICY newsletter_subscriptions_admin_read
ON public.newsletter_subscriptions FOR SELECT TO authenticated
USING (public.is_admin());
CREATE POLICY newsletter_subscriptions_admin_update
ON public.newsletter_subscriptions FOR UPDATE TO authenticated
USING (public.is_admin()) WITH CHECK (public.is_admin());

CREATE POLICY order_status_history_admin_read
ON public.order_status_history FOR SELECT TO authenticated
USING (public.is_admin());

ALTER TABLE public.admins FORCE ROW LEVEL SECURITY;
ALTER TABLE public.api_rate_limits FORCE ROW LEVEL SECURITY;
ALTER TABLE public.contact_messages FORCE ROW LEVEL SECURITY;
ALTER TABLE public.incomplete_orders FORCE ROW LEVEL SECURITY;
ALTER TABLE public.orders FORCE ROW LEVEL SECURITY;
ALTER TABLE public.store_settings FORCE ROW LEVEL SECURITY;
ALTER TABLE public.users FORCE ROW LEVEL SECURITY;

REVOKE ALL ON public.products, public.categories, public.coupons,
  public.delivery_zones FROM anon, authenticated;
GRANT SELECT ON public.products, public.categories, public.coupons,
  public.delivery_zones TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON public.products, public.categories,
  public.coupons, public.delivery_zones TO authenticated;

REVOKE ALL ON public.reviews FROM anon, authenticated;
GRANT SELECT ON public.reviews TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON public.reviews TO authenticated;

REVOKE ALL ON public.wishlists FROM anon, authenticated;
GRANT SELECT, INSERT, DELETE ON public.wishlists TO authenticated;

REVOKE ALL ON public.users FROM anon, authenticated;
GRANT SELECT, INSERT ON public.users TO authenticated;

REVOKE ALL ON public.orders FROM anon, authenticated;
GRANT SELECT ON public.orders TO anon, authenticated;

REVOKE ALL ON public.incomplete_orders FROM anon, authenticated;
GRANT SELECT, UPDATE ON public.incomplete_orders TO authenticated;

REVOKE ALL ON public.newsletter_subscriptions, public.order_status_history
  FROM anon, authenticated;
GRANT SELECT, UPDATE ON public.newsletter_subscriptions TO authenticated;
GRANT SELECT ON public.order_status_history TO authenticated;

GRANT SELECT ON public.public_store_settings TO anon, authenticated;
REVOKE ALL ON public.store_settings, public.api_rate_limits,
  public.contact_messages FROM anon;

REVOKE ALL ON FUNCTION public.is_admin() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_admin() TO anon, authenticated;
