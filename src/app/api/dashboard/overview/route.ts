import { requireAdmin } from "@/server/auth";
import { ok, route } from "@/server/http";
import { overview } from "@/server/services/dashboard";

export const dynamic = "force-dynamic";

/** GET /api/dashboard/overview — KPI cards (admin) */
export const GET = route(async () => {
  await requireAdmin();
  return ok(await overview());
});
