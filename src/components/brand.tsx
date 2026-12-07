import { UtensilsCrossed } from "lucide-react";
import { Link } from "@tanstack/react-router";

export function BrandMark() {
  return (
    <Link to="/" className="inline-flex items-center gap-2.5" aria-label="Dine Dhaka home">
      <span className="grid size-10 place-items-center rounded-md bg-primary text-primary-foreground shadow-sm">
        <UtensilsCrossed className="size-[18px]" aria-hidden="true" />
      </span>
      <span className="font-display text-[22px] font-semibold leading-none text-foreground">
        Dine <span className="text-brand-leaf">Dhaka</span>
      </span>
    </Link>
  );
}