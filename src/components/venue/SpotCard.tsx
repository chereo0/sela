"use client";

import { Check, ShoppingCart, X } from "lucide-react";
import { formatPrice } from "@/lib/config";
import { hallById } from "@/lib/halls";
import { type VenueSpot, zoneLabel } from "@/lib/venue";

interface SpotCardProps {
  spot: VenueSpot;
  inCart: boolean;
  onAddToCart: () => void;
  onClose: () => void;
}

/** Details of the ad space you clicked: what it is, where, its size, material and price. */
export function SpotCard({ spot, inCart, onAddToCart, onClose }: SpotCardProps) {
  const booked = spot.status === "booked";
  const rows: [string, string | null][] = [
    ["Hall", hallById(spot.hallId)?.name ?? spot.hallId],
    ["Location", spot.environment === "outdoor" ? "Outdoor" : "Indoor"],
    ["Zone", spot.zone ? zoneLabel(spot.zone) : null],
    ["Type", spot.signageType ? titleCase(spot.signageType) : spot.format === "digital" ? "Digital screen" : "Branding"],
    ["Size", spot.width && spot.height ? `${spot.width} × ${spot.height} m` : null],
    ["Area", spot.sqm ? `${spot.sqm} m²` : null],
    ["Material", spot.material ? titleCase(spot.material) : null],
    ["Faces", spot.doubleSided ? "Double-sided" : null],
    ["Facing", spot.orientation ? titleCase(spot.orientation) : null],
  ];

  return (
    <div className="flex max-h-full min-h-0 flex-col overflow-hidden rounded-2xl border border-white/10 bg-[#0b0d14]/95 text-white shadow-2xl backdrop-blur-xl">
      <div className="flex items-start gap-3 border-b border-white/10 p-4">
        <div className="min-w-0 flex-1">
          <p className="text-[11px] font-semibold uppercase tracking-widest text-[#fcb331]">{spot.format === "digital" ? "Digital" : "Branding"}</p>
          <h2 className="mt-0.5 truncate text-base font-semibold">{spot.name}</h2>
        </div>
        <button onClick={onClose} className="rounded-lg p-1.5 text-white/50 hover:bg-white/10 hover:text-white" aria-label="Close">
          <X className="h-5 w-5" />
        </button>
      </div>
      <div className="overflow-y-auto p-4">
        <dl className="grid grid-cols-2 gap-2 text-sm">
          {rows
            .filter(([, v]) => v)
            .map(([k, v]) => (
              <div key={k} className="rounded-lg bg-white/5 px-3 py-2">
                <dt className="text-[11px] text-white/40">{k}</dt>
                <dd className="font-medium text-white/90">{v}</dd>
              </div>
            ))}
        </dl>
        <div className="mt-4 flex items-center justify-between rounded-xl bg-white/5 px-4 py-3">
          <span className="text-sm text-white/60">Price</span>
          <span className="text-lg font-semibold">{formatPrice(spot.price)}</span>
        </div>
        {booked ? (
          <p className="mt-3 rounded-xl border border-white/10 bg-white/5 p-3 text-sm text-white/60">This space is already booked.</p>
        ) : (
          <button
            onClick={onAddToCart}
            disabled={inCart}
            className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl bg-[#fcb331] py-3 text-sm font-bold text-black transition hover:brightness-110 disabled:bg-emerald-400/20 disabled:text-emerald-200"
          >
            {inCart ? <Check className="h-4 w-4" /> : <ShoppingCart className="h-4 w-4" />}
            {inCart ? "In your cart" : "Add to Cart"}
          </button>
        )}
      </div>
    </div>
  );
}

function titleCase(s: string) {
  return s.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());
}
