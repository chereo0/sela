"use client";

import { Building2, Check, Hand, Monitor, Sun, X } from "lucide-react";
import type { ReactNode } from "react";
import { formatPrice } from "@/lib/config";
import { type VenueSpot, zoneLabel } from "@/lib/venue";

export interface SpotFilters {
  location: "all" | "indoor" | "outdoor";
  format: "all" | "branding" | "digital";
  zone: string | null;
}

interface VenueSidebarProps {
  /** every spot on this stage (for counts) */
  spots: VenueSpot[];
  /** spots that pass the filters and are available */
  listed: VenueSpot[];
  filters: SpotFilters;
  onFilters: (f: SpotFilters) => void;
  zones: string[];
  multiSelect: boolean;
  onMultiSelect: (v: boolean) => void;
  selected: Set<string>;
  onToggle: (id: string) => void;
  onSelectAll: () => void;
  onClearSelection: () => void;
  onFocus: (id: string) => void;
  focusedId: string | null;
  onAddToCart: () => void;
  inCart: Set<string>;
  onClose?: () => void;
}

const count = (spots: VenueSpot[], f: (s: VenueSpot) => boolean) => spots.filter(f).length;

export function VenueSidebar(p: VenueSidebarProps) {
  const { spots, listed, filters, selected } = p;
  const set = (patch: Partial<SpotFilters>) => p.onFilters({ ...filters, ...patch });
  const selectedSpots = spots.filter((s) => selected.has(s.id));
  const total = selectedSpots.reduce((sum, s) => sum + s.price, 0);
  const allSelected = listed.length > 0 && listed.every((s) => selected.has(s.id));

  return (
    <aside className="flex h-full w-full flex-col overflow-hidden border-r border-white/10 bg-[#0b0d14]/95 text-white backdrop-blur-xl">
      {p.onClose && (
        <div className="flex justify-end px-3 pt-3 md:hidden">
          <button onClick={p.onClose} className="rounded-lg p-2 text-white/60 hover:bg-white/10" aria-label="Close menu">
            <X className="h-5 w-5" />
          </button>
        </div>
      )}
      <div className="space-y-5 overflow-y-auto px-4 pb-4 pt-4">
        <Section title="Location">
          <div className="grid grid-cols-2 gap-2">
            <Chip
              active={filters.location === "indoor"}
              onClick={() => set({ location: filters.location === "indoor" ? "all" : "indoor" })}
              icon={<Building2 className="h-4 w-4" />}
              label="Indoor"
              n={count(spots, (s) => s.environment === "indoor")}
            />
            <Chip
              active={filters.location === "outdoor"}
              onClick={() => set({ location: filters.location === "outdoor" ? "all" : "outdoor" })}
              icon={<Sun className="h-4 w-4" />}
              label="Outdoor"
              n={count(spots, (s) => s.environment === "outdoor")}
            />
          </div>
        </Section>

        <Section title="Format">
          <div className="grid grid-cols-2 gap-2">
            <Chip
              active={filters.format === "branding"}
              onClick={() => set({ format: filters.format === "branding" ? "all" : "branding" })}
              label="Branding"
              n={count(spots, (s) => s.format === "branding")}
              dot="#fcb331"
            />
            <Chip
              active={filters.format === "digital"}
              onClick={() => set({ format: filters.format === "digital" ? "all" : "digital" })}
              icon={<Monitor className="h-4 w-4" />}
              label="Digital"
              n={count(spots, (s) => s.format === "digital")}
            />
          </div>
        </Section>

        {p.zones.length > 0 && (
          <Section title="Zone">
            <div className="flex flex-wrap gap-1.5">
              <ZoneChip active={filters.zone === null} onClick={() => set({ zone: null })} label="All" />
              {p.zones.map((z) => (
                <ZoneChip
                  key={z}
                  active={filters.zone === z}
                  onClick={() => set({ zone: filters.zone === z ? null : z })}
                  label={zoneLabel(z)}
                  n={count(spots, (s) => s.zone === z)}
                />
              ))}
            </div>
          </Section>
        )}

        <button
          onClick={() => p.onMultiSelect(!p.multiSelect)}
          className="flex w-full items-center gap-3 rounded-xl border border-white/10 bg-white/[0.03] px-3 py-3 text-left transition hover:border-white/20"
        >
          <Hand className="h-5 w-5 shrink-0 text-white/60" />
          <span className="flex-1">
            <span className="block text-sm font-semibold">Multi-select</span>
            <span className="block text-xs text-white/45">Pick spots straight from the view</span>
          </span>
          <span className={`relative h-6 w-11 rounded-full transition ${p.multiSelect ? "bg-[#fcb331]" : "bg-white/15"}`}>
            <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${p.multiSelect ? "left-[22px]" : "left-0.5"}`} />
          </span>
        </button>

        <div>
          <div className="mb-2 flex items-center justify-between px-1">
            <p className="text-[11px] font-semibold uppercase tracking-widest text-white/45">
              Available <span className="ml-1 text-white/80">{listed.length}</span>
            </p>
            <button
              onClick={allSelected ? p.onClearSelection : p.onSelectAll}
              className="text-xs font-semibold text-[#fcb331] hover:brightness-110"
            >
              {allSelected ? "Clear" : `Select all (${listed.length})`}
            </button>
          </div>
          <ul className="space-y-0.5">
            {listed.map((s) => (
              <li key={s.id}>
                <div
                  className={`group flex items-center gap-3 rounded-lg px-2 py-2 transition ${
                    p.focusedId === s.id ? "bg-white/10" : "hover:bg-white/5"
                  }`}
                >
                  <button
                    onClick={() => p.onToggle(s.id)}
                    className={`grid h-5 w-5 shrink-0 place-items-center rounded-md border transition ${
                      selected.has(s.id) ? "border-[#fcb331] bg-[#fcb331] text-black" : "border-white/30 hover:border-white/60"
                    }`}
                    aria-label={selected.has(s.id) ? `Unselect ${s.name}` : `Select ${s.name}`}
                  >
                    {selected.has(s.id) && <Check className="h-3.5 w-3.5" strokeWidth={3} />}
                  </button>
                  <button onClick={() => p.onFocus(s.id)} className="min-w-0 flex-1 text-left">
                    <span className="block truncate text-sm text-white/90">{s.name}</span>
                    <span className="flex items-center gap-1.5 text-[10px] text-white/40">
                      {s.doubleSided && <span className="rounded border border-[#fcb331]/30 bg-[#fcb331]/10 px-1 text-[#fcb331]/90">DOUBLE-SIDED</span>}
                      {p.inCart.has(s.id) && <span className="rounded border border-emerald-300/30 bg-emerald-300/10 px-1 text-emerald-200">IN CART</span>}
                      <span className="truncate">{[s.signageType, s.width && s.height ? `${s.width}×${s.height} m` : null].filter(Boolean).join(" · ")}</span>
                    </span>
                  </button>
                </div>
              </li>
            ))}
            {listed.length === 0 && <li className="px-2 py-6 text-center text-sm text-white/40">No available spots match these filters.</li>}
          </ul>
        </div>
      </div>

      <div className="mt-auto border-t border-white/10 p-4">
        <p className="mb-2 text-[11px] font-semibold uppercase tracking-widest text-white/45">
          {selectedSpots.length ? `${selectedSpots.length} selected · ${formatPrice(total)}` : "Nothing selected"}
        </p>
        <button
          onClick={p.onAddToCart}
          disabled={!selectedSpots.length}
          className="w-full rounded-xl bg-[#fcb331] py-3 text-sm font-bold text-black transition hover:brightness-110 disabled:cursor-not-allowed disabled:bg-white/10 disabled:text-white/35"
        >
          Add to Cart
        </button>
      </div>
    </aside>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div>
      <p className="mb-2 px-1 text-[11px] font-semibold uppercase tracking-widest text-white/45">{title}</p>
      {children}
    </div>
  );
}

function Chip({ active, onClick, icon, label, n, dot }: { active: boolean; onClick: () => void; icon?: ReactNode; label: string; n: number; dot?: string }) {
  return (
    <button
      onClick={onClick}
      className={`flex items-center gap-2 rounded-xl border px-3 py-2.5 text-sm transition ${
        active ? "border-[#fcb331]/70 bg-[#fcb331]/10 text-white" : "border-white/10 bg-white/[0.03] text-white/80 hover:border-white/25"
      }`}
    >
      {icon ?? <span className="h-2 w-2 rounded-full" style={{ background: dot }} />}
      <span className="flex-1 text-left font-medium">{label}</span>
      <span className="text-xs text-white/45">{n}</span>
    </button>
  );
}

function ZoneChip({ active, onClick, label, n }: { active: boolean; onClick: () => void; label: string; n?: number }) {
  return (
    <button
      onClick={onClick}
      className={`rounded-lg border px-2.5 py-1.5 text-xs transition ${
        active ? "border-[#fcb331]/70 bg-[#fcb331]/15 text-white" : "border-white/10 text-white/70 hover:border-white/25"
      }`}
    >
      {label}
      {n !== undefined && <span className="ml-1.5 text-white/40">{n}</span>}
    </button>
  );
}
