import "server-only";
import { z } from "zod";
import { Prisma, type SpotStatus } from "@/generated/prisma/client";
import { audit } from "../audit";
import type { SessionUser } from "../auth";
import { prisma } from "../db";
import { badRequest, conflict, notFound } from "../http";
import { publish } from "../realtime";
import { adminSpot, publicSpot } from "../serialize";

export const ACTIVE: ("PENDING" | "CONFIRMED")[] = ["PENDING", "CONFIRMED"];
/** a surface can be resized to at most this many times its size in the 3D model */
export const MAX_SCALE = 3;
export const MIN_SIZE = 0.3;
export const MAX_SIZE = 200;

const round2 = (n: number) => Math.round(n * 100) / 100;

const withHall = { hall: true } satisfies Prisma.SpotInclude;
const activeBookingOf = {
  where: { status: { in: ACTIVE } },
  include: { company: true },
  take: 1,
} satisfies Prisma.Spot$bookingsArgs;

export const SpotFilter = z.object({
  hall: z.string().max(40).optional(),
  status: z.enum(["AVAILABLE", "RESERVED", "BOOKED", "UNAVAILABLE"]).optional(),
  zone: z.string().max(60).optional(),
  q: z.string().max(100).optional(),
});

/** All spots (≈500 — the 3D view needs them all at once, so no paging). */
export async function listSpots(filter: z.infer<typeof SpotFilter>, admin: boolean) {
  const where: Prisma.SpotWhereInput = {
    hallId: filter.hall,
    status: filter.status,
    zone: filter.zone,
    ...(filter.q ? { OR: [{ name: { contains: filter.q, mode: "insensitive" } }, { spotId: { contains: filter.q } }] } : {}),
  };
  if (!admin) {
    // the advertiser on a confirmed booking is public (their ad is on show); pending requests are not
    const rows = await prisma.spot.findMany({
      where,
      include: { ...withHall, bookings: { where: { status: "CONFIRMED" }, include: { company: true }, take: 1 } },
      orderBy: [{ hallId: "asc" }, { name: "asc" }],
    });
    return rows.map((s) => ({ ...publicSpot(s), companyName: s.bookings[0]?.company.companyName ?? null }));
  }
  const rows = await prisma.spot.findMany({
    where,
    include: { ...withHall, bookings: activeBookingOf },
    orderBy: [{ hallId: "asc" }, { name: "asc" }],
  });
  return rows.map((s) => adminSpot(s, s.bookings[0]));
}

/** by database id or by the 3D catalog id */
async function findSpot(idOrSpotId: string) {
  const spot = await prisma.spot.findFirst({
    where: { OR: [{ id: idOrSpotId }, { spotId: idOrSpotId }] },
    include: { ...withHall, bookings: activeBookingOf },
  });
  if (!spot) throw notFound("Spot not found.");
  return spot;
}

export async function getSpot(idOrSpotId: string, admin: boolean) {
  const s = await findSpot(idOrSpotId);
  return admin ? adminSpot(s, s.bookings[0]) : publicSpot(s);
}

export const DimensionsInput = z.object({
  width: z.number().positive().max(MAX_SIZE),
  height: z.number().positive().max(MAX_SIZE),
  depth: z.number().positive().max(MAX_SIZE).nullable().optional(),
  /** required to resize a spot that is reserved or booked */
  confirmBooked: z.boolean().optional(),
});

export async function setDimensions(idOrSpotId: string, input: z.infer<typeof DimensionsInput>, user: SessionUser) {
  const spot = await findSpot(idOrSpotId);
  const baseW = spot.baseWidth.toNumber();
  const baseH = spot.baseHeight.toNumber();
  const width = round2(input.width);
  const height = round2(input.height);
  const errors: string[] = [];
  if (width < MIN_SIZE || height < MIN_SIZE) errors.push(`Width and height must be at least ${MIN_SIZE} m.`);
  if (width > baseW * MAX_SCALE || height > baseH * MAX_SCALE)
    errors.push(`At most ${MAX_SCALE}× the built size (${round2(baseW * MAX_SCALE)} × ${round2(baseH * MAX_SCALE)} m) — it would run past the wall it is on.`);
  if (errors.length) throw badRequest(errors.join(" "), { width, height });

  const active = spot.bookings[0];
  if (active && !input.confirmBooked)
    throw conflict(`This spot is ${active.status === "CONFIRMED" ? "booked" : "reserved"} by ${active.company.companyName}. Confirm to resize it anyway.`);

  const area = round2(width * height);
  const price = spot.pricingModel === "PER_SQM" && spot.pricePerSquareMeter ? round2(area * spot.pricePerSquareMeter.toNumber()) : undefined;
  const before = { width: spot.width.toNumber(), height: spot.height.toNumber(), area: spot.area.toNumber() };

  const updated = await prisma.$transaction(async (tx) => {
    const s = await tx.spot.update({
      where: { id: spot.id },
      data: { width, height, depth: input.depth ?? spot.depth, area, ...(price !== undefined ? { price } : {}) },
      include: withHall,
    });
    await audit(tx, user.id, "spot.resize", "Spot", spot.id, { before, after: { width, height, area }, booked: Boolean(active) });
    if (active)
      await tx.bookingEvent.create({
        data: {
          bookingId: active.id,
          fromStatus: active.status,
          toStatus: active.status,
          userId: user.id,
          note: `Spot resized from ${before.width} × ${before.height} m to ${width} × ${height} m by an admin (booking keeps its agreed size and price).`,
        },
      });
    return s;
  });
  await publish("spot", { event: "spot:dimensions-updated", spot: publicSpot(updated) });
  return getSpot(spot.id, true);
}

export const PriceInput = z.discriminatedUnion("pricingModel", [
  z.object({ pricingModel: z.literal("FIXED"), price: z.number().min(0).max(100_000_000) }),
  z.object({ pricingModel: z.literal("PER_SQM"), pricePerSquareMeter: z.number().min(0).max(10_000_000) }),
]);

export async function setPrice(idOrSpotId: string, input: z.infer<typeof PriceInput>, user: SessionUser) {
  const spot = await findSpot(idOrSpotId);
  const data =
    input.pricingModel === "FIXED"
      ? { pricingModel: "FIXED" as const, price: round2(input.price), pricePerSquareMeter: null }
      : {
          pricingModel: "PER_SQM" as const,
          pricePerSquareMeter: round2(input.pricePerSquareMeter),
          price: round2(input.pricePerSquareMeter * spot.area.toNumber()),
        };
  const updated = await prisma.$transaction(async (tx) => {
    const s = await tx.spot.update({ where: { id: spot.id }, data, include: withHall });
    await audit(tx, user.id, "spot.price", "Spot", spot.id, { before: { price: spot.price.toNumber(), model: spot.pricingModel }, after: data });
    return s;
  });
  await publish("spot", { event: "spot:price-updated", spot: publicSpot(updated) });
  return getSpot(spot.id, true);
}

export const StatusInput = z.object({ status: z.enum(["AVAILABLE", "RESERVED", "UNAVAILABLE"]) });

/** Manual status: only while no booking holds the spot (BOOKED comes from confirming a booking). */
export async function setStatus(idOrSpotId: string, status: Exclude<SpotStatus, "BOOKED">, user: SessionUser) {
  const spot = await findSpot(idOrSpotId);
  if (spot.bookings[0]) throw conflict(`Booking ${spot.bookings[0].bookingReference} holds this spot — confirm, reject or cancel it instead.`);
  const updated = await prisma.$transaction(async (tx) => {
    const s = await tx.spot.update({ where: { id: spot.id }, data: { status }, include: withHall });
    await audit(tx, user.id, "spot.status", "Spot", spot.id, { before: spot.status, after: status });
    return s;
  });
  await publish("spot", { event: "spot:status-updated", spot: publicSpot(updated) });
  return getSpot(spot.id, true);
}

export const SpotPatch = z.object({ name: z.string().trim().min(1).max(120).optional(), zone: z.string().trim().max(60).nullable().optional() });

export async function patchSpot(idOrSpotId: string, input: z.infer<typeof SpotPatch>, user: SessionUser) {
  const spot = await findSpot(idOrSpotId);
  const updated = await prisma.$transaction(async (tx) => {
    const s = await tx.spot.update({ where: { id: spot.id }, data: input, include: withHall });
    await audit(tx, user.id, "spot.update", "Spot", spot.id, input);
    return s;
  });
  await publish("spot", { event: "spot:updated", spot: publicSpot(updated) });
  return getSpot(spot.id, true);
}
