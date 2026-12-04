"use client";

import { Ruler, Save, ShieldCheck, Tag, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { hallById } from "@/lib/halls";
import type { VenueSpot } from "@/lib/venue";
import type { LiveSpot } from "./liveSpots";

/** same limits as the server (src/server/services/spots.ts) */
const MIN_SIZE = 0.3;
const MAX_SCALE = 3;

const STATUS_BADGE: Record<LiveSpot["status"], string> = {
  AVAILABLE: "bg-emerald-400/15 text-emerald-200",
  RESERVED: "bg-amber-400/15 text-amber-200",
  BOOKED: "bg-rose-400/15 text-rose-200",
  UNAVAILABLE: "bg-slate-400/15 text-slate-200",
};

const round2 = (n: number) => Math.round(n * 100) / 100;
const sar = (n: number) => `${n.toLocaleString("en-US", { maximumFractionDigits: 2 })} SAR`;

interface AdminSpotPanelProps {
  spot: VenueSpot;
  live: LiveSpot;
  /** show a size in the 3D view before it is saved (null: back to the saved size) */
  onPreview: (size: { width: number; height: number } | null) => void;
  onSaved: () => void;
  onClose: () => void;
}

async function patch(url: string, payload: unknown) {
  const res = await fetch(url, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
  const json = (await res.json().catch(() => ({}))) as { error?: { message: string } };
  if (!res.ok) throw new Error(json.error?.message ?? "Could not save. Please try again.");
}

/** Admin editing of the selected spot: real size (resizes it in 3D), price and availability. */
export function AdminSpotPanel({ spot, live, onPreview, onSaved, onClose }: AdminSpotPanelProps) {
  const [width, setWidth] = useState(String(live.width));
  const [height, setHeight] = useState(String(live.height));
  const [pricingModel, setPricingModel] = useState(live.pricingModel);
  const [price, setPrice] = useState(String(live.price));
  const [perSqm, setPerSqm] = useState(String(live.pricePerSquareMeter ?? round2(live.price / live.area)));
  const [status, setStatus] = useState(live.status);
  const [confirmHeld, setConfirmHeld] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  const held = Boolean(live.booking) || live.status === "BOOKED" || live.status === "RESERVED";
  const maxW = round2(live.baseWidth * MAX_SCALE);
  const maxH = round2(live.baseHeight * MAX_SCALE);
  const w = Number(width);
  const h = Number(height);
  const sizeError =
    !Number.isFinite(w) || !Number.isFinite(h) || w < MIN_SIZE || h < MIN_SIZE
      ? `Width and height must be at least ${MIN_SIZE} m.`
      : w > maxW || h > maxH
        ? `At most ${maxW} × ${maxH} m (${MAX_SCALE}× the built size).`
        : null;
  const area = sizeError ? null : round2(w * h);
  const sizeChanged = !sizeError && (round2(w) !== live.width || round2(h) !== live.height);

  const perSqmValue = Number(perSqm);
  const fixedValue = Number(price);
  const priceError =
    pricingModel === "FIXED"
      ? !Number.isFinite(fixedValue) || fixedValue < 0
        ? "Enter a price of 0 or more."
        : null
      : !Number.isFinite(perSqmValue) || perSqmValue < 0
        ? "Enter a price per m² of 0 or more."
        : null;
  const total = pricingModel === "FIXED" ? fixedValue : area !== null ? round2(perSqmValue * area) : null;
  const priceChanged =
    !priceError &&
    (pricingModel !== live.pricingModel ||
      (pricingModel === "FIXED" ? round2(fixedValue) !== live.price : round2(perSqmValue) !== live.pricePerSquareMeter));
  const statusChanged = status !== live.status;
  const dirty = sizeChanged || priceChanged || statusChanged;

  // live preview in the 3D view while typing (valid sizes only); back to the saved size on close
  useEffect(() => {
    if (!sizeError) onPreview({ width: w, height: h });
  }, [w, h, sizeError, onPreview]);
  useEffect(() => () => onPreview(null), [onPreview]);

  const hallName = useMemo(() => hallById(spot.hallId)?.name ?? spot.hallId, [spot.hallId]);

  async function save() {
    if (sizeError || priceError) return;
    if (sizeChanged && held && !confirmHeld) {
      setError("This spot is reserved or booked. Tick the confirmation box to resize it anyway.");
      return;
    }
    setSaving(true);
    setError(null);
    setSaved(false);
    try {
      const base = `/api/spots/${encodeURIComponent(live.id)}`;
      // size first: a per-m² price is worked out from the new area
      if (sizeChanged) await patch(`${base}/dimensions`, { width: round2(w), height: round2(h), confirmBooked: held ? true : undefined });
      if (priceChanged)
        await patch(
          `${base}/price`,
          pricingModel === "FIXED" ? { pricingModel, price: round2(fixedValue) } : { pricingModel, pricePerSquareMeter: round2(perSqmValue) },
        );
      if (statusChanged && (status === "AVAILABLE" || status === "UNAVAILABLE")) await patch(`${base}/status`, { status });
      setSaved(true);
      setConfirmHeld(false);
      onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  }

  function reset() {
    setWidth(String(live.width));
    setHeight(String(live.height));
    setPricingModel(live.pricingModel);
    setPrice(String(live.price));
    setPerSqm(String(live.pricePerSquareMeter ?? round2(live.price / live.area)));
    setStatus(live.status);
    setError(null);
  }

  const input =
    "w-full rounded-lg border border-white/15 bg-white/5 px-3 py-2 text-sm tabular-nums outline-none transition focus:border-sky-400 focus:ring-2 focus:ring-sky-400/30";

  return (
    <div className="flex min-h-0 flex-col overflow-hidden rounded-2xl border border-sky-400/30 bg-[#0b0d14]/95 text-white shadow-2xl backdrop-blur-xl">
      <div className="flex items-start gap-3 border-b border-white/10 px-4 py-3">
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.18em] text-sky-300">
            <ShieldCheck className="h-3.5 w-3.5" /> Admin · edit spot
          </p>
          <h2 className="mt-0.5 truncate text-base font-semibold" title={spot.name}>
            {spot.name}
          </h2>
          <p className="text-xs text-white/50">
            {hallName}
            {spot.zone ? ` · ${spot.zone.replace(/_/g, " ")}` : ""}
          </p>
        </div>
        <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${STATUS_BADGE[live.status]}`}>{live.status}</span>
        <button onClick={onClose} className="rounded-lg p-1.5 text-white/60 hover:bg-white/10" aria-label="Close">
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="space-y-5 overflow-y-auto px-4 py-4">
        {live.booking && (
          <p className="rounded-lg bg-white/5 px-3 py-2 text-xs text-white/70">
            {live.booking.status === "CONFIRMED" ? "Booked" : "Requested"} by{" "}
            <span className="font-semibold text-white">{live.booking.companyName}</span> · {live.booking.bookingReference}
          </p>
        )}

        <section className="space-y-2">
          <h3 className="flex items-center gap-1.5 text-sm font-semibold">
            <Ruler className="h-4 w-4 text-white/60" /> Size (metres)
          </h3>
          <div className="grid grid-cols-2 gap-2">
            <label className="space-y-1">
              <span className="text-xs text-white/60">Width</span>
              <input className={input} type="number" inputMode="decimal" step="0.1" min={MIN_SIZE} max={maxW} value={width} onChange={(e) => setWidth(e.target.value)} />
            </label>
            <label className="space-y-1">
              <span className="text-xs text-white/60">Height</span>
              <input className={input} type="number" inputMode="decimal" step="0.1" min={MIN_SIZE} max={maxH} value={height} onChange={(e) => setHeight(e.target.value)} />
            </label>
          </div>
          <p className="text-xs text-white/50">
            Area {area !== null ? `${area} m²` : "—"} · built size {live.baseWidth} × {live.baseHeight} m · the 3D view shows the new size as you type
          </p>
          {sizeError && <p className="text-xs text-rose-300">{sizeError}</p>}
          {sizeChanged && held && (
            <label className="flex items-start gap-2 rounded-lg bg-amber-400/10 px-3 py-2 text-xs text-amber-100">
              <input type="checkbox" className="mt-0.5" checked={confirmHeld} onChange={(e) => setConfirmHeld(e.target.checked)} />
              <span>Resize anyway. This spot is reserved or booked; the booking keeps the size and price it was agreed at, and the change goes in its history.</span>
            </label>
          )}
        </section>

        <section className="space-y-2">
          <h3 className="flex items-center gap-1.5 text-sm font-semibold">
            <Tag className="h-4 w-4 text-white/60" /> Price
          </h3>
          <div className="grid grid-cols-2 gap-1 rounded-lg bg-white/5 p-1 text-sm">
            {(["FIXED", "PER_SQM"] as const).map((m) => (
              <button
                key={m}
                onClick={() => setPricingModel(m)}
                className={`rounded-md px-2 py-1.5 transition ${pricingModel === m ? "bg-white text-black" : "text-white/70 hover:text-white"}`}
              >
                {m === "FIXED" ? "Fixed price" : "Per m²"}
              </button>
            ))}
          </div>
          {pricingModel === "FIXED" ? (
            <label className="block space-y-1">
              <span className="text-xs text-white/60">Price (SAR)</span>
              <input className={input} type="number" inputMode="decimal" min={0} step="100" value={price} onChange={(e) => setPrice(e.target.value)} />
            </label>
          ) : (
            <label className="block space-y-1">
              <span className="text-xs text-white/60">Price per m² (SAR)</span>
              <input className={input} type="number" inputMode="decimal" min={0} step="10" value={perSqm} onChange={(e) => setPerSqm(e.target.value)} />
            </label>
          )}
          <p className="text-xs text-white/60">
            Total: <span className="font-semibold text-white">{total !== null && !priceError ? sar(total) : "—"}</span>
            {pricingModel === "PER_SQM" && area !== null && !priceError ? ` (${area} m² × ${sar(perSqmValue)})` : ""}
          </p>
          {priceError && <p className="text-xs text-rose-300">{priceError}</p>}
        </section>

        <section className="space-y-2">
          <h3 className="text-sm font-semibold">Availability</h3>
          {held ? (
            <p className="text-xs text-white/60">
              Held by a booking. Confirm, reject or cancel the booking in the dashboard to change it.
            </p>
          ) : (
            <div className="grid grid-cols-2 gap-1 rounded-lg bg-white/5 p-1 text-sm">
              {(["AVAILABLE", "UNAVAILABLE"] as const).map((s) => (
                <button
                  key={s}
                  onClick={() => setStatus(s)}
                  className={`rounded-md px-2 py-1.5 transition ${status === s ? "bg-white text-black" : "text-white/70 hover:text-white"}`}
                >
                  {s === "AVAILABLE" ? "For sale" : "Not for sale"}
                </button>
              ))}
            </div>
          )}
        </section>

        {error && (
          <p className="rounded-lg bg-rose-500/10 px-3 py-2 text-xs text-rose-200" role="alert">
            {error}
          </p>
        )}
        {saved && !dirty && <p className="text-xs text-emerald-300">Saved.</p>}
      </div>

      <div className="flex gap-2 border-t border-white/10 px-4 py-3">
        <button onClick={reset} disabled={!dirty || saving} className="rounded-lg border border-white/15 px-3 py-2 text-sm hover:bg-white/5 disabled:opacity-40">
          Reset
        </button>
        <button
          onClick={() => void save()}
          disabled={!dirty || saving || Boolean(sizeError) || Boolean(priceError)}
          className="flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-sky-500 px-3 py-2 text-sm font-semibold hover:bg-sky-400 disabled:opacity-40"
        >
          <Save className="h-4 w-4" />
          {saving ? "Saving…" : "Save changes"}
        </button>
      </div>
    </div>
  );
}
