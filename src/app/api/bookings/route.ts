import { requireUser } from "@/server/auth";
import { body, ok, query, rateLimit, route } from "@/server/http";
import { BookingCreate, BookingFilter, createBookings, listBookings } from "@/server/services/bookings";

export const dynamic = "force-dynamic";

/** GET /api/bookings — admins: all (search, filters, sort, pages); clients: their own */
export const GET = route(async (request) => {
  const user = await requireUser();
  return ok(await listBookings(query(request, BookingFilter), user));
});

/** POST /api/bookings — book the spots in the cart (signed in) */
export const POST = route(async (request) => {
  rateLimit(request, "booking", 10, 60_000);
  const user = await requireUser();
  return ok(await createBookings(await body(request, BookingCreate), user), { status: 201 });
});
