CREATE OR REPLACE FUNCTION public.restaurant_month_summaries()
RETURNS TABLE (restaurant_id uuid, gross_sales numeric, platform_fee_due numeric, delivered_orders bigint)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public AS $$
  SELECT r.id,
         coalesce(sum(o.subtotal), 0),
         coalesce(sum(o.restaurant_commission), 0),
         count(o.id)
  FROM public.restaurants r
  LEFT JOIN public.orders o
    ON o.restaurant_id = r.id
    AND o.status = 'delivered'
    AND o.delivered_at >= timezone('Asia/Dhaka', date_trunc('month', timezone('Asia/Dhaka', now())))
    AND o.delivered_at < timezone('Asia/Dhaka', date_trunc('month', timezone('Asia/Dhaka', now())) + interval '1 month')
  WHERE r.owner_id = (select auth.uid())
  GROUP BY r.id
$$;
REVOKE EXECUTE ON FUNCTION public.restaurant_month_summaries() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.restaurant_month_summaries() TO authenticated, service_role;