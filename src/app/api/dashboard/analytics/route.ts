import { requireAdmin } from "@/server/auth";
import { ok, query, route } from "@/server/http";
import { analytics, RangeFilter } from "@/server/services/dashboard";

export const dynamic = "force-dynamic";

/** GET /api/dashboard/analytics?from=YYYY-MM-DD&to=YYYY-MM-DD (admin) */
export const GET = route(async (request) => {
  await requireAdmin();
  return ok(await analytics(query(request, RangeFilter)));
});
