ALTER TABLE public.profiles
  ADD COLUMN latitude double precision,
  ADD COLUMN longitude double precision,
  ADD CONSTRAINT profiles_coordinates_pair CHECK ((latitude IS NULL) = (longitude IS NULL)),
  ADD CONSTRAINT profiles_latitude_range CHECK (latitude IS NULL OR latitude BETWEEN -90 AND 90),
  ADD CONSTRAINT profiles_longitude_range CHECK (longitude IS NULL OR longitude BETWEEN -180 AND 180);
ALTER TABLE public.restaurants
  ADD COLUMN latitude double precision,
  ADD COLUMN longitude double precision,
  ADD CONSTRAINT restaurants_coordinates_pair CHECK ((latitude IS NULL) = (longitude IS NULL)),
  ADD CONSTRAINT restaurants_latitude_range CHECK (latitude IS NULL OR latitude BETWEEN -90 AND 90),
  ADD CONSTRAINT restaurants_longitude_range CHECK (longitude IS NULL OR longitude BETWEEN -180 AND 180);
ALTER TABLE public.orders
  ADD COLUMN delivery_distance_meters integer,
  ADD CONSTRAINT orders_delivery_distance_nonnegative CHECK (delivery_distance_meters IS NULL OR delivery_distance_meters >= 0);
COMMENT ON COLUMN public.dhaka_areas.delivery_fee IS 'DEPRECATED: delivery charges are calculated from the driving-route distance.';

CREATE OR REPLACE FUNCTION public.calculate_delivery_fee(_distance_meters integer)
RETURNS numeric LANGUAGE sql IMMUTABLE STRICT SET search_path = public AS $$
  SELECT 30::numeric + floor(_distance_meters::numeric / 200)
$$;

COMMENT ON FUNCTION public.place_order(uuid, integer, text, text, text, text, jsonb) IS 'DEPRECATED: use place_order_by_road through the authenticated app flow.';
REVOKE EXECUTE ON FUNCTION public.place_order(uuid, integer, text, text, text, text, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.place_order(uuid, integer, text, text, text, text, jsonb) TO service_role;

CREATE OR REPLACE FUNCTION public.place_order_by_road(
  _customer_id uuid, _restaurant_id uuid, _area_id integer, _name text,
  _phone text, _address text, _note text, _distance_meters integer, _items jsonb
)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  _order uuid; _subtotal numeric := 0; _fee numeric; _item jsonb; _menu record; _count integer := 0;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _customer_id AND role = 'customer') THEN
    RAISE EXCEPTION 'Only customers can order';
  END IF;
  IF _distance_meters IS NULL OR _distance_meters < 0 THEN RAISE EXCEPTION 'Delivery distance is unavailable'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.dhaka_areas WHERE id = _area_id) THEN RAISE EXCEPTION 'We only deliver inside Dhaka'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.restaurants WHERE id = _restaurant_id AND is_open AND latitude IS NOT NULL AND longitude IS NOT NULL) THEN
    RAISE EXCEPTION 'Restaurant is closed or its location is missing';
  END IF;
  IF coalesce(_name, '') = '' OR coalesce(_address, '') = '' THEN RAISE EXCEPTION 'Add your name and delivery address'; END IF;
  IF _phone !~ '^\+8801[3-9][0-9]{8}$' THEN RAISE EXCEPTION 'Enter a Bangladeshi mobile number'; END IF;
  IF jsonb_typeof(_items) IS DISTINCT FROM 'array' THEN RAISE EXCEPTION 'Cart is empty'; END IF;
  _fee := public.calculate_delivery_fee(_distance_meters);
  INSERT INTO public.orders(customer_id, restaurant_id, area_id, customer_name, customer_phone, address, note, subtotal, delivery_fee, delivery_distance_meters)
  VALUES (_customer_id, _restaurant_id, _area_id, _name, _phone, _address, _note, 0, _fee, _distance_meters) RETURNING id INTO _order;
  FOR _item IN SELECT * FROM jsonb_array_elements(_items) LOOP
    SELECT * INTO _menu FROM public.menu_items WHERE id = (_item->>'id')::uuid;
    IF _menu IS NULL OR _menu.restaurant_id <> _restaurant_id THEN RAISE EXCEPTION 'All items must come from one restaurant'; END IF;
    IF NOT _menu.is_available THEN RAISE EXCEPTION '% is unavailable', _menu.name; END IF;
    IF (_item->>'quantity')::integer < 1 THEN RAISE EXCEPTION 'Invalid quantity'; END IF;
    INSERT INTO public.order_items(order_id, menu_item_id, name, price, quantity)
    VALUES (_order, _menu.id, _menu.name, _menu.price, (_item->>'quantity')::integer);
    _subtotal := _subtotal + _menu.price * (_item->>'quantity')::integer;
    _count := _count + 1;
  END LOOP;
  IF _count = 0 THEN RAISE EXCEPTION 'Cart is empty'; END IF;
  IF _subtotal < (SELECT min_order FROM public.restaurants WHERE id = _restaurant_id) THEN RAISE EXCEPTION 'Below the minimum order'; END IF;
  UPDATE public.orders SET subtotal = _subtotal WHERE id = _order;
  RETURN _order;
END $$;
REVOKE EXECUTE ON FUNCTION public.place_order_by_road(uuid, uuid, integer, text, text, text, text, integer, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.place_order_by_road(uuid, uuid, integer, text, text, text, text, integer, jsonb) TO service_role;

REVOKE INSERT, DELETE ON public.rider_areas FROM authenticated;
GRANT SELECT ON public.rider_areas TO authenticated;
CREATE OR REPLACE FUNCTION public.save_rider_areas(_area_ids integer[])
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _area_count integer; _distinct_count integer;
BEGIN
  IF auth.uid() IS NULL OR NOT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = auth.uid() AND role = 'deliveryman') THEN
    RAISE EXCEPTION 'Only deliverymen can update service areas';
  END IF;
  _area_count := coalesce(cardinality(_area_ids), 0);
  IF _area_count NOT IN (5, 10) THEN RAISE EXCEPTION 'Choose exactly 5 or 10 delivery areas'; END IF;
  SELECT count(DISTINCT area_value) INTO _distinct_count FROM unnest(_area_ids) AS selected(area_value);
  IF _distinct_count <> _area_count THEN RAISE EXCEPTION 'Choose each delivery area once'; END IF;
  IF EXISTS (SELECT 1 FROM unnest(_area_ids) AS selected(area_value) WHERE NOT EXISTS (SELECT 1 FROM public.dhaka_areas WHERE id = area_value)) THEN
    RAISE EXCEPTION 'Choose Dhaka delivery areas only';
  END IF;
  DELETE FROM public.rider_areas WHERE rider_id = auth.uid();
  INSERT INTO public.rider_areas(rider_id, area_id)
  SELECT auth.uid(), area_value FROM unnest(_area_ids) AS selected(area_value);
END $$;
REVOKE EXECUTE ON FUNCTION public.save_rider_areas(integer[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_rider_areas(integer[]) TO authenticated, service_role;