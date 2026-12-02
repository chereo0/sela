import { z } from "zod";
import { requireAdmin } from "@/server/auth";
import { ok, query, route } from "@/server/http";
import { recentBookings } from "@/server/services/dashboard";

export const dynamic = "force-dynamic";

/** GET /api/dashboard/recent-bookings?limit=10 (admin) */
export const GET = route(async (request) => {
  await requireAdmin();
  const { limit } = query(request, z.object({ limit: z.coerce.number().int().min(1).max(50).default(10) }));
  return ok(await recentBookings(limit));
});
