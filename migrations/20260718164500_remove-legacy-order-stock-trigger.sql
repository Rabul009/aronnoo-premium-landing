-- Inventory is decremented inside the locked checkout transaction in order.server.ts.
-- Keeping the legacy AFTER INSERT trigger would decrement every order twice and its
-- GREATEST(0, ...) behavior could hide overselling instead of rejecting the order.
DROP TRIGGER IF EXISTS on_order_insert ON public.orders;
DROP FUNCTION IF EXISTS public.decrement_stock_on_order();
