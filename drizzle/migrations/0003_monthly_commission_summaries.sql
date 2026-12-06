CREATE INDEX orders_restaurant_delivery_month_idx ON public.orders(restaurant_id, status, delivered_at);
CREATE INDEX orders_rider_delivery_month_idx ON public.orders(rider_id, status, delivered_at);

CREATE OR REPLACE FUNCTION public.restaurant_month_summary(_restaurant_id uuid)
RETURNS TABLE (gross_sales numeric, platform_fee_due numeric, delivered_orders bigint)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public AS $$
  SELECT coalesce(sum(o.subtotal), 0), coalesce(sum(o.restaurant_commission), 0), count(*)
  FROM public.orders o
  WHERE o.restaurant_id = _restaurant_id
    AND o.status = 'delivered'
    AND o.delivered_at >= timezone('Asia/Dhaka', date_trunc('month', timezone('Asia/Dhaka', now())))
    AND o.delivered_at < timezone('Asia/Dhaka', date_trunc('month', timezone('Asia/Dhaka', now())) + interval '1 month')
    AND EXISTS (SELECT 1 FROM public.restaurants r WHERE r.id = _restaurant_id AND r.owner_id = (select auth.uid()))
$$;
REVOKE EXECUTE ON FUNCTION public.restaurant_month_summary(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.restaurant_month_summary(uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.delivery_month_summary()
RETURNS TABLE (gross_delivery_fees numeric, platform_deduction numeric, net_earnings numeric, delivered_orders bigint)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public AS $$
  SELECT coalesce(sum(o.delivery_fee), 0), coalesce(sum(o.rider_commission), 0),
         coalesce(sum(o.delivery_fee - o.rider_commission), 0), count(*)
  FROM public.orders o
  WHERE o.rider_id = (select auth.uid())
    AND o.status = 'delivered'
    AND o.delivered_at >= timezone('Asia/Dhaka', date_trunc('month', timezone('Asia/Dhaka', now())))
    AND o.delivered_at < timezone('Asia/Dhaka', date_trunc('month', timezone('Asia/Dhaka', now())) + interval '1 month')
$$;
REVOKE EXECUTE ON FUNCTION public.delivery_month_summary() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.delivery_month_summary() TO authenticated, service_role;