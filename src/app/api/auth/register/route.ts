import { z } from "zod";
import { prisma } from "@/server/db";
import { ApiError, body, ok, rateLimit, route } from "@/server/http";
import { supabaseConfigured, supabaseServer } from "@/server/supabase";

const Register = z.object({
  name: z.string().trim().min(2).max(120),
  email: z.email().max(254),
  password: z.string().min(10, "Use at least 10 characters.").max(200),
});

/** POST /api/auth/register — client accounts only (admins are created by the seed). */
export const POST = route(async (request) => {
  rateLimit(request, "register", 5, 60_000);
  if (!supabaseConfigured()) throw new ApiError(503, "not_configured", "Sign-up is not set up yet.");
  const { name, email, password } = await body(request, Register);
  const supabase = await supabaseServer();
  const { data, error } = await supabase.auth.signUp({ email: email.toLowerCase(), password, options: { data: { name } } });
  if (error || !data.user) throw new ApiError(400, "signup_failed", error?.message ?? "Could not create the account.");
  await prisma.user.upsert({
    where: { id: data.user.id },
    create: { id: data.user.id, email: email.toLowerCase(), name, role: "CLIENT" },
    update: {},
  });
  // with email confirmation on, there is no session until the link is clicked
  return ok({ needsConfirmation: !data.session }, { status: 201 });
});
