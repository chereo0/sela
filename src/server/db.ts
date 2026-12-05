import "server-only";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";

/**
 * One Prisma client per server instance (reused across hot reloads in dev).
 * DATABASE_URL is Supabase's pooled connection; keep the per-instance pool small on serverless.
 */
function create() {
  // a value pasted with its .env quotes kept (as Vercel's env import does) still has to work:
  // with a leading quote the URL can't be parsed and pg falls back to a host called "base"
  const url = process.env.DATABASE_URL?.trim().replace(/^["']+/, "").replace(/["']+$/, "");
  if (!url) throw new Error("DATABASE_URL is not set — copy .env.example to .env.local and fill it in.");
  if (!/^postgres(ql)?:\/\//i.test(url)) {
    // only the first characters (the scheme part), never the password
    throw new Error(`DATABASE_URL must start with postgresql:// — it starts with "${url.slice(0, 14)}…" (${url.length} chars)`);
  }
  return new PrismaClient({ adapter: new PrismaPg({ connectionString: url, max: 5 }) });
}

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

function client(): PrismaClient {
  if (!globalForPrisma.prisma) globalForPrisma.prisma = create();
  return globalForPrisma.prisma;
}

/**
 * Connected on first use, not when this file is imported: `next build` imports every route to
 * collect its config, and a build (e.g. on Vercel) must not fail just because the database
 * settings aren't there. A request that needs the database still fails clearly without them.
 */
export const prisma = new Proxy({} as PrismaClient, {
  get(_target, prop) {
    const c = client();
    const value = Reflect.get(c, prop, c);
    return typeof value === "function" ? value.bind(c) : value;
  },
});
