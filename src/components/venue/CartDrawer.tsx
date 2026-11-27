"use client";

import { Trash2, X } from "lucide-react";
import { formatPrice } from "@/lib/config";
import { hallById } from "@/lib/halls";
import type { VenueSpot } from "@/lib/venue";

interface CartDrawerProps {
  spots: VenueSpot[];
  onRemove: (id: string) => void;
  onClear: () => void;
  onFocus: (spot: VenueSpot) => void;
  onClose: () => void;
}

/** The ad spaces picked so far. Checkout comes with the booking backend. */
export function CartDrawer({ spots, onRemove, onClear, onFocus, onClose }: CartDrawerProps) {
  const total = spots.reduce((sum, s) => sum + s.price, 0);
  return (
    <div className="absolute inset-0 z-40 flex justify-end bg-black/40" onClick={onClose}>
      <div
        className="flex h-full w-full max-w-md flex-col border-l border-white/10 bg-[#0b0d14] text-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-white/10 px-5 py-4">
          <div>
            <p className="text-lg font-semibold">Your cart</p>
            <p className="text-xs text-white/45">{spots.length} ad {spots.length === 1 ? "space" : "spaces"}</p>
          </div>
          <button onClick={onClose} className="rounded-lg p-2 text-white/60 hover:bg-white/10" aria-label="Close cart">
            <X className="h-5 w-5" />
          </button>
        </div>
        <ul className="flex-1 space-y-1 overflow-y-auto p-3">
          {spots.map((s) => (
            <li key={s.id} className="flex items-center gap-3 rounded-lg px-2 py-2 hover:bg-white/5">
              <button onClick={() => onFocus(s)} className="min-w-0 flex-1 text-left">
                <span className="block truncate text-sm">{s.name}</span>
                <span className="block text-[11px] text-white/40">
                  {hallById(s.hallId)?.name} · {s.environment === "outdoor" ? "Outdoor" : "Indoor"}
                  {s.width && s.height ? ` · ${s.width}×${s.height} m` : ""}
                </span>
              </button>
              <span className="text-sm font-medium">{formatPrice(s.price)}</span>
              <button onClick={() => onRemove(s.id)} className="rounded-md p-1.5 text-white/40 hover:bg-white/10 hover:text-white" aria-label={`Remove ${s.name}`}>
                <Trash2 className="h-4 w-4" />
              </button>
            </li>
          ))}
          {spots.length === 0 && <li className="py-10 text-center text-sm text-white/40">Your cart is empty. Pick ad spaces from the list or straight from the 3D view.</li>}
        </ul>
        <div className="border-t border-white/10 p-5">
          <div className="mb-3 flex items-center justify-between">
            <span className="text-sm text-white/60">Total</span>
            <span className="text-xl font-semibold">{formatPrice(total)}</span>
          </div>
          <button disabled className="w-full rounded-xl bg-white/10 py-3 text-sm font-semibold text-white/50" title="Booking & payment come with the backend">
            Checkout — coming soon
          </button>
          {spots.length > 0 && (
            <button onClick={onClear} className="mt-2 w-full py-2 text-xs text-white/45 hover:text-white">
              Clear cart
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
