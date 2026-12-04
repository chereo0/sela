/**
 * Seeds halls and every ad spot from the 3D venue catalog (src/lib/venue-catalog.ts), and the
 * first admin account. Safe to re-run: catalog fields (name, surfaces, position, model size) are
 * refreshed, but an admin's edits (size, price, pricing model, status) are kept.
 *
 *   npm run db:seed
 */
import { config } from "dotenv";
config({ path: ".env.local" });
config();

import { PrismaPg } from "@prisma/adapter-pg";
import { createClient } from "@supabase/supabase-js";
import { PrismaClient } from "../src/generated/prisma/client";
import { HALL_LIST } from "../src/lib/hall-list";
import { VENUE_SPOTS } from "../src/lib/venue-catalog";

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DIRECT_URL ?? process.env.DATABASE_URL! }) });

const round2 = (n: number) => Math.round(n * 100) / 100;

async function seedHalls() {
  for (const h of HALL_LIST) {
    await prisma.hall.upsert({
      where: { id: h.id },
      create: { id: h.id, name: h.name },
      update: { name: h.name },
    });
  }
  console.log(`halls: ${HALL_LIST.length}`);
}

async function seedSpots() {
  let created = 0;
  let updated = 0;
  for (const s of VENUE_SPOTS) {
    // a few catalog entries give only an area (e.g. Hall 1's arches): use a square of that area
    const side = s.sqm && s.sqm > 0 ? round2(Math.sqrt(s.sqm)) : 1;
    const width = s.width && s.width > 0 ? s.width : side;
    const height = s.height && s.height > 0 ? s.height : side;
    const catalog = {
      name: s.name,
      hallId: s.hallId,
      zone: s.zone,
      environment: s.environment,
      format: s.format,
      kind: s.kind,
      surfaces: s.surfaces,
      positionX: s.position[0],
      positionY: s.position[1],
      positionZ: s.position[2],
      baseWidth: width,
      baseHeight: height,
    };
    const existing = await prisma.spot.findUnique({ where: { spotId: s.id }, select: { id: true } });
    if (existing) {
      await prisma.spot.update({ where: { spotId: s.id }, data: catalog });
      updated++;
    } else {
      await prisma.spot.create({
        data: {
          ...catalog,
          spotId: s.id,
          width,
          height,
          area: round2(width * height),
          price: s.price,
          status: s.status === "booked" ? "BOOKED" : "AVAILABLE",
        },
      });
      created++;
    }
  }
  // spots the venue no longer has (dropped from the catalog): deleted if they were never booked,
  // otherwise kept for their booking history but taken off sale
  const ids = VENUE_SPOTS.map((s) => s.id);
  const gone = await prisma.spot.findMany({ where: { spotId: { notIn: ids } }, select: { id: true, _count: { select: { bookings: true } } } });
  const unused = gone.filter((g) => g._count.bookings === 0).map((g) => g.id);
  const held = gone.filter((g) => g._count.bookings > 0).map((g) => g.id);
  if (unused.length) await prisma.spot.deleteMany({ where: { id: { in: unused } } });
  if (held.length) await prisma.spot.updateMany({ where: { id: { in: held } }, data: { status: "UNAVAILABLE" } });
  console.log(`spots: ${created} created, ${updated} refreshed (admin edits kept), ${unused.length} removed, ${held.length} with bookings taken off sale`);
}

/** First admin: a Supabase Auth login + an ADMIN profile. Needs the service-role key (server-only). */
async function seedAdmin() {
  const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!email || !password || !url || !serviceKey) {
    console.log("admin: skipped (set ADMIN_EMAIL, ADMIN_PASSWORD, NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY)");
    return;
  }
  if (password.length < 12) throw new Error("ADMIN_PASSWORD must be at least 12 characters.");
  const supabase = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });

  // find or create the auth user
  let userId: string | undefined;
  for (let page = 1; !userId; page++) {
    const { data, error } = await supabase.auth.admin.listUsers({ page, perPage: 200 });
    if (error) throw error;
    userId = data.users.find((u) => u.email?.toLowerCase() === email)?.id;
    if (data.users.length < 200) break;
  }
  if (!userId) {
    const { data, error } = await supabase.auth.admin.createUser({ email, password, email_confirm: true });
    if (error) throw error;
    userId = data.user.id;
    console.log(`admin: created login ${email}`);
  } else console.log(`admin: login ${email} already exists (password unchanged)`);

  await prisma.user.upsert({
    where: { id: userId },
    create: { id: userId, email, name: "Administrator", role: "ADMIN" },
    update: { role: "ADMIN" },
  });
}

async function main() {
  await seedHalls();
  await seedSpots();
  await seedAdmin();
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
