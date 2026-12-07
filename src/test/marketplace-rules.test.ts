import { describe, expect, it } from "vitest";

import {
  calculateDeliveryFee,
  calculateRestaurantCommission,
  calculateRiderCommission,
  canAddRestaurant,
  canUseRestaurantForCart,
  isSupportedPaymentMethod,
  isValidRiderAreaSelection,
  normalizeBangladeshPhone,
} from "@/lib/marketplace.rules";

describe("marketplace rules", () => {
  it("caps the marketplace at 50 restaurants", () => {
    expect(canAddRestaurant(49)).toBe(true);
    expect(canAddRestaurant(50)).toBe(false);
  });

  it("requires deliverymen to choose either 5 or 10 unique areas", () => {
    expect(isValidRiderAreaSelection([1, 2, 3, 4])).toBe(false);
    expect(isValidRiderAreaSelection([1, 2, 3, 4, 5])).toBe(true);
    expect(isValidRiderAreaSelection([1, 2, 3, 4, 5, 6, 7, 8, 9, 10])).toBe(true);
    expect(isValidRiderAreaSelection([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11])).toBe(false);
    expect(isValidRiderAreaSelection([1, 2, 3, 4, 5, 5])).toBe(false);
  });

  it("keeps every cart limited to one restaurant", () => {
    expect(canUseRestaurantForCart(null, "restaurant-a")).toBe(true);
    expect(canUseRestaurantForCart("restaurant-a", "restaurant-a")).toBe(true);
    expect(canUseRestaurantForCart("restaurant-a", "restaurant-b")).toBe(false);
  });

  it("accepts cash on delivery as the only payment method", () => {
    expect(isSupportedPaymentMethod("cash_on_delivery")).toBe(true);
    expect(isSupportedPaymentMethod("card")).toBe(false);
  });

  it("normalizes valid Bangladesh mobile numbers for phone verification", () => {
    expect(normalizeBangladeshPhone("01712345678")).toBe("+8801712345678");
    expect(normalizeBangladeshPhone("+880 1712345678")).toBe("+8801712345678");
    expect(normalizeBangladeshPhone("0212345678")).toBeNull();
  });

  it("charges Tk 30 minimum and Tk 1 per completed 200 m block", () => {
    expect(calculateDeliveryFee(0)).toBe(30);
    expect(calculateDeliveryFee(199)).toBe(30);
    expect(calculateDeliveryFee(200)).toBe(31);
    expect(calculateDeliveryFee(1_000)).toBe(35);
  });

  it("deducts 5% of delivery fees and charges 3% of monthly food sales", () => {
    expect(calculateRiderCommission(100)).toBe(5);
    expect(calculateRestaurantCommission(1_000)).toBe(30);
  });
});