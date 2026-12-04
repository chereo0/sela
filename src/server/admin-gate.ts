import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { ApiError } from "./http";

/**
 * Two-step admin sign-in (password, then a code sent by email).
 *
 * Supabase alone can't enforce "password AND email code": anyone could sign in to Supabase
 * directly with only one of them. So admin power needs a pass that only our own routes issue:
 *  1. POST /api/auth/login checks the password, emails a code and sets a short-lived PENDING cookie.
 *  2. POST /api/auth/verify needs that PENDING cookie AND the right code; it sets the ADMIN cookie,
 *     bound to the user and to that Supabase session.
 * requireAdmin() accepts an admin only with a valid ADMIN cookie for the current session.
 * Both cookies are HMAC-signed with ADMIN_SESSION_SECRET, so they can't be forged or moved.
 */

const PENDING = "sela_admin_pending";
const PASS = "sela_admin";
const PENDING_TTL = 10 * 60; // seconds to enter the code
const PASS_TTL = 12 * 60 * 60; // admin pass lifetime

function secret(): string {
  const value = process.env.ADMIN_SESSION_SECRET;
  if (!value || value.length < 32) throw new ApiError(503, "not_configured", "Admin sign-in is not set up yet.");
  return value;
}

function sign(payload: object): string {
  const data = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const mac = createHmac("sha256", secret()).update(data).digest("base64url");
  return `${data}.${mac}`;
}

function unsign<T>(token: string | undefined): T | null {
  if (!token) return null;
  const [data, mac] = token.split(".");
  if (!data || !mac) return null;
  const expected = createHmac("sha256", secret()).update(data).digest();
  const given = Buffer.from(mac, "base64url");
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  try {
    const payload = JSON.parse(Buffer.from(data, "base64url").toString()) as T & { exp: number };
    return payload.exp > Date.now() / 1000 ? payload : null;
  } catch {
    return null;
  }
}

const cookieOptions = (maxAge: number) => ({
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "lax" as const,
  path: "/",
  maxAge,
});

interface Pending {
  uid: string;
  email: string;
  exp: number;
}
interface Pass {
  uid: string;
  sid: string;
  exp: number;
}

export async function setPending(uid: string, email: string) {
  const exp = Math.floor(Date.now() / 1000) + PENDING_TTL;
  (await cookies()).set(PENDING, sign({ uid, email, exp } satisfies Pending), cookieOptions(PENDING_TTL));
}

export async function readPending(): Promise<Pending | null> {
  return unsign<Pending>((await cookies()).get(PENDING)?.value);
}

export async function grantAdminPass(uid: string, sid: string) {
  const store = await cookies();
  const exp = Math.floor(Date.now() / 1000) + PASS_TTL;
  store.set(PASS, sign({ uid, sid, exp } satisfies Pass), cookieOptions(PASS_TTL));
  store.delete(PENDING);
}

/** True when this request carries an admin pass for exactly this user and Supabase session. */
export async function hasAdminPass(uid: string, sid: string | undefined): Promise<boolean> {
  if (!sid || !process.env.ADMIN_SESSION_SECRET) return false;
  const pass = unsign<Pass>((await cookies()).get(PASS)?.value);
  return Boolean(pass && pass.uid === uid && pass.sid === sid);
}

export async function clearAdminCookies() {
  const store = await cookies();
  store.delete(PENDING);
  store.delete(PASS);
}

/** session_id claim of a Supabase access token (the token itself must already be verified). */
export function sessionIdOf(accessToken: string | undefined): string | undefined {
  try {
    const claims = JSON.parse(Buffer.from(accessToken!.split(".")[1], "base64url").toString());
    return typeof claims.session_id === "string" ? claims.session_id : undefined;
  } catch {
    return undefined;
  }
}

/** "abdel…@gmail.com" style, to show where the code went without echoing the full address. */
export function maskEmail(email: string): string {
  const [name, domain] = email.split("@");
  return `${name.slice(0, Math.min(3, name.length))}…@${domain}`;
}
