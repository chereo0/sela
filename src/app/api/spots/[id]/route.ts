import { currentUser, requireAdmin } from "@/server/auth";
import { body, ok, route } from "@/server/http";
import { getSpot, patchSpot, SpotPatch } from "@/server/services/spots";

type Ctx = { params: Promise<{ id: string }> };

/** GET /api/spots/:id (database id or 3D catalog id) */
export const GET = route<Ctx>(async (_req, { params }) => {
  const user = await currentUser();
  return ok(await getSpot((await params).id, user?.role === "ADMIN"));
});

/** PATCH /api/spots/:id — name / zone (admin) */
export const PATCH = route<Ctx>(async (request, { params }) => {
  const user = await requireAdmin();
  return ok(await patchSpot((await params).id, await body(request, SpotPatch), user));
});
