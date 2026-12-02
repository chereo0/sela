import { requireAdmin } from "@/server/auth";
import { body, ok, rateLimit, route } from "@/server/http";
import { DimensionsInput, setDimensions } from "@/server/services/spots";

/** PATCH /api/spots/:id/dimensions — { width, height, depth?, confirmBooked? } in metres (admin) */
export const PATCH = route<{ params: Promise<{ id: string }> }>(async (request, { params }) => {
  rateLimit(request, "admin-write", 120, 60_000);
  const user = await requireAdmin();
  return ok(await setDimensions((await params).id, await body(request, DimensionsInput), user));
});
