import { currentUser } from "@/server/auth";
import { ok, route } from "@/server/http";

/** GET /api/auth/me — the signed-in user (null when signed out). */
export const GET = route(async () => ok(await currentUser()));
