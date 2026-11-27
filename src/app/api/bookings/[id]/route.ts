import { updateBookingStatus } from "@/lib/db";
import type { BookingStatus } from "@/lib/types";

const STATUSES: BookingStatus[] = ["pending", "approved", "rejected"];

// NOTE: draft — no auth yet. Protect admin endpoints before going live.
export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const body = (await request.json().catch(() => null)) as { status?: unknown } | null;
  const status = body?.status as BookingStatus;
  if (!STATUSES.includes(status)) {
    return Response.json({ error: "Invalid status." }, { status: 400 });
  }
  const booking = await updateBookingStatus(id, status);
  if (!booking) return Response.json({ error: "Booking not found." }, { status: 404 });
  return Response.json({ booking });
}
