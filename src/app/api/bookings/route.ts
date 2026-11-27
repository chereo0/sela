import { createBooking, getBookings } from "@/lib/db";
import type { BookingInput } from "@/lib/types";

export const dynamic = "force-dynamic";

// NOTE: draft — listing bookings has no auth yet. Protect before going live.
export async function GET() {
  return Response.json({ bookings: await getBookings() });
}

const FIELDS: (keyof BookingInput)[] = ["spotId", "name", "company", "email", "phone", "startDate", "endDate", "notes"];
const REQUIRED: (keyof BookingInput)[] = ["spotId", "name", "email", "phone", "startDate", "endDate"];

export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) return Response.json({ error: "Invalid request." }, { status: 400 });

  const input = {} as BookingInput;
  for (const key of FIELDS) {
    const value = body[key];
    input[key] = typeof value === "string" ? value.trim().slice(0, 1000) : "";
  }
  const missing = REQUIRED.filter((key) => !input[key]);
  if (missing.length) {
    return Response.json({ error: `Please fill in: ${missing.join(", ")}` }, { status: 400 });
  }
  if (!/^\S+@\S+\.\S+$/.test(input.email)) {
    return Response.json({ error: "Please enter a valid email." }, { status: 400 });
  }

  const result = await createBooking(input);
  if (!result.ok) return Response.json({ error: result.error }, { status: result.status });
  return Response.json({ booking: result.booking }, { status: 201 });
}
