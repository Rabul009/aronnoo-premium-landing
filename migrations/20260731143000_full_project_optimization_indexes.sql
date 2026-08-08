-- Query indexes for bounded storefront/admin pagination.
-- This migration is intentionally additive and may be applied after every prior
-- reconciliation migration without rewriting migration history.

CREATE INDEX IF NOT EXISTS idx_products_admin_created
  ON public.products (created_at DESC, id DESC);

CREATE INDEX IF NOT EXISTS idx_products_admin_category_created
  ON public.products (category, created_at DESC, id DESC);

CREATE INDEX IF NOT EXISTS idx_categories_admin_created
  ON public.categories (created_at DESC, id DESC);

CREATE INDEX IF NOT EXISTS idx_coupons_admin_created
  ON public.coupons (created_at DESC, id DESC);

CREATE INDEX IF NOT EXISTS idx_delivery_zones_admin_created
  ON public.delivery_zones (created_at DESC, id DESC);

CREATE INDEX IF NOT EXISTS idx_orders_active_created
  ON public.orders (created_at DESC, id DESC)
  WHERE trashed_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_orders_active_status_created
  ON public.orders (status, created_at DESC, id DESC)
  WHERE trashed_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_orders_customer_rollup
  ON public.orders (user_id, created_at DESC)
  INCLUDE (total_amount)
  WHERE trashed_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_incomplete_orders_created
  ON public.incomplete_orders (created_at DESC, id DESC);

CREATE INDEX IF NOT EXISTS idx_incomplete_orders_search_trgm
  ON public.incomplete_orders
  USING gin (
    (
      COALESCE(customer_name, '') || ' ' ||
      COALESCE(customer_email, '') || ' ' ||
      COALESCE(customer_phone, '')
    ) gin_trgm_ops
  );
