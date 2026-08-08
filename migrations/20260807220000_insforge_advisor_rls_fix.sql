-- Migration: 20260807220000_insforge_advisor_rls_fix.sql
-- Description: Remediation for InsForge Backend Advisor database security & RLS issues

-- 1. Enable RLS and Force RLS on public.api_rate_limits
ALTER TABLE public.api_rate_limits ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.api_rate_limits FORCE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.api_rate_limits FROM PUBLIC, anon, authenticated;

-- 2. Optimize admins_self_read policy on public.admins by wrapping auth.uid() in subquery ((SELECT auth.uid()) = user_id)
ALTER TABLE public.admins ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admins FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS admins_self_read ON public.admins;
DROP POLICY IF EXISTS admins_self_or_admin_read ON public.admins;

CREATE POLICY admins_self_read
ON public.admins
FOR SELECT
TO authenticated
USING (((SELECT auth.uid()) = user_id) OR public.is_admin());

-- 3. Optimize orders_owner_read policy on public.orders by wrapping auth.uid() in subquery ((SELECT auth.uid()) = user_id)
ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.orders FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS orders_owner_read ON public.orders;

CREATE POLICY orders_owner_read
ON public.orders
FOR SELECT
TO authenticated
USING ((SELECT auth.uid()) = user_id);

-- 4. Ensure administrative bypass mechanisms and missing SQL function dependencies are cleanly handled

-- 4a. SECURITY DEFINER function to check admin status by user_id (required by server pool connections subject to FORCE RLS)
CREATE OR REPLACE FUNCTION public.check_is_admin_by_id(p_user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.admins
    WHERE user_id = p_user_id
  );
$$;

REVOKE ALL ON FUNCTION public.check_is_admin_by_id(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.check_is_admin_by_id(uuid) TO anon, authenticated;

-- 4b. Ensure public.is_admin() uses subquery-wrapped (SELECT auth.uid())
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

-- 4c. SECURITY DEFINER function for consume_api_rate_limit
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

-- 4d. authorize_admin_request and check_admin_and_rate_limit functions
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

CREATE OR REPLACE FUNCTION public.check_admin_and_rate_limit(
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
  SELECT * FROM public.authorize_admin_request(p_user_id, p_key_hash, p_limit, p_window_seconds);
$$;

REVOKE ALL ON FUNCTION public.check_admin_and_rate_limit(uuid, text, integer, integer)
  FROM PUBLIC, anon, authenticated;
