"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

/**
 * Admin overview (first version of the dashboard, phase 9 adds bookings / spots / companies /
 * analytics pages). Reads the admin API; the session and the email-code step are checked by
 * the server for every request.
 */

interface Overview {
  totalSpots: number;
  booked: number;
  available: number;
  reserved: number;
  unavailable: number;
  bookingPercentage: number;
  totalRevenue: number;
  remainingPotentialRevenue: number;
  pendingRequests: number;
}
interface HallRow {
  hallId: string;
  name: string;
  total: number;
  booked: number;
  reserved: number;
  available: number;
  bookingPercentage: number;
  revenue: number;
  potential: number;
}
interface BookingRow {
  id: string;
  bookingReference: string;
  status: "PENDING" | "CONFIRMED" | "CANCELLED" | "REJECTED";
  bookingDate: string;
  price: number;
  company: { companyName: string };
  spot: { name: string; hallName: string };
}

const sar = (n: number) => `${n.toLocaleString("en-US", { maximumFractionDigits: 2 })} SAR`;

const STATUS_STYLES: Record<BookingRow["status"], string> = {
  PENDING: "bg-amber-400/15 text-amber-200",
  CONFIRMED: "bg-emerald-400/15 text-emerald-200",
  CANCELLED: "bg-white/10 text-white/60",
  REJECTED: "bg-rose-400/15 text-rose-200",
};

async function get<T>(url: string): Promise<T> {
  const res = await fetch(url, { cache: "no-store" });
  if (res.status === 401 || res.status === 403) {
    window.location.assign("/login?next=/admin");
    throw new Error("Please sign in again.");
  }
  const json = (await res.json()) as { data?: T; error?: { message: string } };
  if (!res.ok || json.data === undefined) throw new Error(json.error?.message ?? "Could not load the dashboard.");
  return json.data;
}

export function AdminDashboard() {
  const [overview, setOverview] = useState<Overview | null>(null);
  const [halls, setHalls] = useState<HallRow[]>([]);
  const [bookings, setBookings] = useState<BookingRow[]>([]);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [o, h, b] = await Promise.all([
        get<Overview>("/api/dashboard/overview"),
        get<HallRow[]>("/api/dashboard/hall-statistics"),
        get<BookingRow[]>("/api/dashboard/recent-bookings?limit=10"),
      ]);
      setOverview(o);
      setHalls(h);
      setBookings(b);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- initial data fetch
    void load();
  }, [load]);

  async function logout() {
    await fetch("/api/auth/logout", { method: "POST" });
    window.location.assign("/login");
  }

  const kpis: [string, string][] = overview
    ? [
        ["Total spots", String(overview.totalSpots)],
        ["Booked", String(overview.booked)],
        ["Reserved", String(overview.reserved)],
        ["Available", String(overview.available)],
        ["Booked %", `${overview.bookingPercentage}%`],
        ["Revenue", sar(overview.totalRevenue)],
        ["Potential revenue", sar(overview.remainingPotentialRevenue)],
        ["Pending requests", String(overview.pendingRequests)],
      ]
    : [];

  return (
    <div className="min-h-screen bg-[#05060a] px-4 py-8 text-white md:px-10">
      <header className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-sky-300">Sela admin</p>
          <h1 className="text-2xl font-semibold">Overview</h1>
        </div>
        <div className="flex gap-2">
          <Link href="/" className="rounded-lg border border-white/15 px-3 py-2 text-sm hover:bg-white/5">
            Back to venue
          </Link>
          <button onClick={() => void load()} className="rounded-lg border border-white/15 px-3 py-2 text-sm hover:bg-white/5">
            Refresh
          </button>
          <button onClick={() => void logout()} className="rounded-lg bg-white/10 px-3 py-2 text-sm hover:bg-white/15">
            Log out
          </button>
        </div>
      </header>

      <main className="mx-auto mt-8 max-w-6xl space-y-8">
        {error && <p className="rounded-lg bg-rose-500/10 px-4 py-3 text-sm text-rose-200" role="alert">{error}</p>}
        {!overview && !error && <p className="text-sm text-white/60">Loading…</p>}

        {overview && (
          <section className="grid grid-cols-2 gap-3 md:grid-cols-4">
            {kpis.map(([label, value]) => (
              <div key={label} className="rounded-xl border border-white/10 bg-white/[0.03] p-4">
                <p className="text-xs text-white/60">{label}</p>
                <p className="mt-1 text-xl font-semibold tabular-nums">{value}</p>
              </div>
            ))}
          </section>
        )}

        {halls.length > 0 && (
          <section>
            <h2 className="mb-3 text-lg font-semibold">Halls</h2>
            <div className="overflow-x-auto rounded-xl border border-white/10">
              <table className="w-full text-left text-sm">
                <thead className="bg-white/5 text-white/60">
                  <tr>
                    {["Hall", "Spots", "Booked", "Reserved", "Available", "Booked %", "Revenue", "Potential"].map((h) => (
                      <th key={h} className="px-4 py-2.5 font-medium">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="tabular-nums">
                  {halls.map((h) => (
                    <tr key={h.hallId} className="border-t border-white/10">
                      <td className="px-4 py-2.5 font-medium">{h.name}</td>
                      <td className="px-4 py-2.5">{h.total}</td>
                      <td className="px-4 py-2.5">{h.booked}</td>
                      <td className="px-4 py-2.5">{h.reserved}</td>
                      <td className="px-4 py-2.5">{h.available}</td>
                      <td className="px-4 py-2.5">{h.bookingPercentage}%</td>
                      <td className="px-4 py-2.5">{sar(h.revenue)}</td>
                      <td className="px-4 py-2.5">{sar(h.potential)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {overview && (
          <section>
            <h2 className="mb-3 text-lg font-semibold">Recent bookings</h2>
            {bookings.length === 0 ? (
              <p className="rounded-xl border border-white/10 px-4 py-6 text-sm text-white/60">No bookings yet.</p>
            ) : (
              <div className="overflow-x-auto rounded-xl border border-white/10">
                <table className="w-full text-left text-sm">
                  <thead className="bg-white/5 text-white/60">
                    <tr>
                      {["Reference", "Company", "Spot", "Hall", "Price", "Status", "Date"].map((h) => (
                        <th key={h} className="px-4 py-2.5 font-medium">{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {bookings.map((b) => (
                      <tr key={b.id} className="border-t border-white/10">
                        <td className="px-4 py-2.5 font-mono text-xs">{b.bookingReference}</td>
                        <td className="px-4 py-2.5">{b.company.companyName}</td>
                        <td className="px-4 py-2.5">{b.spot.name}</td>
                        <td className="px-4 py-2.5">{b.spot.hallName}</td>
                        <td className="px-4 py-2.5 tabular-nums">{sar(b.price)}</td>
                        <td className="px-4 py-2.5">
                          <span className={`rounded-full px-2 py-0.5 text-xs ${STATUS_STYLES[b.status]}`}>{b.status}</span>
                        </td>
                        <td className="px-4 py-2.5 text-white/60">{new Date(b.bookingDate).toLocaleDateString()}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )}
      </main>
    </div>
  );
}
