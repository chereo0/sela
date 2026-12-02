import { requireAdmin } from "@/server/auth";
import { body, ok, route } from "@/server/http";
import { CompanyPatch, getCompany, updateCompany } from "@/server/services/companies";

type Ctx = { params: Promise<{ id: string }> };

/** GET /api/companies/:id — with booking history (admin) */
export const GET = route<Ctx>(async (_req, { params }) => {
  await requireAdmin();
  return ok(await getCompany((await params).id));
});

/** PATCH /api/companies/:id (admin) */
export const PATCH = route<Ctx>(async (request, { params }) => {
  const user = await requireAdmin();
  return ok(await updateCompany((await params).id, await body(request, CompanyPatch), user));
});
