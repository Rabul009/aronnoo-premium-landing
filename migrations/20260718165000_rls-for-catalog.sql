-- Enforce RLS and Admin checks on catalog and settings mutations
ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.products FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS products_read ON public.products;
DROP POLICY IF EXISTS products_admin_all ON public.products;
CREATE POLICY products_read ON public.products FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY products_admin_all ON public.products FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());

ALTER TABLE public.categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.categories FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS categories_read ON public.categories;
DROP POLICY IF EXISTS categories_admin_all ON public.categories;
CREATE POLICY categories_read ON public.categories FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY categories_admin_all ON public.categories FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());

ALTER TABLE public.coupons ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.coupons FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS coupons_read ON public.coupons;
DROP POLICY IF EXISTS coupons_admin_all ON public.coupons;
CREATE POLICY coupons_read ON public.coupons FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY coupons_admin_all ON public.coupons FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());

ALTER TABLE public.delivery_zones ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.delivery_zones FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS delivery_zones_read ON public.delivery_zones;
DROP POLICY IF EXISTS delivery_zones_admin_all ON public.delivery_zones;
CREATE POLICY delivery_zones_read ON public.delivery_zones FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY delivery_zones_admin_all ON public.delivery_zones FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());
