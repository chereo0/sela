import { z } from "zod";
import { clearAdminCookies, maskEmail, setPending } from "@/server/admin-gate";
import { prisma } from "@/server/db";
import { ApiError, body, ok, rateLimit, route } from "@/server/http";
import { supabaseConfigured, supabaseServer } from "@/server/supabase";

const Login = z.object({ email: z.email().max(254), password: z.string().min(1).max(200) });

/**
 * POST /api/auth/login — email + password.
 * Clients: signed in straight away → { step: "done", user }.
 * Admins: no session yet; a 6-digit code goes to their email → { step: "code", sentTo }.
 *         They finish with POST /api/auth/verify.
 */
export const POST = route(async (request) => {
  rateLimit(request, "login", 10, 60_000);
  if (!supabaseConfigured()) throw new ApiError(503, "not_configured", "Sign-in is not set up yet.");
  const { email: rawEmail, password } = await body(request, Login);
  const email = rawEmail.toLowerCase();
  const supabase = await supabaseServer();
  await clearAdminCookies();

  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error || !data.user) throw new ApiError(401, "invalid_credentials", "Wrong email or password.");
  const user = await prisma.user.upsert({
    where: { id: data.user.id },
    create: { id: data.user.id, email, name: String(data.user.user_metadata?.name ?? email.split("@")[0]) },
    update: {},
  });

  if (user.role !== "ADMIN") {
    return ok({ step: "done", user: { id: user.id, email: user.email, name: user.name, role: user.role } });
  }

  // admin: password is right, but no session until the emailed code is entered
  await supabase.auth.signOut({ scope: "local" });
  const sent = await supabase.auth.signInWithOtp({ email, options: { shouldCreateUser: false } });
  if (sent.error) {
    console.warn("[auth] admin code email failed", sent.error.status, sent.error.message);
    throw new ApiError(
      sent.error.status === 429 ? 429 : 502,
      "code_not_sent",
      sent.error.status === 429 ? "A code was sent recently. Wait a minute and try again." : "Could not send the sign-in code. Try again.",
    );
  }
  await setPending(user.id, email);
  return ok({ step: "code", sentTo: maskEmail(email) });
});
