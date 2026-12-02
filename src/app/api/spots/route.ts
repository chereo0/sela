import { currentUser } from "@/server/auth";
import { ok, query, route } from "@/server/http";
import { listSpots, SpotFilter } from "@/server/services/spots";

export const dynamic = "force-dynamic";

/** GET /api/spots — every spot with live size, price and status (admins also get who holds it). */
export const GET = route(async (request) => {
  const user = await currentUser();
  return ok(await listSpots(query(request, SpotFilter), user?.role === "ADMIN"));
});
