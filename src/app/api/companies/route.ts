import { requireAdmin } from "@/server/auth";
import { body, ok, query, route } from "@/server/http";
import { CompanyInput } from "@/server/services/bookings";
import { CompanyFilter, createCompany, listCompanies } from "@/server/services/companies";

export const dynamic = "force-dynamic";

/** GET /api/companies?q=&page= (admin) */
export const GET = route(async (request) => {
  await requireAdmin();
  return ok(await listCompanies(query(request, CompanyFilter)));
});

/** POST /api/companies (admin) */
export const POST = route(async (request) => {
  const user = await requireAdmin();
  return ok(await createCompany(await body(request, CompanyInput), user), { status: 201 });
});
