import { ok, route } from "@/server/http";
import { listHalls } from "@/server/services/dashboard";

export const dynamic = "force-dynamic";

/** GET /api/halls — halls with spot counts */
export const GET = route(async () => ok(await listHalls()));
