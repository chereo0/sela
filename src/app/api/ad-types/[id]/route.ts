import { updateAdTypePrice } from "@/lib/db";

// NOTE: draft — no auth yet. Protect admin endpoints before going live.
export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const body = (await request.json().catch(() => null)) as { pricePerDay?: unknown } | null;
  const price = Number(body?.pricePerDay);
  if (!Number.isFinite(price) || price < 0) {
    return Response.json({ error: "Invalid price." }, { status: 400 });
  }
  const type = await updateAdTypePrice(id, Math.round(price));
  if (!type) return Response.json({ error: "Ad type not found." }, { status: 404 });
  return Response.json({ adType: type });
}
