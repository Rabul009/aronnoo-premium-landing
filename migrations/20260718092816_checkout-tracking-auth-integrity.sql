ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS checkout_key_hash text,
  ADD COLUMN IF NOT EXISTS delivery_zone_id uuid,
  ADD COLUMN IF NOT EXISTS shipping_cost numeric NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS discount_amount numeric NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS coupon_code text;

ALTER TABLE public.incomplete_orders
  ADD COLUMN IF NOT EXISTS shipping_address text,
  ADD COLUMN IF NOT EXISTS delivery_zone_id uuid;

DO $do$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'orders_delivery_zone_id_fkey'
      AND conrelid = 'public.orders'::regclass
  ) THEN
    ALTER TABLE public.orders
      ADD CONSTRAINT orders_delivery_zone_id_fkey
      FOREIGN KEY (delivery_zone_id)
      REFERENCES public.delivery_zones(id)
      ON DELETE SET NULL;
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'incomplete_orders_delivery_zone_id_fkey'
      AND conrelid = 'public.incomplete_orders'::regclass
  ) THEN
    ALTER TABLE public.incomplete_orders
      ADD CONSTRAINT incomplete_orders_delivery_zone_id_fkey
      FOREIGN KEY (delivery_zone_id)
      REFERENCES public.delivery_zones(id)
      ON DELETE SET NULL;
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'orders_shipping_cost_check'
      AND conrelid = 'public.orders'::regclass
  ) THEN
    ALTER TABLE public.orders
      ADD CONSTRAINT orders_shipping_cost_check CHECK (shipping_cost >= 0);
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'orders_discount_amount_check'
      AND conrelid = 'public.orders'::regclass
  ) THEN
    ALTER TABLE public.orders
      ADD CONSTRAINT orders_discount_amount_check CHECK (discount_amount >= 0);
  END IF;

  IF EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'incomplete_orders_completeness_check'
      AND conrelid = 'public.incomplete_orders'::regclass
  ) THEN
    ALTER TABLE public.incomplete_orders
      DROP CONSTRAINT incomplete_orders_completeness_check;
  END IF;

  ALTER TABLE public.incomplete_orders
    ADD CONSTRAINT incomplete_orders_completeness_check
    CHECK (completeness IS NULL OR completeness BETWEEN 0 AND 100);

  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'coupons_value_check'
      AND conrelid = 'public.coupons'::regclass
  ) THEN
    ALTER TABLE public.coupons
      ADD CONSTRAINT coupons_value_check
      CHECK (value > 0 AND (type <> 'percentage' OR value <= 100));
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'coupons_minimum_spend_check'
      AND conrelid = 'public.coupons'::regclass
  ) THEN
    ALTER TABLE public.coupons
      ADD CONSTRAINT coupons_minimum_spend_check
      CHECK (minimum_spend IS NULL OR minimum_spend >= 0);
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'coupons_usage_counts_check'
      AND conrelid = 'public.coupons'::regclass
  ) THEN
    ALTER TABLE public.coupons
      ADD CONSTRAINT coupons_usage_counts_check
      CHECK (
        COALESCE(used_count, 0) >= 0
        AND (usage_limit IS NULL OR usage_limit > 0)
      );
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'delivery_zones_charge_check'
      AND conrelid = 'public.delivery_zones'::regclass
  ) THEN
    ALTER TABLE public.delivery_zones
      ADD CONSTRAINT delivery_zones_charge_check CHECK (charge >= 0);
  END IF;
END
$do$;

CREATE UNIQUE INDEX IF NOT EXISTS idx_orders_checkout_key_hash
  ON public.orders (checkout_key_hash)
  WHERE checkout_key_hash IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_coupons_code_case_insensitive
  ON public.coupons (lower(code));

CREATE UNIQUE INDEX IF NOT EXISTS idx_incomplete_orders_recovered_order_id
  ON public.incomplete_orders (recovered_order_id)
  WHERE recovered_order_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_orders_user_created_at
  ON public.orders (user_id, created_at DESC)
  WHERE user_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_orders_status_created_at
  ON public.orders (status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_incomplete_orders_status_created_at
  ON public.incomplete_orders (status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_incomplete_orders_user_id
  ON public.incomplete_orders (user_id)
  WHERE user_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_reviews_product_id
  ON public.reviews (product_id);

CREATE UNIQUE INDEX IF NOT EXISTS idx_reviews_product_user
  ON public.reviews (product_id, user_id);

CREATE TABLE IF NOT EXISTS public.api_rate_limits (
  key_hash text PRIMARY KEY,
  request_count integer NOT NULL DEFAULT 0 CHECK (request_count >= 0),
  reset_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP
);

ALTER TABLE public.api_rate_limits ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.api_rate_limits FORCE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.api_rate_limits FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.consume_api_rate_limit(
  p_key_hash text,
  p_limit integer,
  p_window_seconds integer
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $function$
DECLARE
  request_allowed boolean;
BEGIN
  IF p_key_hash IS NULL
     OR length(p_key_hash) <> 64
     OR p_limit < 1
     OR p_window_seconds < 1 THEN
    RETURN false;
  END IF;

  INSERT INTO public.api_rate_limits AS limits (
    key_hash,
    request_count,
    reset_at,
    updated_at
  )
  VALUES (
    p_key_hash,
    1,
    CURRENT_TIMESTAMP + make_interval(secs => p_window_seconds),
    CURRENT_TIMESTAMP
  )
  ON CONFLICT (key_hash) DO UPDATE
  SET
    request_count = CASE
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
END
$function$;

REVOKE ALL ON FUNCTION public.consume_api_rate_limit(text, integer, integer)
  FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $function$
  SELECT EXISTS (
    SELECT 1
    FROM public.admins
    WHERE user_id = (SELECT auth.uid())
  );
$function$;

CREATE TABLE IF NOT EXISTS public.contact_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  first_name text NOT NULL CHECK (char_length(first_name) BETWEEN 1 AND 100),
  last_name text NOT NULL CHECK (char_length(last_name) BETWEEN 1 AND 100),
  email text NOT NULL CHECK (char_length(email) BETWEEN 3 AND 254),
  subject text NOT NULL CHECK (char_length(subject) BETWEEN 1 AND 160),
  message text NOT NULL CHECK (char_length(message) BETWEEN 10 AND 5000),
  status text NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'read', 'resolved')),
  created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP
);

ALTER TABLE public.contact_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.contact_messages FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS contact_messages_admin_read ON public.contact_messages;
DROP POLICY IF EXISTS contact_messages_admin_update ON public.contact_messages;

CREATE POLICY contact_messages_admin_read
ON public.contact_messages
FOR SELECT
TO authenticated
USING (public.is_admin());

CREATE POLICY contact_messages_admin_update
ON public.contact_messages
FOR UPDATE
TO authenticated
USING (public.is_admin())
WITH CHECK (public.is_admin());

REVOKE ALL ON TABLE public.contact_messages FROM PUBLIC, anon, authenticated;
GRANT SELECT, UPDATE (status, updated_at) ON public.contact_messages TO authenticated;

REVOKE INSERT, UPDATE, DELETE ON public.admins FROM anon, authenticated;
GRANT SELECT ON public.admins TO authenticated;

DROP POLICY IF EXISTS "Public can insert own profile" ON public.users;
DROP POLICY IF EXISTS "Users can update own profile" ON public.users;
DROP POLICY IF EXISTS "Users can view own profile" ON public.users;
DROP POLICY IF EXISTS users_self_insert ON public.users;
DROP POLICY IF EXISTS users_self_update ON public.users;
DROP POLICY IF EXISTS users_self_read ON public.users;

CREATE POLICY users_self_insert
ON public.users
FOR INSERT
TO authenticated
WITH CHECK (id = (SELECT auth.uid()) AND role = 'customer');

CREATE POLICY users_self_update
ON public.users
FOR UPDATE
TO authenticated
USING (id = (SELECT auth.uid()))
WITH CHECK (id = (SELECT auth.uid()) AND role = 'customer');

CREATE POLICY users_self_read
ON public.users
FOR SELECT
TO authenticated
USING (id = (SELECT auth.uid()));

REVOKE ALL ON public.users FROM anon, authenticated;
GRANT SELECT, INSERT ON public.users TO authenticated;
GRANT UPDATE (name, email) ON public.users TO authenticated;

DROP POLICY IF EXISTS "Users manage own wishlists" ON public.wishlists;
DROP POLICY IF EXISTS "Wishlists deletable by owner" ON public.wishlists;
DROP POLICY IF EXISTS "Wishlists insertable by owner" ON public.wishlists;
DROP POLICY IF EXISTS "Wishlists viewable by owner" ON public.wishlists;
DROP POLICY IF EXISTS wishlists_owner_read ON public.wishlists;
DROP POLICY IF EXISTS wishlists_owner_insert ON public.wishlists;
DROP POLICY IF EXISTS wishlists_owner_delete ON public.wishlists;

CREATE POLICY wishlists_owner_read
ON public.wishlists
FOR SELECT
TO authenticated
USING (user_id = (SELECT auth.uid()));

CREATE POLICY wishlists_owner_insert
ON public.wishlists
FOR INSERT
TO authenticated
WITH CHECK (user_id = (SELECT auth.uid()));

CREATE POLICY wishlists_owner_delete
ON public.wishlists
FOR DELETE
TO authenticated
USING (user_id = (SELECT auth.uid()));

REVOKE ALL ON public.wishlists FROM anon, authenticated;
GRANT SELECT, INSERT, DELETE ON public.wishlists TO authenticated;

DROP POLICY IF EXISTS "Reviews deletable by owner" ON public.reviews;
DROP POLICY IF EXISTS "Reviews insertable by owner" ON public.reviews;
DROP POLICY IF EXISTS "Reviews viewable by public" ON public.reviews;
DROP POLICY IF EXISTS "Users can write reviews" ON public.reviews;
DROP POLICY IF EXISTS reviews_public_read ON public.reviews;
DROP POLICY IF EXISTS reviews_owner_insert ON public.reviews;
DROP POLICY IF EXISTS reviews_owner_update ON public.reviews;
DROP POLICY IF EXISTS reviews_owner_delete ON public.reviews;

CREATE POLICY reviews_public_read
ON public.reviews
FOR SELECT
TO anon, authenticated
USING (true);

CREATE POLICY reviews_owner_insert
ON public.reviews
FOR INSERT
TO authenticated
WITH CHECK (user_id = (SELECT auth.uid()));

CREATE POLICY reviews_owner_update
ON public.reviews
FOR UPDATE
TO authenticated
USING (user_id = (SELECT auth.uid()))
WITH CHECK (user_id = (SELECT auth.uid()));

CREATE POLICY reviews_owner_delete
ON public.reviews
FOR DELETE
TO authenticated
USING (user_id = (SELECT auth.uid()));

REVOKE ALL ON public.reviews FROM anon, authenticated;
GRANT SELECT ON public.reviews TO anon, authenticated;
GRANT INSERT, DELETE ON public.reviews TO authenticated;
GRANT UPDATE (rating, comment) ON public.reviews TO authenticated;

DROP POLICY IF EXISTS orders_admin_delete ON public.orders;
REVOKE INSERT, UPDATE, DELETE ON public.orders FROM anon, authenticated;
GRANT SELECT ON public.orders TO authenticated;

REVOKE ALL ON public.incomplete_orders FROM anon, authenticated;
GRANT SELECT, UPDATE ON public.incomplete_orders TO authenticated;

REVOKE ALL ON public.store_settings FROM anon, authenticated;
