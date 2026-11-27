"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { formatPrice } from "@/lib/config";
import type { AdSpot, AdType, Booking, BookingStatus } from "@/lib/types";

const STATUS_STYLES: Record<BookingStatus, string> = {
  pending: "bg-amber-400/15 text-amber-200",
  approved: "bg-emerald-400/15 text-emerald-200",
  rejected: "bg-rose-400/15 text-rose-200",
};

export function AdminDashboard() {
  const [adTypes, setAdTypes] = useState<AdType[]>([]);
  const [spots, setSpots] = useState<AdSpot[]>([]);
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [prices, setPrices] = useState<Record<string, string>>({});
  const [saved, setSaved] = useState<string | null>(null);

  const load = useCallback(async () => {
    const [venue, list] = await Promise.all([
      fetch("/api/spots", { cache: "no-store" }).then((r) => r.json() as Promise<{ adTypes: AdType[]; spots: AdSpot[] }>),
      fetch("/api/bookings", { cache: "no-store" }).then((r) => r.json() as Promise<{ bookings: Booking[] }>),
    ]);
    setAdTypes(venue.adTypes);
    setSpots(venue.spots);
    setBookings(list.bookings);
    setPrices(Object.fromEntries(venue.adTypes.map((t) => [t.id, String(t.pricePerDay)])));
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- initial data fetch
    void load();
  }, [load]);

  async function savePrice(id: string) {
    const res = await fetch(`/api/ad-types/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ pricePerDay: Number(prices[id]) }),
    });
    if (res.ok) {
      setSaved(id);
      setTimeout(() => setSaved(null), 1500);
      void load();
    }
  }

  async function setStatus(id: string, status: BookingStatus) {
    await fetch(`/api/bookings/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status }),
    });
    void load();
  }

  const revenue = bookings.filter((b) => b.status === "approved").reduce((sum, b) => sum + b.total, 0);

  return (
    <div className="min-h-screen bg-[#05060a] px-4 py-8 text-white md:px-10">
      <div className="mx-auto max-w-6xl">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.3em] text-white/40">Sela · Admin</p>
            <h1 className="mt-1 text-2xl font-semibold">Ad spaces & bookings</h1>
          </div>
          <Link href="/" className="rounded-xl border border-white/10 px-4 py-2 text-sm text-white/70 hover:bg-white/5 hover:text-white">
            ← Back to venue
          </Link>
        </div>

        <p className="mt-4 rounded-xl border border-amber-400/20 bg-amber-400/10 px-4 py-2.5 text-sm text-amber-100/80">
          Draft: this page has no login yet. Add authentication before putting the site online.
        </p>

        <div className="mt-6 grid gap-3 sm:grid-cols-3">
          <Stat label="Ad spaces" value={`${spots.filter((s) => s.status === "available").length} / ${spots.length} available`} />
          <Stat label="Pending requests" value={String(bookings.filter((b) => b.status === "pending").length)} />
          <Stat label="Approved revenue" value={formatPrice(revenue)} />
        </div>

        <section className="mt-8">
          <h2 className="mb-3 text-sm font-semibold uppercase tracking-widest text-white/50">Prices per day</h2>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {adTypes.map((type) => (
              <div key={type.id} className="rounded-xl border border-white/10 bg-white/[0.03] p-4">
                <p className="flex items-center gap-2 font-medium">
                  <span className="h-2.5 w-2.5 rounded-full" style={{ background: type.color }} />
                  {type.name}
                </p>
                <div className="mt-3 flex gap-2">
                  <input
                    type="number"
                    min={0}
                    value={prices[type.id] ?? ""}
                    onChange={(e) => setPrices((p) => ({ ...p, [type.id]: e.target.value }))}
                    className="input"
                  />
                  <button
                    onClick={() => savePrice(type.id)}
                    className="rounded-lg bg-white px-3 text-sm font-semibold text-black hover:bg-white/90"
                  >
                    {saved === type.id ? "Saved" : "Save"}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>

        <section className="mt-8">
          <h2 className="mb-3 text-sm font-semibold uppercase tracking-widest text-white/50">Booking requests</h2>
          <div className="overflow-x-auto rounded-xl border border-white/10">
            <table className="w-full min-w-[760px] text-left text-sm">
              <thead className="bg-white/5 text-xs uppercase tracking-wider text-white/45">
                <tr>
                  <th className="px-4 py-3">Request</th>
                  <th className="px-4 py-3">Spot</th>
                  <th className="px-4 py-3">Client</th>
                  <th className="px-4 py-3">Dates</th>
                  <th className="px-4 py-3">Total</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3" />
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {bookings.length === 0 && (
                  <tr>
                    <td colSpan={7} className="px-4 py-8 text-center text-white/40">
                      No booking requests yet.
                    </td>
                  </tr>
                )}
                {bookings.map((b) => (
                  <tr key={b.id}>
                    <td className="px-4 py-3 font-mono text-xs text-white/60">{b.id}</td>
                    <td className="px-4 py-3">{spots.find((s) => s.id === b.spotId)?.label ?? b.spotId}</td>
                    <td className="px-4 py-3">
                      <p>{b.name}</p>
                      <p className="text-xs text-white/45">
                        {[b.company, b.email, b.phone].filter(Boolean).join(" · ")}
                      </p>
                    </td>
                    <td className="px-4 py-3 text-white/70">
                      {b.startDate} → {b.endDate}
                      <span className="block text-xs text-white/40">{b.days} days</span>
                    </td>
                    <td className="px-4 py-3 font-medium">{formatPrice(b.total)}</td>
                    <td className="px-4 py-3">
                      <span className={`rounded-full px-2.5 py-1 text-xs capitalize ${STATUS_STYLES[b.status]}`}>{b.status}</span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      {b.status === "pending" && (
                        <div className="flex justify-end gap-2">
                          <button onClick={() => setStatus(b.id, "approved")} className="rounded-lg bg-emerald-400/20 px-3 py-1.5 text-xs text-emerald-100 hover:bg-emerald-400/30">
                            Approve
                          </button>
                          <button onClick={() => setStatus(b.id, "rejected")} className="rounded-lg bg-rose-400/15 px-3 py-1.5 text-xs text-rose-100 hover:bg-rose-400/25">
                            Reject
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-white/10 bg-white/[0.03] p-4">
      <p className="text-xs text-white/45">{label}</p>
      <p className="mt-1 text-xl font-semibold">{value}</p>
    </div>
  );
}
