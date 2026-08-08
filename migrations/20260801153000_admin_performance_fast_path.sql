-- Additive admin performance reconciliation. Apply to the audit backend before
-- deploying code that depends on this migration.

CREATE OR REPLACE FUNCTION public.authorize_admin_request(
  p_user_id uuid,
  p_key_hash text,
  p_limit integer,
  p_window_seconds integer
)
RETURNS TABLE (is_admin boolean, allowed boolean)
LANGUAGE sql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
  SELECT
    membership.is_admin,
    CASE
      WHEN membership.is_admin THEN public.consume_api_rate_limit(
        p_key_hash,
        p_limit,
        p_window_seconds
      )
      ELSE false
    END AS allowed
  FROM (
    SELECT EXISTS (
      SELECT 1 FROM public.admins WHERE user_id = p_user_id
    ) AS is_admin
  ) AS membership;
$$;

REVOKE ALL ON FUNCTION public.authorize_admin_request(uuid, text, integer, integer)
  FROM PUBLIC, anon, authenticated;

CREATE INDEX IF NOT EXISTS idx_admins_user_id
  ON public.admins (user_id);

CREATE INDEX IF NOT EXISTS idx_products_admin_name_trgm
  ON public.products USING gin (name gin_trgm_ops);

CREATE INDEX IF NOT EXISTS idx_products_admin_category_trgm
  ON public.products USING gin (category gin_trgm_ops);

CREATE INDEX IF NOT EXISTS idx_categories_admin_name_trgm
  ON public.categories USING gin (name gin_trgm_ops);

CREATE INDEX IF NOT EXISTS idx_categories_admin_slug_trgm
  ON public.categories USING gin (slug gin_trgm_ops);

CREATE INDEX IF NOT EXISTS idx_coupons_admin_code_trgm
  ON public.coupons USING gin (code gin_trgm_ops);

CREATE INDEX IF NOT EXISTS idx_delivery_zones_admin_name_trgm
  ON public.delivery_zones USING gin (zone_name gin_trgm_ops);

CREATE INDEX IF NOT EXISTS idx_orders_admin_shipping_search_trgm
  ON public.orders USING gin ((COALESCE(shipping_address, '')) gin_trgm_ops)
  WHERE trashed_at IS NULL;
