CREATE TYPE public.app_role AS ENUM ('customer','restaurant','deliveryman','admin');
CREATE TYPE public.order_status AS ENUM ('placed','accepted','preparing','ready','picked_up','delivered','cancelled');

CREATE TABLE public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name text, phone text, avatar_url text, address text, area_id int,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE ON public.profiles TO authenticated;
GRANT ALL ON public.profiles TO service_role;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
CREATE POLICY "own profile read" ON public.profiles FOR SELECT TO authenticated USING ((select auth.uid()) = id);
CREATE POLICY "own profile insert" ON public.profiles FOR INSERT TO authenticated WITH CHECK ((select auth.uid()) = id);
CREATE POLICY "own profile update" ON public.profiles FOR UPDATE TO authenticated USING ((select auth.uid()) = id) WITH CHECK ((select auth.uid()) = id);

CREATE TABLE public.user_roles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role public.app_role NOT NULL,
  UNIQUE (user_id, role)
);
GRANT SELECT ON public.user_roles TO authenticated;
GRANT ALL ON public.user_roles TO service_role;
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;
CREATE POLICY "own roles read" ON public.user_roles FOR SELECT TO authenticated USING ((select auth.uid()) = user_id);

CREATE OR REPLACE FUNCTION public.has_role(_user_id uuid, _role public.app_role)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user_id AND role = _role)
$$;
REVOKE EXECUTE ON FUNCTION public.has_role(uuid, public.app_role) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.has_role(uuid, public.app_role) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.set_my_role(_role public.app_role)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Sign in first'; END IF;
  IF _role = 'admin' THEN RAISE EXCEPTION 'Not allowed'; END IF;
  IF EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = auth.uid()) THEN RAISE EXCEPTION 'Account type already chosen'; END IF;
  INSERT INTO public.user_roles(user_id, role) VALUES (auth.uid(), _role);
END $$;
REVOKE EXECUTE ON FUNCTION public.set_my_role(public.app_role) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.set_my_role(public.app_role) TO authenticated;

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO public.profiles(id, phone) VALUES (NEW.id, NEW.phone) ON CONFLICT DO NOTHING;
  RETURN NEW;
END $$;
CREATE TRIGGER on_auth_user_created AFTER INSERT ON auth.users FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

CREATE TABLE public.dhaka_areas (
  id serial PRIMARY KEY, name text NOT NULL UNIQUE, delivery_fee numeric(10,2) NOT NULL DEFAULT 60
);
GRANT SELECT ON public.dhaka_areas TO anon, authenticated;
GRANT ALL ON public.dhaka_areas TO service_role;
ALTER TABLE public.dhaka_areas ENABLE ROW LEVEL SECURITY;
CREATE POLICY "areas public" ON public.dhaka_areas FOR SELECT TO anon, authenticated USING (true);
INSERT INTO public.dhaka_areas(name, delivery_fee) VALUES
('Gulshan',70),('Banani',70),('Dhanmondi',60),('Mohammadpur',60),('Mirpur',60),('Uttara',80),('Bashundhara',80),('Baridhara',70),('Badda',60),('Rampura',60),('Motijheel',60),('Old Dhaka',70),('Farmgate',50),('Tejgaon',50),('Khilgaon',60),('Lalmatia',60),('Shyamoli',60),('Malibagh',60),('Mohakhali',60),('Jatrabari',70);

CREATE TABLE public.restaurants (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL,
  name text NOT NULL, description text, cuisine text NOT NULL DEFAULT 'Bangladeshi',
  area_id int NOT NULL REFERENCES public.dhaka_areas(id),
  address text NOT NULL, phone text, image_url text,
  is_open boolean NOT NULL DEFAULT true, min_order numeric(10,2) NOT NULL DEFAULT 0,
  prep_minutes int NOT NULL DEFAULT 25,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON public.restaurants(owner_id);
CREATE INDEX ON public.restaurants(area_id);
GRANT SELECT ON public.restaurants TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON public.restaurants TO authenticated;
GRANT ALL ON public.restaurants TO service_role;
ALTER TABLE public.restaurants ENABLE ROW LEVEL SECURITY;
CREATE POLICY "restaurants public" ON public.restaurants FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "owner insert" ON public.restaurants FOR INSERT TO authenticated WITH CHECK ((select auth.uid()) = owner_id AND (select public.has_role((select auth.uid()),'restaurant')));
CREATE POLICY "owner update" ON public.restaurants FOR UPDATE TO authenticated USING ((select auth.uid()) = owner_id) WITH CHECK ((select auth.uid()) = owner_id);
CREATE POLICY "owner delete" ON public.restaurants FOR DELETE TO authenticated USING ((select auth.uid()) = owner_id);

CREATE OR REPLACE FUNCTION public.enforce_restaurant_cap()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM pg_advisory_xact_lock(424242);
  IF (SELECT count(*) FROM public.restaurants) >= 50 THEN RAISE EXCEPTION 'The app is full: 50 restaurants maximum'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER restaurant_cap BEFORE INSERT ON public.restaurants FOR EACH ROW EXECUTE FUNCTION public.enforce_restaurant_cap();

CREATE TABLE public.menu_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id uuid NOT NULL REFERENCES public.restaurants(id) ON DELETE CASCADE,
  name text NOT NULL, description text, category text NOT NULL DEFAULT 'Mains',
  price numeric(10,2) NOT NULL CHECK (price > 0), image_url text,
  is_available boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON public.menu_items(restaurant_id);
GRANT SELECT ON public.menu_items TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON public.menu_items TO authenticated;
GRANT ALL ON public.menu_items TO service_role;
ALTER TABLE public.menu_items ENABLE ROW LEVEL SECURITY;
CREATE POLICY "menu public" ON public.menu_items FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "menu owner insert" ON public.menu_items FOR INSERT TO authenticated WITH CHECK (restaurant_id IN (SELECT id FROM public.restaurants WHERE owner_id = (select auth.uid())));
CREATE POLICY "menu owner update" ON public.menu_items FOR UPDATE TO authenticated USING (restaurant_id IN (SELECT id FROM public.restaurants WHERE owner_id = (select auth.uid()))) WITH CHECK (restaurant_id IN (SELECT id FROM public.restaurants WHERE owner_id = (select auth.uid())));
CREATE POLICY "menu owner delete" ON public.menu_items FOR DELETE TO authenticated USING (restaurant_id IN (SELECT id FROM public.restaurants WHERE owner_id = (select auth.uid())));

CREATE TABLE public.rider_areas (
  rider_id uuid NOT NULL, area_id int NOT NULL REFERENCES public.dhaka_areas(id),
  PRIMARY KEY (rider_id, area_id)
);
CREATE INDEX ON public.rider_areas(area_id);
GRANT SELECT, INSERT, DELETE ON public.rider_areas TO authenticated;
GRANT ALL ON public.rider_areas TO service_role;
ALTER TABLE public.rider_areas ENABLE ROW LEVEL SECURITY;
CREATE POLICY "rider areas read" ON public.rider_areas FOR SELECT TO authenticated USING ((select auth.uid()) = rider_id);
CREATE POLICY "rider areas insert" ON public.rider_areas FOR INSERT TO authenticated WITH CHECK ((select auth.uid()) = rider_id AND (select public.has_role((select auth.uid()),'deliveryman')));
CREATE POLICY "rider areas delete" ON public.rider_areas FOR DELETE TO authenticated USING ((select auth.uid()) = rider_id);

CREATE OR REPLACE FUNCTION public.enforce_rider_area_cap()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF (SELECT count(*) FROM public.rider_areas WHERE rider_id = NEW.rider_id) >= 10 THEN RAISE EXCEPTION 'You can choose up to 10 delivery areas'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER rider_area_cap BEFORE INSERT ON public.rider_areas FOR EACH ROW EXECUTE FUNCTION public.enforce_rider_area_cap();

CREATE TABLE public.orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id uuid NOT NULL,
  restaurant_id uuid NOT NULL REFERENCES public.restaurants(id),
  rider_id uuid,
  area_id int NOT NULL REFERENCES public.dhaka_areas(id),
  customer_name text NOT NULL, customer_phone text NOT NULL, address text NOT NULL, note text,
  status public.order_status NOT NULL DEFAULT 'placed',
  payment_method text NOT NULL DEFAULT 'cash_on_delivery' CHECK (payment_method = 'cash_on_delivery'),
  subtotal numeric(10,2) NOT NULL, delivery_fee numeric(10,2) NOT NULL,
  rider_commission numeric(10,2) GENERATED ALWAYS AS (round(delivery_fee * 0.05, 2)) STORED,
  restaurant_commission numeric(10,2) GENERATED ALWAYS AS (round(subtotal * 0.03, 2)) STORED,
  total numeric(10,2) GENERATED ALWAYS AS (subtotal + delivery_fee) STORED,
  created_at timestamptz NOT NULL DEFAULT now(),
  delivered_at timestamptz
);
CREATE INDEX ON public.orders(customer_id, created_at DESC);
CREATE INDEX ON public.orders(restaurant_id, created_at DESC);
CREATE INDEX ON public.orders(rider_id, created_at DESC);
CREATE INDEX ON public.orders(area_id, status);
GRANT SELECT ON public.orders TO authenticated;
GRANT ALL ON public.orders TO service_role;
ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;
CREATE POLICY "order visibility" ON public.orders FOR SELECT TO authenticated USING (
  customer_id = (select auth.uid())
  OR rider_id = (select auth.uid())
  OR restaurant_id IN (SELECT id FROM public.restaurants WHERE owner_id = (select auth.uid()))
  OR (rider_id IS NULL AND status IN ('accepted','preparing','ready') AND area_id IN (SELECT area_id FROM public.rider_areas WHERE rider_id = (select auth.uid())))
);

CREATE TABLE public.order_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  menu_item_id uuid REFERENCES public.menu_items(id) ON DELETE SET NULL,
  name text NOT NULL, price numeric(10,2) NOT NULL, quantity int NOT NULL CHECK (quantity > 0)
);
CREATE INDEX ON public.order_items(order_id);
CREATE INDEX ON public.order_items(menu_item_id);
GRANT SELECT ON public.order_items TO authenticated;
GRANT ALL ON public.order_items TO service_role;
ALTER TABLE public.order_items ENABLE ROW LEVEL SECURITY;
CREATE POLICY "order items visibility" ON public.order_items FOR SELECT TO authenticated USING (order_id IN (SELECT id FROM public.orders));

CREATE OR REPLACE FUNCTION public.place_order(_restaurant_id uuid, _area_id int, _name text, _phone text, _address text, _note text, _items jsonb)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _order uuid; _sub numeric := 0; _fee numeric; _it jsonb; _mi record; _count int := 0;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Sign in first'; END IF;
  IF NOT public.has_role(auth.uid(), 'customer') THEN RAISE EXCEPTION 'Only customers can order'; END IF;
  IF _phone !~ '^\+8801[3-9][0-9]{8}$' THEN RAISE EXCEPTION 'Enter a Bangladeshi mobile number'; END IF;
  SELECT delivery_fee INTO _fee FROM public.dhaka_areas WHERE id = _area_id;
  IF _fee IS NULL THEN RAISE EXCEPTION 'We only deliver inside Dhaka'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.restaurants WHERE id = _restaurant_id AND is_open) THEN RAISE EXCEPTION 'Restaurant is closed'; END IF;
  INSERT INTO public.orders(customer_id, restaurant_id, area_id, customer_name, customer_phone, address, note, subtotal, delivery_fee)
  VALUES (auth.uid(), _restaurant_id, _area_id, _name, _phone, _address, _note, 0, _fee) RETURNING id INTO _order;
  FOR _it IN SELECT * FROM jsonb_array_elements(_items) LOOP
    SELECT * INTO _mi FROM public.menu_items WHERE id = (_it->>'id')::uuid;
    IF _mi IS NULL OR _mi.restaurant_id <> _restaurant_id THEN RAISE EXCEPTION 'All items must come from one restaurant'; END IF;
    IF NOT _mi.is_available THEN RAISE EXCEPTION '% is unavailable', _mi.name; END IF;
    IF (_it->>'quantity')::int < 1 THEN RAISE EXCEPTION 'Invalid quantity'; END IF;
    INSERT INTO public.order_items(order_id, menu_item_id, name, price, quantity) VALUES (_order, _mi.id, _mi.name, _mi.price, (_it->>'quantity')::int);
    _sub := _sub + _mi.price * (_it->>'quantity')::int; _count := _count + 1;
  END LOOP;
  IF _count = 0 THEN RAISE EXCEPTION 'Cart is empty'; END IF;
  IF _sub < (SELECT min_order FROM public.restaurants WHERE id = _restaurant_id) THEN RAISE EXCEPTION 'Below the minimum order'; END IF;
  UPDATE public.orders SET subtotal = _sub WHERE id = _order;
  RETURN _order;
END $$;
REVOKE EXECUTE ON FUNCTION public.place_order(uuid,int,text,text,text,text,jsonb) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.place_order(uuid,int,text,text,text,text,jsonb) TO authenticated;

CREATE OR REPLACE FUNCTION public.update_order_status(_order_id uuid, _status public.order_status)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE o record; is_owner boolean;
BEGIN
  SELECT * INTO o FROM public.orders WHERE id = _order_id FOR UPDATE;
  IF o IS NULL THEN RAISE EXCEPTION 'Order not found'; END IF;
  is_owner := EXISTS (SELECT 1 FROM public.restaurants WHERE id = o.restaurant_id AND owner_id = auth.uid());
  IF is_owner AND (
     (o.status = 'placed' AND _status IN ('accepted','cancelled')) OR
     (o.status = 'accepted' AND _status IN ('preparing','cancelled')) OR
     (o.status = 'preparing' AND _status = 'ready')) THEN
    UPDATE public.orders SET status = _status WHERE id = _order_id;
  ELSIF o.customer_id = auth.uid() AND o.status = 'placed' AND _status = 'cancelled' THEN
    UPDATE public.orders SET status = 'cancelled' WHERE id = _order_id;
  ELSIF _status = 'picked_up' AND o.status = 'ready' AND (o.rider_id = auth.uid() OR o.rider_id IS NULL)
        AND public.has_role(auth.uid(),'deliveryman')
        AND EXISTS (SELECT 1 FROM public.rider_areas WHERE rider_id = auth.uid() AND area_id = o.area_id) THEN
    UPDATE public.orders SET status = 'picked_up', rider_id = auth.uid() WHERE id = _order_id;
  ELSIF _status = 'delivered' AND o.status = 'picked_up' AND o.rider_id = auth.uid() THEN
    UPDATE public.orders SET status = 'delivered', delivered_at = now() WHERE id = _order_id;
  ELSE
    RAISE EXCEPTION 'This status change is not allowed';
  END IF;
END $$;
REVOKE EXECUTE ON FUNCTION public.update_order_status(uuid, public.order_status) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.update_order_status(uuid, public.order_status) TO authenticated;

CREATE OR REPLACE FUNCTION public.claim_order(_order_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.has_role(auth.uid(),'deliveryman') THEN RAISE EXCEPTION 'Only deliverymen can claim'; END IF;
  UPDATE public.orders SET rider_id = auth.uid()
  WHERE id = _order_id AND rider_id IS NULL AND status IN ('accepted','preparing','ready')
    AND area_id IN (SELECT area_id FROM public.rider_areas WHERE rider_id = auth.uid());
  IF NOT FOUND THEN RAISE EXCEPTION 'Order already taken or outside your areas'; END IF;
END $$;
REVOKE EXECUTE ON FUNCTION public.claim_order(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.claim_order(uuid) TO authenticated;

ALTER PUBLICATION supabase_realtime ADD TABLE public.orders;