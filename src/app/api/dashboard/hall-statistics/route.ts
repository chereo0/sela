import { requireAdmin } from "@/server/auth";
import { ok, route } from "@/server/http";
import { hallStatistics } from "@/server/services/dashboard";

export const dynamic = "force-dynamic";

/** GET /api/dashboard/hall-statistics (admin) */
export const GET = route(async () => {
  await requireAdmin();
  return ok(await hallStatistics());
});
