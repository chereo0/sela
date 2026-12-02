import "server-only";
import { z } from "zod";
import { Prisma } from "@/generated/prisma/client";
import { prisma } from "../db";
import { bookingView, num } from "../serialize";

const isoDate = z.iso.date();
export const RangeFilter = z.object({ from: isoDate.optional(), to: isoDate.optional() });

const toNum = (v: unknown) => (v === null || v === undefined ? 0 : Number(v));

/** KPI cards — every number is a database aggregate. */
export async function overview() {
  const [byStatus, revenue, potential] = await Promise.all([
    prisma.spot.groupBy({ by: ["status"], _count: { _all: true } }),
    prisma.booking.aggregate({ where: { status: "CONFIRMED" }, _sum: { priceSnapshot: true } }),
    prisma.spot.aggregate({ where: { status: "AVAILABLE" }, _sum: { price: true } }),
  ]);
  const count = (s: string) => byStatus.find((r) => r.status === s)?._count._all ?? 0;
  const total = byStatus.reduce((n, r) => n + r._count._all, 0);
  const booked = count("BOOKED");
  const pending = await prisma.booking.count({ where: { status: "PENDING" } });
  return {
    totalSpots: total,
    booked,
    available: count("AVAILABLE"),
    reserved: count("RESERVED"),
    unavailable: count("UNAVAILABLE"),
    bookingPercentage: total ? Math.round((booked / total) * 10_000) / 100 : 0,
    totalRevenue: num(revenue._sum.priceSnapshot) ?? 0,
    remainingPotentialRevenue: num(potential._sum.price) ?? 0,
    pendingRequests: pending,
  };
}

/** Per-hall spot counts, booking % and revenue. */
export async function hallStatistics() {
  const rows = await prisma.$queryRaw<
    { hallId: string; name: string; total: bigint; booked: bigint; reserved: bigint; available: bigint; revenue: Prisma.Decimal | null; potential: Prisma.Decimal | null }[]
  >`
    SELECT h.id AS "hallId", h.name,
      COUNT(s.id) AS total,
      COUNT(s.id) FILTER (WHERE s.status = 'BOOKED') AS booked,
      COUNT(s.id) FILTER (WHERE s.status = 'RESERVED') AS reserved,
      COUNT(s.id) FILTER (WHERE s.status = 'AVAILABLE') AS available,
      (SELECT SUM(b."priceSnapshot") FROM "Booking" b JOIN "Spot" s2 ON s2.id = b."spotId" WHERE s2."hallId" = h.id AND b.status = 'CONFIRMED') AS revenue,
      SUM(s.price) FILTER (WHERE s.status = 'AVAILABLE') AS potential
    FROM "Hall" h LEFT JOIN "Spot" s ON s."hallId" = h.id
    GROUP BY h.id, h.name ORDER BY h.id`;
  return rows.map((r) => {
    const total = toNum(r.total);
    const booked = toNum(r.booked);
    return {
      hallId: r.hallId,
      name: r.name,
      total,
      booked,
      reserved: toNum(r.reserved),
      available: toNum(r.available),
      bookingPercentage: total ? Math.round((booked / total) * 10_000) / 100 : 0,
      revenue: toNum(r.revenue),
      potential: toNum(r.potential),
    };
  });
}

/** Charts: trend over time, distribution by zone, most popular areas. Optional date range. */
export async function analytics(range: z.infer<typeof RangeFilter>) {
  const from = range.from ? new Date(range.from) : new Date(Date.now() - 90 * 86_400_000);
  const to = range.to ? new Date(new Date(range.to).getTime() + 86_400_000) : new Date(Date.now() + 86_400_000);

  const [trend, zones, popular, halls] = await Promise.all([
    prisma.$queryRaw<{ day: Date; bookings: bigint; confirmed: bigint; value: Prisma.Decimal | null }[]>`
      SELECT date_trunc('day', "bookingDate") AS day,
        COUNT(*) AS bookings,
        COUNT(*) FILTER (WHERE status = 'CONFIRMED') AS confirmed,
        SUM("priceSnapshot") FILTER (WHERE status = 'CONFIRMED') AS value
      FROM "Booking" WHERE "bookingDate" >= ${from} AND "bookingDate" < ${to}
      GROUP BY 1 ORDER BY 1`,
    prisma.$queryRaw<{ zone: string | null; total: bigint; booked: bigint; reserved: bigint }[]>`
      SELECT COALESCE(zone, 'unzoned') AS zone, COUNT(*) AS total,
        COUNT(*) FILTER (WHERE status = 'BOOKED') AS booked,
        COUNT(*) FILTER (WHERE status = 'RESERVED') AS reserved
      FROM "Spot" GROUP BY 1 ORDER BY 2 DESC`,
    prisma.$queryRaw<{ hallId: string; zone: string | null; requests: bigint }[]>`
      SELECT s."hallId", COALESCE(s.zone, 'unzoned') AS zone, COUNT(b.id) AS requests
      FROM "Booking" b JOIN "Spot" s ON s.id = b."spotId"
      WHERE b."bookingDate" >= ${from} AND b."bookingDate" < ${to}
      GROUP BY 1, 2 ORDER BY 3 DESC LIMIT 8`,
    hallStatistics(),
  ]);
  return {
    range: { from: from.toISOString().slice(0, 10), to: new Date(to.getTime() - 86_400_000).toISOString().slice(0, 10) },
    trend: trend.map((t) => ({ day: t.day.toISOString().slice(0, 10), bookings: toNum(t.bookings), confirmed: toNum(t.confirmed), value: toNum(t.value) })),
    zones: zones.map((z) => ({ zone: z.zone ?? "unzoned", total: toNum(z.total), booked: toNum(z.booked), reserved: toNum(z.reserved) })),
    popularAreas: popular.map((p) => ({ hallId: p.hallId, zone: p.zone ?? "unzoned", requests: toNum(p.requests) })),
    halls,
  };
}

export async function recentBookings(limit = 10) {
  const rows = await prisma.booking.findMany({
    orderBy: { bookingDate: "desc" },
    take: limit,
    include: { company: true, spot: { include: { hall: true } }, payments: { orderBy: { createdAt: "desc" }, take: 1 } },
  });
  return rows.map(bookingView);
}

export async function listHalls() {
  return hallStatistics();
}
