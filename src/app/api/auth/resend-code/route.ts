import { maskEmail, readPending, setPending } from "@/server/admin-gate";
import { ApiError, ok, rateLimit, route } from "@/server/http";
import { supabaseServer } from "@/server/supabase";

/** POST /api/auth/resend-code — send the admin a new code (only after a correct password). */
export const POST = route(async (request) => {
  rateLimit(request, "resend-code", 3, 60_000);
  const pending = await readPending();
  if (!pending) throw new ApiError(401, "code_expired", "Your sign-in timed out. Enter your email and password again.");
  const supabase = await supabaseServer();
  const { error } = await supabase.auth.signInWithOtp({ email: pending.email, options: { shouldCreateUser: false } });
  if (error) {
    throw new ApiError(
      error.status === 429 ? 429 : 502,
      "code_not_sent",
      error.status === 429 ? "A code was sent recently. Wait a minute and try again." : "Could not send the sign-in code. Try again.",
    );
  }
  await setPending(pending.uid, pending.email); // restart the 10-minute window
  return ok({ step: "code", sentTo: maskEmail(pending.email) });
});
