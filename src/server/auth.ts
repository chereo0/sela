import "server-only";
import { cache } from "react";
import type { Role } from "@/generated/prisma/client";
import { hasAdminPass } from "./admin-gate";
import { prisma } from "./db";
import { forbidden, unauthorized } from "./http";
import { supabaseConfigured, supabaseServer } from "./supabase";

export interface SessionUser {
  id: string;
  email: string;
  name: string;
  /** effective role: an admin account counts as ADMIN only after the email-code step (admin-gate.ts) */
  role: Role;
  /** an admin account that hasn't finished the email-code step for this session yet */
  needsAdminCode?: boolean;
}

/**
 * The signed-in user, or null. The session JWT is verified by Supabase (getUser contacts the
 * auth server, unlike getSession), and the role always comes from our own database.
 */
export const currentUser = cache(async (): Promise<SessionUser | null> => {
  if (!supabaseConfigured()) return null;
  const supabase = await supabaseServer();
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user?.email) return null;
  const { id, email, user_metadata } = data.user;
  // first request after sign-up: create the profile (always as a client — admins are made by the seed)
  const user = await prisma.user.upsert({
    where: { id },
    create: { id, email: email.toLowerCase(), name: String(user_metadata?.name ?? email.split("@")[0]), role: "CLIENT" },
    update: {},
  });
  if (user.role === "ADMIN") {
    // a Supabase session alone (password only, or code only) is not enough for admin power
    const { data: claims } = await supabase.auth.getClaims();
    const verified = await hasAdminPass(user.id, claims?.claims.session_id as string | undefined);
    if (!verified) return { id: user.id, email: user.email, name: user.name, role: "CLIENT", needsAdminCode: true };
  }
  return { id: user.id, email: user.email, name: user.name, role: user.role };
});

export async function requireUser(): Promise<SessionUser> {
  const user = await currentUser();
  if (!user) throw unauthorized();
  return user;
}

export async function requireAdmin(): Promise<SessionUser> {
  const user = await requireUser();
  if (user.role !== "ADMIN") throw forbidden();
  return user;
}
