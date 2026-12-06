import { createClient } from "@supabase/supabase-js";
import { createServerFn } from "@tanstack/react-start";
import { queryOptions } from "@tanstack/react-query";

import type { Database } from "@/integrations/supabase/types";

export type CatalogArea = Pick<Database["public"]["Tables"]["dhaka_areas"]["Row"], "id" | "name">;
export type PublicMenuItem = Pick<
  Database["public"]["Tables"]["menu_items"]["Row"],
  "id" | "restaurant_id" | "name" | "description" | "category" | "price" | "image_url" | "is_available" | "created_at"
>;
export type PublicRestaurant = Pick<
  Database["public"]["Tables"]["restaurants"]["Row"],
  "id" | "name" | "description" | "cuisine" | "area_id" | "address" | "image_url" | "is_open" | "min_order" | "prep_minutes" | "created_at"
> & { menu_items: PublicMenuItem[] };
export type MarketplaceCatalog = {
  areas: CatalogArea[];
  restaurants: PublicRestaurant[];
  restaurantCount: number;
};

function createPublicClient() {
  const url = process.env["SUPABASE_URL"];
  const key = process.env["SUPABASE_PUBLISHABLE_KEY"];
  if (!url || !key) throw new Error("Marketplace data is unavailable right now.");

  const fetchWithKey: typeof fetch = (input, init) => {
    const headers = new Headers(init?.headers);
    if (key.startsWith("sb_") && headers.get("Authorization") === `Bearer ${key}`) {
      headers.delete("Authorization");
    }
    headers.set("apikey", key);
    return fetch(input, { ...init, headers });
  };

  return createClient<Database>(url, key, {
    auth: { storage: undefined, persistSession: false, autoRefreshToken: false },
    global: { fetch: fetchWithKey },
  });
}

export const getMarketplaceCatalog = createServerFn({ method: "GET" }).handler(async (): Promise<MarketplaceCatalog> => {
  const client = createPublicClient();
  const [areaResult, restaurantResult, countResult] = await Promise.all([
    client.from("dhaka_areas").select("id,name").order("name").limit(50),
    client
      .from("restaurants")
      .select("id,name,description,cuisine,area_id,address,image_url,is_open,min_order,prep_minutes,created_at")
      .order("created_at", { ascending: false })
      .limit(50),
    client.from("restaurants").select("id", { count: "exact", head: true }),
  ]);

  if (areaResult.error) throw new Error("Dhaka areas could not be loaded.");
  if (restaurantResult.error) throw new Error("Restaurants could not be loaded.");
  if (countResult.error) throw new Error("Restaurant availability could not be loaded.");

  const restaurants = restaurantResult.data ?? [];
  const restaurantIds = restaurants.map((restaurant) => restaurant.id);
  const menuResult = restaurantIds.length
    ? await client
        .from("menu_items")
        .select("id,restaurant_id,name,description,category,price,image_url,is_available,created_at")
        .in("restaurant_id", restaurantIds)
        .order("name")
        .limit(250)
    : { data: [], error: null };

  if (menuResult.error) throw new Error("Menus could not be loaded.");

  return {
    areas: areaResult.data ?? [],
    restaurants: restaurants.map((restaurant) => ({
      ...restaurant,
      menu_items: (menuResult.data ?? []).filter((item) => item.restaurant_id === restaurant.id),
    })),
    restaurantCount: countResult.count ?? 0,
  };
});

export const marketplaceCatalogOptions = queryOptions({
  queryKey: ["marketplace", "catalog"],
  queryFn: () => getMarketplaceCatalog(),
  staleTime: 30_000,
});