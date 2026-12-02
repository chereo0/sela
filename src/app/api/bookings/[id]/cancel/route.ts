import { z } from "zod";
import { requireUser } from "@/server/auth";
import { ok, route } from "@/server/http";
import { cancelBooking } from "@/server/services/bookings";

const Cancel = z.object({ note: z.string().trim().max(500).optional() });

/** POST /api/bookings/:id/cancel — { note? }. The record stays, with status CANCELLED. */
export const POST = route<{ params: Promise<{ id: string }> }>(async (request, { params }) => {
  const user = await requireUser();
  const { note } = Cancel.parse(await request.json().catch(() => ({})));
  return ok(await cancelBooking((await params).id, user, note));
});
