# Dhaka Food Delivery App

## Goal
Build a usable Dhaka-only food ordering marketplace for customers, restaurants, and delivery partners, using the user’s specified caps, cash-on-delivery payment, and commission rules.

## User experience
- Replace the template home page with a polished restaurant discovery and ordering screen, including Dhaka-area selection, cuisine filters, restaurant/menu details, and a cart limited to one restaurant.
- Provide clear entry points for the three account types and role-specific work areas for restaurant menus/orders and delivery partner service areas/deliveries.
- Support phone-number OTP sign-in and onboarding; saved profile fields will follow the user’s answer.
- Keep payment cash on delivery. Apply the 5% delivery-fee deduction and monthly 3% restaurant-sales charge in the order/accounting model.

## Data and access
- Use Lovable Cloud for durable account, restaurant, menu, service-area, order, and commission data.
- Enforce role permissions, the 50-restaurant ceiling, Dhaka-only service, delivery-area selection, one-restaurant carts, and monthly commission calculations in trusted data rules—not just visual controls.
- Add database-backed tests for the requested caps, cart restriction, and commission calculations.

## Technical approach
- Keep TanStack Start and its file-based routes; use server functions for authenticated app operations and RLS-scoped Cloud access.
- Use Cloud Auth phone OTP, and store account roles separately from user-editable profile data.
- Preserve the existing Cloud auth middleware, build on the current design-token system, and add route-specific metadata.

## Open user choices
- Whether profiles should include saved personal details is awaiting the user’s answer.
- Delivery-charge ownership is awaiting the user’s answer; use the app-set-by-area option only as the provisional direction.
- Exact delivery-fee amounts are not specified; make the amount configurable rather than inventing a permanent price.
