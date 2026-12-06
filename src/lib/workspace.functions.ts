import { createServerFn } from "@tanstack/react-start";
import { queryOptions } from "@tanstack/react-query";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { Database } from "@/integrations/supabase/types";

type Profile = Database["public"]["Tables"]["profiles"]["Row"];
type Restaurant = Database["public"]["Tables"]["restaurants"]["Row"];
type MenuItem = Database["public"]["Tables"]["menu_items"]["Row"];
type AppRole = Database["public"]["Enums"]["app_role"];
type Order = Database["public"]["Tables"]["orders"]["Row"] & {
  restaurants: { name: string } | null;
  order_items: Array<Pick<Database["public"]["Tables"]["order_items"]["Row"], "id" | "name" | "price" | "quantity">>;
};
type RestaurantMonthlySummary = {
  restaurant_id: string;
  gross_sales: number;
  platform_fee_due: number;
  delivered_orders: number;
};
type DeliveryMonthlySummary = {
  gross_delivery_fees: number;
  platform_deduction: number;
  net_earnings: number;
  delivered_orders: number;
};

export type WorkspaceData = {
  profile: Profile | null;
  role: AppRole | null;
  restaurants: Restaurant[];
  riderAreas: Array<{ area_id: number }>;
  areas: Array<{ id: number; name: string }>;
  orders: Order[];
  menuItems: MenuItem[];
  restaurantCount: number;
  restaurantMonthlySummaries: RestaurantMonthlySummary[];
  deliveryMonthlySummary: DeliveryMonthlySummary | null;
};

export const getWorkspace = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<WorkspaceData> => {
    const { supabase, userId } = context;
    const [
      profileResult,
      roleResult,
      restaurantResult,
      riderAreaResult,
      areaResult,
      orderResult,
      countResult,
      restaurantSummaryResult,
      deliverySummaryResult,
    ] = await Promise.all([
        supabase.from("profiles").select("*").eq("id", userId).maybeSingle(),
        supabase.from("user_roles").select("role").eq("user_id", userId).limit(1),
        supabase
          .from("restaurants")
          .select("*")
          .eq("owner_id", userId)
          .order("created_at", { ascending: false })
          .limit(50),
        supabase.from("rider_areas").select("area_id").eq("rider_id", userId).limit(10),
        supabase.from("dhaka_areas").select("id,name").order("name").limit(50),
        supabase
          .from("orders")
          .select(
            "id,customer_id,restaurant_id,rider_id,area_id,customer_name,customer_phone,address,note,status,payment_method,subtotal,delivery_fee,rider_commission,restaurant_commission,total,created_at,delivered_at,restaurants(name),order_items(id,name,price,quantity)",
          )
          .order("created_at", { ascending: false })
          .limit(100),
        supabase.from("restaurants").select("id", { count: "exact", head: true }),
        supabase.rpc("restaurant_month_summaries"),
        supabase.rpc("delivery_month_summary"),
      ]);

    const errors = [
      profileResult.error,
      roleResult.error,
      restaurantResult.error,
      riderAreaResult.error,
      areaResult.error,
      orderResult.error,
      countResult.error,
      restaurantSummaryResult.error,
      deliverySummaryResult.error,
    ];
    if (errors.some(Boolean)) throw new Error("Your workspace could not be loaded.");

    const restaurants = restaurantResult.data ?? [];
    const restaurantIds = restaurants.map((restaurant) => restaurant.id);
    const menuResult = restaurantIds.length
      ? await supabase
          .from("menu_items")
          .select("*")
          .in("restaurant_id", restaurantIds)
          .order("created_at", { ascending: false })
          .limit(250)
      : { data: [], error: null };

    if (menuResult.error) throw new Error("Your restaurant menus could not be loaded.");

    const result = {
      profile: profileResult.data,
      role: roleResult.data?.[0]?.role ?? null,
      restaurants,
      riderAreas: riderAreaResult.data ?? [],
      areas: areaResult.data ?? [],
      orders: orderResult.data ?? [],
      menuItems: menuResult.data ?? [],
      restaurantCount: countResult.count ?? 0,
      restaurantMonthlySummaries: restaurantSummaryResult.data ?? [],
      deliveryMonthlySummary: deliverySummaryResult.data?.[0] ?? null,
    };
    return result as WorkspaceData;
  });

export const workspaceQueryOptions = queryOptions({
  queryKey: ["workspace"],
  queryFn: () => getWorkspace(),
  staleTime: 0,
});