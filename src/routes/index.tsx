import { useMemo, useState, useEffect } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  ArrowRight,
  Bike,
  Check,
  Clock3,
  MapPin,
  Minus,
  Navigation,
  Plus,
  Search,
  ShoppingBag,
  Store,
  Utensils,
} from "lucide-react";
import { toast } from "sonner";

import { BrandMark } from "@/components/brand";
import { useAuthState } from "@/components/auth-provider";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { getDeliveryEstimate, placeMarketplaceOrder } from "@/lib/orders.functions";
import {
  calculateDeliveryFee,
  canUseRestaurantForCart,
  formatTaka,
} from "@/lib/marketplace.rules";
import { getMarketplaceCatalog, marketplaceCatalogOptions } from "@/lib/marketplace.functions";
import type { PublicMenuItem, PublicRestaurant } from "@/lib/marketplace.functions";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/")({
  loader: ({ context }) => context.queryClient.ensureQueryData(marketplaceCatalogOptions),
  head: () => ({
    meta: [
      { title: "Dine Dhaka | Find food near you" },
      { name: "description", content: "Order from local Dhaka restaurants with cash on delivery." },
      { property: "og:title", content: "Dine Dhaka | Find food near you" },
      { property: "og:description", content: "Order from local Dhaka restaurants with cash on delivery." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Index,
});

type CartLine = { item: PublicMenuItem; quantity: number };
type Cart = { restaurantId: string; restaurantName: string; items: CartLine[] };

const cuisineTiles = [
  { label: "Biryani", match: "biryani", image: "/images/dhaka-kacchi-hero.webp", imageClass: "object-cover object-center" },
  { label: "Street food", match: "street", image: "/images/fuchka.webp", imageClass: "object-cover object-center" },
  { label: "Burgers", match: "burger", image: "/images/chicken-burger.webp", imageClass: "object-cover object-center" },
];

function Index() {
  const { data: catalog } = useSuspenseQuery(marketplaceCatalogOptions);
  const { user, profile, role, signOut } = useAuthState();
  const navigate = useNavigate();
  const [query, setQuery] = useState("");
  const [areaId, setAreaId] = useState("all");
  const [cuisine, setCuisine] = useState("all");
  const [cart, setCart] = useState<Cart | null>(null);
  const [cartOpen, setCartOpen] = useState(false);

  useEffect(() => {
    if (profile?.area_id) setAreaId(String(profile.area_id));
  }, [profile?.area_id]);

  const selectedArea = catalog.areas.find((area) => String(area.id) === areaId);
  const restaurants = useMemo(() => {
    const search = query.trim().toLowerCase();
    return catalog.restaurants.filter((restaurant) => {
      const matchesArea = areaId === "all" || String(restaurant.area_id) === areaId;
      const matchesSearch =
        !search ||
        restaurant.name.toLowerCase().includes(search) ||
        restaurant.cuisine.toLowerCase().includes(search) ||
        restaurant.menu_items.some((item) => item.name.toLowerCase().includes(search));
      const matchesCuisine =
        cuisine === "all" ||
        restaurant.cuisine.toLowerCase().includes(cuisine) ||
        restaurant.menu_items.some(
          (item) => item.category.toLowerCase().includes(cuisine) || item.name.toLowerCase().includes(cuisine),
        );
      return matchesArea && matchesSearch && matchesCuisine;
    });
  }, [areaId, catalog.restaurants, cuisine, query]);

  function addToCart(restaurant: PublicRestaurant, item: PublicMenuItem) {
    if (!canUseRestaurantForCart(cart?.restaurantId ?? null, restaurant.id)) {
      toast.error("Your order can only include items from one restaurant.");
      return;
    }
    setCart((current) => {
      const existing = current?.items.find((line) => line.item.id === item.id);
      if (existing) {
        return {
          restaurantId: restaurant.id,
          restaurantName: restaurant.name,
          items: current.items.map((line) =>
            line.item.id === item.id ? { ...line, quantity: line.quantity + 1 } : line,
          ),
        };
      }
      return {
        restaurantId: restaurant.id,
        restaurantName: restaurant.name,
        items: [...(current?.items ?? []), { item, quantity: 1 }],
      };
    });
    toast.success(`${item.name} added to your order`);
  }

  function changeQuantity(itemId: string, change: number) {
    setCart((current) => {
      if (!current) return null;
      const items = current.items
        .map((line) => (line.item.id === itemId ? { ...line, quantity: line.quantity + change } : line))
        .filter((line) => line.quantity > 0);
      return items.length ? { ...current, items } : null;
    });
  }

  const signOutAndReturn = async () => {
    try {
      await signOut();
      toast.success("You are signed out");
    } catch {
      toast.error("Could not sign out. Please try again.");
    }
  };

  const subtotal = cart?.items.reduce((sum, line) => sum + line.item.price * line.quantity, 0) ?? 0;
  const cartCount = cart?.items.reduce((sum, line) => sum + line.quantity, 0) ?? 0;

  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="sticky top-0 z-30 border-b bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/85">
        <div className="mx-auto flex h-[72px] max-w-7xl items-center justify-between gap-3 px-4 sm:px-6">
          <BrandMark />
          <nav className="hidden items-center gap-6 text-sm font-medium text-muted-foreground md:flex">
            <a href="#restaurants" className="transition-colors hover:text-foreground">Restaurants</a>
            <Link to="/auth" className="transition-colors hover:text-foreground">For restaurants</Link>
            <Link to="/auth" className="transition-colors hover:text-foreground">Deliver with us</Link>
          </nav>
          <div className="flex items-center gap-2">
            {user ? (
              <>
                <Button asChild variant="ghost" size="sm" className="hidden sm:inline-flex">
                  <Link to="/workspace">My workspace</Link>
                </Button>
                <Button variant="ghost" size="icon" aria-label="Sign out" title="Sign out" onClick={signOutAndReturn}>
                  <span className="text-xs font-semibold">{profile?.full_name?.slice(0, 1) ?? "U"}</span>
                </Button>
              </>
            ) : (
              <Button asChild variant="ghost" size="sm" className="hidden sm:inline-flex">
                <Link to="/auth">Sign in</Link>
              </Button>
            )}
            <Button onClick={() => setCartOpen(true)} className="gap-2 px-3 sm:px-4" aria-label={`Open basket, ${cartCount} items`}>
              <ShoppingBag aria-hidden="true" />
              <span className="hidden sm:inline">Basket</span>
              <span className="grid size-5 place-items-center rounded-full bg-primary-foreground text-[11px] font-bold text-primary">
                {cartCount}
              </span>
            </Button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 pb-20 pt-6 sm:px-6">
        <section className="market-banner relative flex min-h-[260px] items-center overflow-hidden rounded-md border sm:min-h-[300px]">
          <div className="relative z-10 max-w-xl px-6 py-7 sm:px-10 sm:py-10">
            <div className="mb-4 inline-flex items-center gap-2 rounded-full bg-brand-citrus px-3 py-1 text-xs font-bold uppercase text-foreground">
              <MapPin className="size-3.5" aria-hidden="true" /> Dhaka, Bangladesh
            </div>
            <h1 className="font-display max-w-lg text-4xl font-semibold leading-[1.05] text-foreground sm:text-5xl">
              Good food, close to home.
            </h1>
            <p className="mt-3 max-w-md text-sm leading-6 text-muted-foreground sm:text-base">
              Find a local favorite. Your basket stays with one restaurant, and payment is always cash on delivery.
            </p>
            <Button asChild className="mt-6 gap-2">
              <a href="#restaurants">Find restaurants <ArrowRight aria-hidden="true" /></a>
            </Button>
          </div>
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-background/50 to-transparent lg:hidden" aria-hidden="true" />
        </section>

        <section className="mt-8 grid gap-4 lg:grid-cols-[1fr_auto] lg:items-end">
          <div>
            <Label htmlFor="restaurant-search" className="mb-2 block text-sm font-semibold">What sounds good?</Label>
            <div className="relative max-w-2xl">
              <Search className="absolute left-3 top-1/2 size-[18px] -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
              <Input
                id="restaurant-search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search restaurants or dishes"
                className="h-12 pl-10"
              />
            </div>
          </div>
          <div className="w-full lg:w-64">
            <Label htmlFor="delivery-area" className="mb-2 block text-sm font-semibold">Delivery area</Label>
            <Select value={areaId} onValueChange={setAreaId}>
              <SelectTrigger id="delivery-area" className="h-12 bg-card">
                <SelectValue placeholder="Choose a Dhaka area" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Dhaka areas</SelectItem>
                {catalog.areas.map((area) => (
                  <SelectItem key={area.id} value={String(area.id)}>{area.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </section>

        <section className="mt-9">
          <div className="mb-4 flex items-end justify-between gap-4">
            <div>
              <p className="text-xs font-bold uppercase text-brand-leaf">A little inspiration</p>
              <h2 className="mt-1 font-display text-2xl font-semibold">Explore a craving</h2>
            </div>
            <Button variant="ghost" size="sm" onClick={() => setCuisine("all")} className="hidden text-muted-foreground sm:inline-flex">
              Clear filters
            </Button>
          </div>
          <div className="grid grid-cols-3 gap-3 sm:gap-4">
            {cuisineTiles.map((tile) => (
              <Button
                key={tile.label}
                type="button"
                variant="outline"
                aria-pressed={cuisine === tile.match}
                onClick={() => setCuisine(cuisine === tile.match ? "all" : tile.match)}
                className={`group h-auto min-w-0 flex-col overflow-hidden p-0 text-left ${cuisine === tile.match ? "border-primary ring-1 ring-primary" : ""}`}
              >
                <span className="food-photo-wrap block aspect-[1.65/1] w-full overflow-hidden bg-muted">
                  <img className={`food-photo h-full w-full ${tile.imageClass}`} src={tile.image} alt={tile.label} loading="lazy" />
                </span>
                <span className="flex w-full items-center justify-between px-3 py-2.5 text-xs font-semibold sm:px-4 sm:text-sm">
                  <span className="truncate">{tile.label}</span>
                  {cuisine === tile.match && <Check className="size-4 shrink-0 text-primary" aria-hidden="true" />}
                </span>
              </Button>
            ))}
          </div>
        </section>

        <section id="restaurants" className="mt-12 scroll-mt-24">
          <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="text-xs font-bold uppercase text-brand-leaf">Made nearby</p>
              <h2 className="mt-1 font-display text-3xl font-semibold">Restaurants {selectedArea ? `in ${selectedArea.name}` : "around Dhaka"}</h2>
            </div>
            <Badge variant="secondary" className="gap-1.5 px-3 py-1.5 text-xs">
              <Store className="size-3.5" aria-hidden="true" /> {catalog.restaurantCount} / 50 partners
            </Badge>
          </div>

          {restaurants.length ? (
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {restaurants.map((restaurant) => (
                <RestaurantCard key={restaurant.id} restaurant={restaurant} areas={catalog.areas} onAdd={addToCart} />
              ))}
            </div>
          ) : (
            <div className="flex flex-col items-center border-y py-12 text-center sm:py-16">
              <span className="mb-4 grid size-14 place-items-center rounded-full bg-accent text-brand-leaf-foreground">
                <Utensils className="size-6" aria-hidden="true" />
              </span>
              <h3 className="font-display text-2xl font-semibold">Your neighborhood is ready for its first partner</h3>
              <p className="mt-2 max-w-md text-sm leading-6 text-muted-foreground">
                {query || cuisine !== "all"
                  ? "No restaurants match those filters yet. Try another dish or area."
                  : "Local restaurants can join Dine Dhaka and add their own menus. The marketplace is open to up to 50 partners."}
              </p>
              {query || cuisine !== "all" ? (
                <Button variant="outline" className="mt-5" onClick={() => { setQuery(""); setCuisine("all"); }}>
                  Show all restaurants
                </Button>
              ) : (
                <Button asChild className="mt-5 gap-2">
                  <Link to="/auth">Join as a restaurant <ArrowRight aria-hidden="true" /></Link>
                </Button>
              )}
            </div>
          )}
        </section>

        <section className="mt-12 grid gap-4 border-t pt-8 md:grid-cols-2">
          <PartnerLink
            icon={<Store aria-hidden="true" />}
            title="A kitchen in Dhaka?"
            detail="Add your menu and manage incoming orders."
          />
          <PartnerLink
            icon={<Bike aria-hidden="true" />}
            title="Deliver around your area"
            detail="Choose your delivery areas and pick up nearby orders."
          />
        </section>
      </main>

      <CartDialog
        open={cartOpen}
        onOpenChange={setCartOpen}
        cart={cart}
        areas={catalog.areas}
        onQuantityChange={changeQuantity}
        onClear={() => setCart(null)}
        onOrderPlaced={() => {
          setCart(null);
          setCartOpen(false);
          toast.success("Your cash order is on its way to the restaurant.");
          void navigate({ to: "/workspace" });
        }}
        subtotal={subtotal}
      />
    </div>
  );
}

function RestaurantCard({
  restaurant,
  areas,
  onAdd,
}: {
  restaurant: PublicRestaurant;
  areas: Array<{ id: number; name: string }>;
  onAdd: (restaurant: PublicRestaurant, item: PublicMenuItem) => void;
}) {
  const image = restaurant.cuisine.toLowerCase().includes("burger")
    ? "/images/chicken-burger.webp"
    : restaurant.cuisine.toLowerCase().includes("street")
      ? "/images/fuchka.webp"
      : "/images/dhaka-kacchi-hero.webp";
  const availableItems = restaurant.menu_items.filter((item) => item.is_available);
  const areaName = areas.find((area) => area.id === restaurant.area_id)?.name ?? "Dhaka";

  return (
    <article className="overflow-hidden rounded-md border bg-card shadow-[var(--shadow-soft)]">
      <div className="food-photo-wrap relative aspect-[1.9/1] overflow-hidden bg-muted">
        <img className="food-photo h-full w-full" src={image} alt={`${restaurant.cuisine} food`} loading="lazy" />
        <Badge className="absolute left-3 top-3 border-0 bg-background/90 text-foreground backdrop-blur">
          {restaurant.is_open ? "Open now" : "Closed"}
        </Badge>
      </div>
      <div className="p-4 sm:p-5">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h3 className="truncate text-lg font-bold">{restaurant.name}</h3>
            <p className="mt-1 text-sm text-muted-foreground">{restaurant.cuisine} · {areaName}</p>
          </div>
          <span className="flex shrink-0 items-center gap-1 text-sm font-semibold text-brand-leaf">
            <Clock3 className="size-4" aria-hidden="true" /> {restaurant.prep_minutes} min
          </span>
        </div>
        {restaurant.description && <p className="mt-3 line-clamp-2 text-sm leading-5 text-muted-foreground">{restaurant.description}</p>}
        <div className="mt-4 divide-y border-y">
          {availableItems.length ? (
            availableItems.slice(0, 3).map((item) => (
              <div key={item.id} className="flex items-center justify-between gap-3 py-3">
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold">{item.name}</p>
                  <p className="mt-0.5 text-sm text-muted-foreground">{formatTaka(item.price)}</p>
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  aria-label={`Add ${item.name} from ${restaurant.name}`}
                  disabled={!restaurant.is_open}
                  onClick={() => onAdd(restaurant, item)}
                  className="shrink-0 gap-1.5"
                >
                  <Plus aria-hidden="true" /> Add
                </Button>
              </div>
            ))
          ) : (
            <p className="py-4 text-sm text-muted-foreground">Menu coming soon</p>
          )}
        </div>
        <p className="mt-3 flex items-center gap-1.5 text-xs text-muted-foreground">
          <MapPin className="size-3.5" aria-hidden="true" /> {restaurant.address}
        </p>
      </div>
    </article>
  );
}

function PartnerLink({ icon, title, detail }: { icon: React.ReactNode; title: string; detail: string }) {
  return (
    <Link to="/auth" className="group flex items-center gap-4 border-b pb-5 transition-colors hover:border-primary md:border-b-0 md:pb-0">
      <span className="grid size-11 shrink-0 place-items-center rounded-md bg-accent text-brand-leaf-foreground">{icon}</span>
      <span className="min-w-0 flex-1">
        <span className="block font-semibold">{title}</span>
        <span className="mt-1 block text-sm text-muted-foreground">{detail}</span>
      </span>
      <ArrowRight className="size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-1" aria-hidden="true" />
    </Link>
  );
}

function readCurrentLocation(): Promise<{ latitude: number; longitude: number }> {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) {
      reject(new Error("Location is not available on this device."));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => resolve({ latitude: coords.latitude, longitude: coords.longitude }),
      () => reject(new Error("Allow location access to calculate the driving distance.")),
      { enableHighAccuracy: true, timeout: 12_000 },
    );
  });
}

function CartDialog({
  open,
  onOpenChange,
  cart,
  areas,
  onQuantityChange,
  onClear,
  onOrderPlaced,
  subtotal,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  cart: Cart | null;
  areas: Array<{ id: number; name: string }>;
  onQuantityChange: (itemId: string, change: number) => void;
  onClear: () => void;
  onOrderPlaced: () => void;
  subtotal: number;
}) {
  const { user, role, profile, refreshAccount } = useAuthState();
  const navigate = useNavigate();
  const estimateDelivery = useServerFn(getDeliveryEstimate);
  const placeOrder = useServerFn(placeMarketplaceOrder);
  const [checkout, setCheckout] = useState(false);
  const [address, setAddress] = useState("");
  const [areaId, setAreaId] = useState("");
  const [estimate, setEstimate] = useState<{ distanceMeters: number; deliveryFee: number } | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) {
      setCheckout(false);
      setEstimate(null);
    }
  }, [open]);

  useEffect(() => {
    setAddress(profile?.address ?? "");
    setAreaId(profile?.area_id ? String(profile.area_id) : (areas[0] ? String(areas[0].id) : ""));
  }, [areas, profile?.address, profile?.area_id]);

  const updateLocation = async () => {
    if (!user) return;
    setBusy(true);
    try {
      const location = await readCurrentLocation();
      const { error } = await supabase.from("profiles").update(location).eq("id", user.id);
      if (error) throw error;
      await refreshAccount();
      setEstimate(null);
      toast.success("Your location is saved for delivery estimates.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not save your location.");
    } finally {
      setBusy(false);
    }
  };

  const calculateEstimate = async () => {
    if (!cart) return;
    setBusy(true);
    try {
      const result = await estimateDelivery({ data: { restaurantId: cart.restaurantId } });
      setEstimate(result);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not calculate the delivery charge.");
    } finally {
      setBusy(false);
    }
  };

  const submitOrder = async () => {
    if (!cart || !user || role !== "customer") return;
    const numericAreaId = Number(areaId);
    if (!Number.isInteger(numericAreaId) || !address.trim()) {
      toast.error("Choose your delivery area and enter the delivery address.");
      return;
    }
    setBusy(true);
    try {
      await placeOrder({
        data: {
          restaurantId: cart.restaurantId,
          areaId: numericAreaId,
          address,
          items: cart.items.map((line) => ({ id: line.item.id, quantity: line.quantity })),
        },
      });
      onOrderPlaced();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Your order could not be placed.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle className="font-display text-2xl">{checkout ? "Delivery details" : "Your basket"}</DialogTitle>
          <DialogDescription>
            {cart ? `One order from ${cart.restaurantName}` : "Your basket is empty for now."}
          </DialogDescription>
        </DialogHeader>

        {!cart || cart.items.length === 0 ? (
          <div className="border-t py-8 text-center">
            <ShoppingBag className="mx-auto size-8 text-muted-foreground" aria-hidden="true" />
            <p className="mt-3 text-sm text-muted-foreground">Add a dish from a Dhaka restaurant to get started.</p>
            <Button className="mt-5" onClick={() => onOpenChange(false)}>Browse restaurants</Button>
          </div>
        ) : !checkout ? (
          <>
            <div className="divide-y border-y">
              {cart.items.map((line) => (
                <div key={line.item.id} className="flex items-center justify-between gap-3 py-3">
                  <div className="min-w-0">
                    <p className="truncate font-semibold">{line.item.name}</p>
                    <p className="mt-1 text-sm text-muted-foreground">{formatTaka(line.item.price)} each</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Button size="icon" variant="outline" aria-label={`Remove one ${line.item.name}`} onClick={() => onQuantityChange(line.item.id, -1)}>
                      <Minus aria-hidden="true" />
                    </Button>
                    <span className="w-6 text-center text-sm font-semibold">{line.quantity}</span>
                    <Button size="icon" variant="outline" aria-label={`Add one ${line.item.name}`} onClick={() => onQuantityChange(line.item.id, 1)}>
                      <Plus aria-hidden="true" />
                    </Button>
                  </div>
                </div>
              ))}
            </div>
            <div className="flex items-center justify-between py-1 text-sm">
              <span className="text-muted-foreground">Food subtotal</span>
              <span className="font-semibold">{formatTaka(subtotal)}</span>
            </div>
            <p className="text-xs text-muted-foreground">Delivery charge is calculated from the driving route before you confirm.</p>
            <div className="mt-2 flex flex-wrap justify-between gap-2">
              <Button variant="ghost" onClick={onClear}>Clear basket</Button>
              <Button className="gap-2" onClick={() => setCheckout(true)}>Continue <ArrowRight aria-hidden="true" /></Button>
            </div>
          </>
        ) : !user ? (
          <div className="border-t py-7 text-center">
            <p className="text-sm text-muted-foreground">Sign in with your phone to place a cash-on-delivery order.</p>
            <Button asChild className="mt-5"><Link to="/auth">Continue with phone</Link></Button>
          </div>
        ) : role !== "customer" ? (
          <div className="border-t py-7 text-center">
            <p className="text-sm text-muted-foreground">Ordering is available from a customer account.</p>
            <Button asChild className="mt-5"><Link to="/workspace">Open your workspace</Link></Button>
          </div>
        ) : (
          <div className="space-y-4 border-t pt-4">
            <div className="grid gap-2">
              <Label htmlFor="delivery-address">Delivery address</Label>
              <Input id="delivery-address" value={address} onChange={(event) => setAddress(event.target.value)} placeholder="House, road, area" />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="checkout-area">Dhaka delivery area</Label>
              <Select value={areaId} onValueChange={(value) => { setAreaId(value); setEstimate(null); }}>
                <SelectTrigger id="checkout-area"><SelectValue placeholder="Choose an area" /></SelectTrigger>
                <SelectContent>
                  {areas.map((area) => <SelectItem key={area.id} value={String(area.id)}>{area.name}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-md bg-muted p-3">
              <div className="flex items-center gap-2 text-sm">
                <Navigation className="size-4 text-brand-leaf" aria-hidden="true" />
                <span>{profile?.latitude !== null && profile?.latitude !== undefined ? "Location saved" : "Location needed for road distance"}</span>
              </div>
              <Button size="sm" variant="outline" onClick={updateLocation} disabled={busy} className="gap-2">
                <MapPin aria-hidden="true" /> {profile?.latitude !== null && profile?.latitude !== undefined ? "Update location" : "Use my location"}
              </Button>
            </div>
            <p className="text-xs leading-5 text-muted-foreground">
              Your device location is used to calculate the road distance to the restaurant. The charge starts at Tk 30 and increases by Tk 1 per 200 m.
            </p>
            <Button variant="outline" className="w-full" onClick={calculateEstimate} disabled={busy || profile?.latitude === null || profile?.latitude === undefined}>
              {busy ? "Calculating…" : "Calculate delivery charge"}
            </Button>
            {estimate && (
              <div className="flex items-center justify-between border-y py-3 text-sm">
                <span className="text-muted-foreground">Road distance · {(estimate.distanceMeters / 1000).toFixed(1)} km</span>
                <span className="font-bold">{formatTaka(estimate.deliveryFee)}</span>
              </div>
            )}
            <div className="flex items-center justify-between text-sm">
              <span className="text-muted-foreground">Food subtotal</span>
              <span className="font-semibold">{formatTaka(subtotal)}</span>
            </div>
            {estimate && (
              <div className="flex items-center justify-between text-base font-bold">
                <span>Total due at delivery</span>
                <span>{formatTaka(subtotal + estimate.deliveryFee)}</span>
              </div>
            )}
            <div className="flex items-center gap-2 rounded-md border px-3 py-2.5 text-sm">
              <span className="grid size-7 place-items-center rounded-full bg-accent text-brand-leaf-foreground">৳</span>
              <span className="font-semibold">Cash on delivery</span>
              <Badge variant="secondary" className="ml-auto">Only payment option</Badge>
            </div>
            <div className="flex justify-between gap-2 pt-1">
              <Button variant="ghost" onClick={() => setCheckout(false)}>Back to basket</Button>
              <Button onClick={submitOrder} disabled={busy || !estimate || !address.trim()} className="gap-2">
                {busy ? "Placing order…" : "Place cash order"} <ArrowRight aria-hidden="true" />
              </Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}