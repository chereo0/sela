import { clearAdminCookies } from "@/server/admin-gate";
import { ok, route } from "@/server/http";
import { supabaseConfigured, supabaseServer } from "@/server/supabase";

/** POST /api/auth/logout */
export const POST = route(async () => {
  if (supabaseConfigured()) await (await supabaseServer()).auth.signOut();
  await clearAdminCookies();
  return ok({ signedOut: true });
});
