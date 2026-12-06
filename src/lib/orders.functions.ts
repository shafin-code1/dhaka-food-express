import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createServerFn } from "@tanstack/react-start";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { Database } from "@/integrations/supabase/types";
import { calculateDeliveryFee } from "@/lib/marketplace.rules";

type Coordinates = { latitude: number; longitude: number };

async function getRoadDistanceMeters(origin: Coordinates, destination: Coordinates): Promise<number> {
  const routeUrl = new URL(
    `https://router.project-osrm.org/route/v1/driving/${origin.longitude},${origin.latitude};${destination.longitude},${destination.latitude}`,
  );
  routeUrl.searchParams.set("overview", "false");
  routeUrl.searchParams.set("steps", "false");

  let response: Response;
  try {
    response = await fetch(routeUrl, { signal: AbortSignal.timeout(8_000) });
  } catch {
    throw new Error("Driving distance is unavailable right now. Please try again.");
  }

  if (!response.ok) throw new Error("Driving distance is unavailable right now. Please try again.");
  const result = (await response.json()) as { code?: string; routes?: Array<{ distance?: number }> };
  const distance = result.routes?.[0]?.distance;
  if (result.code !== "Ok" || typeof distance !== "number" || !Number.isFinite(distance)) {
    throw new Error("No driving route was found for this location.");
  }
  return Math.max(0, Math.round(distance));
}

async function requireCustomerRole(supabase: SupabaseClient<Database>, userId: string) {
  const result = await supabase.from("user_roles").select("role").eq("user_id", userId).limit(1);
  if (result.error) throw new Error("Your account type could not be checked.");
  if (result.data?.[0]?.role !== "customer") throw new Error("Only customer accounts can place orders.");
}

const estimateSchema = z.object({ restaurantId: z.string().uuid() });
const orderSchema = z.object({
  restaurantId: z.string().uuid(),
  areaId: z.number().int().positive(),
  address: z.string().trim().min(6).max(500),
  note: z.string().trim().max(500).optional(),
  items: z.array(z.object({ id: z.string().uuid(), quantity: z.number().int().positive() })).min(1),
});

export const getDeliveryEstimate = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => estimateSchema.parse(input))
  .handler(async ({ data, context }) => {
    await requireCustomerRole(context.supabase, context.userId);
    const [profileResult, restaurantResult] = await Promise.all([
      context.supabase
        .from("profiles")
        .select("latitude,longitude")
        .eq("id", context.userId)
        .maybeSingle(),
      context.supabase
        .from("restaurants")
        .select("id,is_open,latitude,longitude")
        .eq("id", data.restaurantId)
        .maybeSingle(),
    ]);

    if (profileResult.error || restaurantResult.error) throw new Error("Delivery locations could not be loaded.");
    const profile = profileResult.data;
    const restaurant = restaurantResult.data;
    if (!profile || profile.latitude === null || profile.longitude === null) {
      throw new Error("Set your current location before calculating delivery.");
    }
    if (!restaurant || !restaurant.is_open) throw new Error("This restaurant is not taking orders right now.");
    if (restaurant.latitude === null || restaurant.longitude === null) {
      throw new Error("This restaurant still needs to add its delivery location.");
    }

    const distanceMeters = await getRoadDistanceMeters(
      { latitude: profile.latitude, longitude: profile.longitude },
      { latitude: restaurant.latitude, longitude: restaurant.longitude },
    );
    return { distanceMeters, deliveryFee: calculateDeliveryFee(distanceMeters) };
  });

export const placeMarketplaceOrder = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => orderSchema.parse(input))
  .handler(async ({ data, context }) => {
    await requireCustomerRole(context.supabase, context.userId);
    const [profileResult, restaurantResult, areaResult] = await Promise.all([
      context.supabase
        .from("profiles")
        .select("full_name,phone,latitude,longitude")
        .eq("id", context.userId)
        .maybeSingle(),
      context.supabase
        .from("restaurants")
        .select("id,is_open,latitude,longitude")
        .eq("id", data.restaurantId)
        .maybeSingle(),
      context.supabase.from("dhaka_areas").select("id").eq("id", data.areaId).maybeSingle(),
    ]);

    if (profileResult.error || restaurantResult.error || areaResult.error) {
      throw new Error("Your delivery details could not be checked.");
    }
    const profile = profileResult.data;
    const restaurant = restaurantResult.data;
    if (!profile || !profile.full_name || !profile.phone) {
      throw new Error("Complete your name and verified phone number before ordering.");
    }
    if (profile.latitude === null || profile.longitude === null) {
      throw new Error("Set your current location before placing the order.");
    }
    if (!restaurant || !restaurant.is_open) throw new Error("This restaurant is not taking orders right now.");
    if (restaurant.latitude === null || restaurant.longitude === null) {
      throw new Error("This restaurant still needs to add its delivery location.");
    }
    if (!areaResult.data) throw new Error("Choose a Dhaka delivery area.");

    const distanceMeters = await getRoadDistanceMeters(
      { latitude: profile.latitude, longitude: profile.longitude },
      { latitude: restaurant.latitude, longitude: restaurant.longitude },
    );

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: orderId, error } = await supabaseAdmin.rpc("place_order_by_road", {
      _customer_id: context.userId,
      _restaurant_id: data.restaurantId,
      _area_id: data.areaId,
      _name: profile.full_name,
      _phone: profile.phone,
      _address: data.address,
      _note: data.note ?? "",
      _distance_meters: distanceMeters,
      _items: data.items,
    });

    if (error) throw new Error(error.message);
    if (!orderId) throw new Error("The order could not be confirmed.");
    return { orderId, distanceMeters, deliveryFee: calculateDeliveryFee(distanceMeters) };
  });