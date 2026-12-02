import { requireUser } from "@/server/auth";
import { body, ok, route } from "@/server/http";
import { BookingPatch, getBooking, updateBooking } from "@/server/services/bookings";

type Ctx = { params: Promise<{ id: string }> };

/** GET /api/bookings/:id (id or reference) — with its full history */
export const GET = route<Ctx>(async (_req, { params }) => ok(await getBooking((await params).id, await requireUser())));

/** PATCH /api/bookings/:id — { status?, paymentStatus?, note? } (admin; clients may cancel their own pending request) */
export const PATCH = route<Ctx>(async (request, { params }) => {
  const user = await requireUser();
  return ok(await updateBooking((await params).id, await body(request, BookingPatch), user));
});
