import { requireAdmin } from "@/server/auth";
import { body, ok, rateLimit, route } from "@/server/http";
import { PriceInput, setPrice } from "@/server/services/spots";

/** PATCH /api/spots/:id/price — { pricingModel: "FIXED", price } | { pricingModel: "PER_SQM", pricePerSquareMeter } (admin) */
export const PATCH = route<{ params: Promise<{ id: string }> }>(async (request, { params }) => {
  rateLimit(request, "admin-write", 120, 60_000);
  const user = await requireAdmin();
  return ok(await setPrice((await params).id, await body(request, PriceInput), user));
});
