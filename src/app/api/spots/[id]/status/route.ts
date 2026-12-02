import { requireAdmin } from "@/server/auth";
import { body, ok, rateLimit, route } from "@/server/http";
import { setStatus, StatusInput } from "@/server/services/spots";

/** PATCH /api/spots/:id/status — AVAILABLE | RESERVED | UNAVAILABLE (admin; BOOKED comes from confirming a booking) */
export const PATCH = route<{ params: Promise<{ id: string }> }>(async (request, { params }) => {
  rateLimit(request, "admin-write", 120, 60_000);
  const user = await requireAdmin();
  const { status } = await body(request, StatusInput);
  return ok(await setStatus((await params).id, status, user));
});
