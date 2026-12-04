import { z } from "zod";
import { grantAdminPass, readPending, sessionIdOf } from "@/server/admin-gate";
import { audit } from "@/server/audit";
import { prisma } from "@/server/db";
import { ApiError, body, ok, rateLimit, route } from "@/server/http";
import { supabaseServer } from "@/server/supabase";

const Verify = z.object({ code: z.string().trim().regex(/^\d{6,10}$/, "Enter the code from the email.") });

/**
 * POST /api/auth/verify — second admin step: the code from the email.
 * Needs the pending cookie from a correct password (POST /api/auth/login) in this browser.
 */
export const POST = route(async (request) => {
  rateLimit(request, "verify", 5, 60_000);
  const pending = await readPending();
  if (!pending) throw new ApiError(401, "code_expired", "Your sign-in timed out. Enter your email and password again.");
  const { code } = await body(request, Verify);

  const supabase = await supabaseServer();
  const { data, error } = await supabase.auth.verifyOtp({ email: pending.email, token: code, type: "email" });
  const sid = sessionIdOf(data.session?.access_token);
  if (error || !data.user || data.user.id !== pending.uid || !sid) {
    if (data.session) await supabase.auth.signOut({ scope: "local" });
    throw new ApiError(401, "invalid_code", "That code is wrong or has expired.");
  }

  const user = await prisma.user.findUniqueOrThrow({ where: { id: data.user.id } });
  if (user.role !== "ADMIN") {
    await supabase.auth.signOut({ scope: "local" });
    throw new ApiError(403, "forbidden", "You don't have permission to do this.");
  }
  await grantAdminPass(user.id, sid);
  await audit(prisma, user.id, "admin.sign_in", "User", user.id, {});
  return ok({ step: "done", user: { id: user.id, email: user.email, name: user.name, role: user.role } });
});
