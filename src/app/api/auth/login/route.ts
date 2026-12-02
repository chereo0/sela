import { z } from "zod";
import { prisma } from "@/server/db";
import { ApiError, body, ok, rateLimit, route } from "@/server/http";
import { supabaseConfigured, supabaseServer } from "@/server/supabase";

const Login = z.object({ email: z.email().max(254), password: z.string().min(1).max(200) });

/** POST /api/auth/login — email + password; sets the session cookie. */
export const POST = route(async (request) => {
  rateLimit(request, "login", 10, 60_000);
  if (!supabaseConfigured()) throw new ApiError(503, "not_configured", "Sign-in is not set up yet.");
  const { email, password } = await body(request, Login);
  const supabase = await supabaseServer();
  const { data, error } = await supabase.auth.signInWithPassword({ email: email.toLowerCase(), password });
  if (error || !data.user) throw new ApiError(401, "invalid_credentials", "Wrong email or password.");
  const user = await prisma.user.upsert({
    where: { id: data.user.id },
    create: { id: data.user.id, email: email.toLowerCase(), name: String(data.user.user_metadata?.name ?? email.split("@")[0]) },
    update: {},
  });
  return ok({ id: user.id, email: user.email, name: user.name, role: user.role });
});
