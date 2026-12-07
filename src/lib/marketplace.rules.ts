export const MAX_RESTAURANTS = 50;
export const RIDER_AREA_OPTIONS = [5, 10] as const;
export const DELIVERY_MINIMUM_TAKA = 30;
export const DELIVERY_DISTANCE_BLOCK_METERS = 200;
export const DELIVERY_TAKA_PER_BLOCK = 1;

export type AppRole = "customer" | "restaurant" | "deliveryman" | "admin";

export function canAddRestaurant(currentCount: number): boolean {
  return currentCount < MAX_RESTAURANTS;
}

export function isValidRiderAreaSelection(areaIds: number[]): boolean {
  const uniqueIds = new Set(areaIds);
  return (areaIds.length === 5 || areaIds.length === 10) && uniqueIds.size === areaIds.length;
}

export function canUseRestaurantForCart(
  currentRestaurantId: string | null,
  nextRestaurantId: string,
): boolean {
  return currentRestaurantId === null || currentRestaurantId === nextRestaurantId;
}

export function isSupportedPaymentMethod(method: string): boolean {
  return method === "cash_on_delivery";
}

export function calculateDeliveryFee(distanceMeters: number): number {
  if (!Number.isFinite(distanceMeters) || distanceMeters < 0) {
    throw new RangeError("Distance must be a non-negative number of meters.");
  }

  const blocks = Math.floor(distanceMeters / DELIVERY_DISTANCE_BLOCK_METERS);
  return DELIVERY_MINIMUM_TAKA + blocks * DELIVERY_TAKA_PER_BLOCK;
}

function roundTaka(amount: number): number {
  return Math.round((amount + Number.EPSILON) * 100) / 100;
}

export function calculateRiderCommission(deliveryFee: number): number {
  return roundTaka(deliveryFee * 0.05);
}

export function calculateRestaurantCommission(monthlyFoodSales: number): number {
  return roundTaka(monthlyFoodSales * 0.03);
}

export function formatTaka(amount: number): string {
  return `৳${new Intl.NumberFormat("en-BD", { maximumFractionDigits: 2 }).format(amount)}`;
}

export function normalizeBangladeshPhone(input: string): string | null {
  let normalized = input.trim().replace(/[\s()-]/g, "");
  if (/^01[3-9]\d{8}$/.test(normalized)) normalized = `+88${normalized}`;
  else if (/^8801[3-9]\d{8}$/.test(normalized)) normalized = `+${normalized}`;
  return /^\+8801[3-9]\d{8}$/.test(normalized) ? normalized : null;
}

export function isCurrentDhakaMonth(value: string | null, now = new Date()): boolean {
  if (!value) return false;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return false;
  const dhakaDate = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Dhaka",
    year: "numeric",
    month: "2-digit",
  }).format(date);
  const currentDhakaMonth = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Dhaka",
    year: "numeric",
    month: "2-digit",
  }).format(now);
  return dhakaDate === currentDhakaMonth;
}