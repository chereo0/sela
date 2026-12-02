import "server-only";
import { randomBytes } from "crypto";
import { z } from "zod";
import { Prisma, type BookingStatus } from "@/generated/prisma/client";
import { audit } from "../audit";
import type { SessionUser } from "../auth";
import { prisma } from "../db";
import { badRequest, conflict, forbidden, notFound } from "../http";
import { publish } from "../realtime";
import { bookingView, publicSpot } from "../serialize";
import { ACTIVE } from "./spots";

const fullBooking = {
  company: true,
  spot: { include: { hall: true } },
  payments: { orderBy: { createdAt: "desc" }, take: 1 },
} satisfies Prisma.BookingInclude;

const isoDate = z.iso.date();

export const CompanyInput = z.object({
  companyName: z.string().trim().min(2).max(160),
  contactPerson: z.string().trim().min(2).max(120),
  email: z.email().max(254),
  phone: z.string().trim().regex(/^\+?[0-9 ()-]{7,20}$/, "Enter a valid phone number."),
  description: z.string().trim().max(1000).optional(),
});

export const BookingCreate = z
  .object({
    /** spots from the cart (3D catalog ids or database ids) */
    spotIds: z.array(z.string().min(1).max(60)).min(1).max(50),
    company: CompanyInput,
    startDate: isoDate.optional(),
    endDate: isoDate.optional(),
    notes: z.string().trim().max(2000).optional(),
  })
  .refine((b) => !b.startDate || !b.endDate || b.endDate >= b.startDate, { message: "The end date must be on or after the start date.", path: ["endDate"] });

function newReference() {
  const d = new Date();
  const ymd = `${d.getUTCFullYear() % 100}`.padStart(2, "0") + `${d.getUTCMonth() + 1}`.padStart(2, "0") + `${d.getUTCDate()}`.padStart(2, "0");
  return `SEL-${ymd}-${randomBytes(3).toString("hex").toUpperCase()}`;
}

/**
 * Book one or more spots. One transaction: the spot rows are locked (FOR UPDATE) so two
 * customers can't take the same spot at the same moment, and the unique activeSpotKey makes the
 * database itself refuse a second active booking. New bookings are PENDING → the spot is RESERVED.
 */
export async function createBookings(input: z.infer<typeof BookingCreate>, user: SessionUser) {
  const ids = [...new Set(input.spotIds)];
  const email = input.company.email.toLowerCase();

  const created = await prisma
    .$transaction(
      async (tx) => {
        const spots = await tx.spot.findMany({ where: { OR: [{ id: { in: ids } }, { spotId: { in: ids } }] }, include: { hall: true } });
        if (spots.length !== ids.length) throw notFound("One or more spots no longer exist.");
        // lock them for the rest of this transaction
        await tx.$queryRaw`SELECT id FROM "Spot" WHERE id IN (${Prisma.join(spots.map((s) => s.id))}) FOR UPDATE`;
        const locked = await tx.spot.findMany({ where: { id: { in: spots.map((s) => s.id) } }, include: { hall: true } });
        const taken = locked.filter((s) => s.status !== "AVAILABLE");
        if (taken.length) throw conflict(`Not available any more: ${taken.map((s) => s.name).join(", ")}.`);

        // one company per contact email; link it to this account the first time
        const company = await tx.company.upsert({
          where: { email },
          create: { ...input.company, email, userId: user.id },
          update: { companyName: input.company.companyName, contactPerson: input.company.contactPerson, phone: input.company.phone },
        });
        if (company.userId && company.userId !== user.id && user.role !== "ADMIN")
          throw forbidden();

        const out = [];
        for (const s of locked) {
          const booking = await tx.booking.create({
            data: {
              bookingReference: newReference(),
              companyId: company.id,
              spotId: s.id,
              status: "PENDING",
              activeSpotKey: s.id,
              startDate: input.startDate ? new Date(input.startDate) : null,
              endDate: input.endDate ? new Date(input.endDate) : null,
              notes: input.notes,
              dimensionsSnapshot: { width: s.width.toNumber(), height: s.height.toNumber(), depth: s.depth?.toNumber() ?? null },
              areaSnapshot: s.area,
              priceSnapshot: s.price,
              payments: { create: { amount: s.price, currency: "SAR" } },
              events: { create: { toStatus: "PENDING", userId: user.id, note: "Booking requested" } },
            },
            include: fullBooking,
          });
          await tx.spot.update({ where: { id: s.id }, data: { status: "RESERVED" } });
          out.push(booking);
        }
        return out;
      },
      { timeout: 15_000 },
    )
    .catch((err) => {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002")
        throw conflict("Someone else just booked one of these spots. Please refresh and try again.");
      throw err;
    });

  for (const b of created) await publish("spot", { event: "spot:status-updated", spot: { ...publicSpot({ ...b.spot, status: "RESERVED" }) } });
  await publish("admin", { event: "booking:created", bookingIds: created.map((b) => b.id) });
  return created.map(bookingView);
}

export const BookingFilter = z.object({
  q: z.string().trim().max(100).optional(),
  hall: z.string().max(40).optional(),
  status: z.enum(["PENDING", "CONFIRMED", "CANCELLED", "REJECTED"]).optional(),
  from: isoDate.optional(),
  to: isoDate.optional(),
  sort: z.enum(["bookingDate", "price", "company", "reference"]).default("bookingDate"),
  dir: z.enum(["asc", "desc"]).default("desc"),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(200).default(25),
});

export async function listBookings(f: z.infer<typeof BookingFilter>, user: SessionUser) {
  const where: Prisma.BookingWhereInput = {
    status: f.status,
    spot: f.hall ? { hallId: f.hall } : undefined,
    bookingDate: f.from || f.to ? { gte: f.from ? new Date(f.from) : undefined, lt: f.to ? new Date(new Date(f.to).getTime() + 86_400_000) : undefined } : undefined,
    ...(f.q
      ? {
          OR: [
            { bookingReference: { contains: f.q, mode: "insensitive" } },
            { company: { companyName: { contains: f.q, mode: "insensitive" } } },
            { company: { contactPerson: { contains: f.q, mode: "insensitive" } } },
          ],
        }
      : {}),
    // clients see only their own company's bookings
    ...(user.role === "ADMIN" ? {} : { company: { userId: user.id } }),
  };
  const orderBy: Prisma.BookingOrderByWithRelationInput =
    f.sort === "price" ? { priceSnapshot: f.dir } : f.sort === "company" ? { company: { companyName: f.dir } } : f.sort === "reference" ? { bookingReference: f.dir } : { bookingDate: f.dir };
  const [total, rows] = await prisma.$transaction([
    prisma.booking.count({ where }),
    prisma.booking.findMany({ where, include: fullBooking, orderBy, skip: (f.page - 1) * f.pageSize, take: f.pageSize }),
  ]);
  return { items: rows.map(bookingView), total, page: f.page, pageSize: f.pageSize };
}

async function loadBooking(id: string) {
  const b = await prisma.booking.findFirst({
    where: { OR: [{ id }, { bookingReference: id }] },
    include: { ...fullBooking, events: { orderBy: { createdAt: "asc" }, include: { user: { select: { name: true, email: true } } } } },
  });
  if (!b) throw notFound("Booking not found.");
  return b;
}

export async function getBooking(id: string, user: SessionUser) {
  const b = await loadBooking(id);
  if (user.role !== "ADMIN" && b.company.userId !== user.id) throw notFound("Booking not found.");
  return {
    ...bookingView(b),
    history: b.events.map((e) => ({ at: e.createdAt.toISOString(), from: e.fromStatus, to: e.toStatus, by: e.user?.name ?? null, note: e.note })),
  };
}

/** allowed status changes */
const NEXT: Record<BookingStatus, BookingStatus[]> = {
  PENDING: ["CONFIRMED", "REJECTED", "CANCELLED"],
  CONFIRMED: ["CANCELLED"],
  CANCELLED: [],
  REJECTED: [],
};

export const BookingPatch = z.object({
  status: z.enum(["CONFIRMED", "REJECTED", "CANCELLED"]).optional(),
  paymentStatus: z.enum(["PENDING", "PAID", "FAILED", "REFUNDED"]).optional(),
  note: z.string().trim().max(500).optional(),
});

/**
 * Change a booking's status (history is kept: nothing is deleted). Confirm → spot BOOKED;
 * reject/cancel → the booking stops being active and the spot is AVAILABLE again.
 */
export async function updateBooking(id: string, input: z.infer<typeof BookingPatch>, user: SessionUser) {
  const b = await loadBooking(id);
  const isAdmin = user.role === "ADMIN";
  const own = b.company.userId === user.id;
  if (!isAdmin && !own) throw notFound("Booking not found.");
  // clients may only cancel their own request while it is still pending
  if (!isAdmin && (input.paymentStatus || input.status !== "CANCELLED" || b.status !== "PENDING")) throw forbidden();

  const to = input.status;
  if (to && !NEXT[b.status].includes(to)) throw badRequest(`A ${b.status.toLowerCase()} booking can't become ${to.toLowerCase()}.`);

  await prisma.$transaction(async (tx) => {
    if (to) {
      const active = to === "CONFIRMED";
      await tx.booking.update({ where: { id: b.id }, data: { status: to, activeSpotKey: active ? b.spotId : null } });
      await tx.spot.update({ where: { id: b.spotId }, data: { status: to === "CONFIRMED" ? "BOOKED" : "AVAILABLE" } });
      await tx.bookingEvent.create({ data: { bookingId: b.id, fromStatus: b.status, toStatus: to, userId: user.id, note: input.note } });
      if (to !== "CONFIRMED" && b.payments[0]?.paymentStatus === "PENDING")
        await tx.payment.update({ where: { id: b.payments[0].id }, data: { paymentStatus: "FAILED" } });
    }
    if (input.paymentStatus && b.payments[0]) await tx.payment.update({ where: { id: b.payments[0].id }, data: { paymentStatus: input.paymentStatus } });
    if (isAdmin) await audit(tx, user.id, "booking.update", "Booking", b.id, { from: b.status, ...input });
  });

  const after = await loadBooking(b.id);
  if (to) {
    await publish("spot", { event: "spot:status-updated", spot: publicSpot(after.spot) });
    await publish("admin", { event: to === "CANCELLED" ? "booking:cancelled" : "booking:updated", bookingIds: [b.id] });
  } else await publish("admin", { event: "booking:updated", bookingIds: [b.id] });
  return getBooking(b.id, user);
}

export async function cancelBooking(id: string, user: SessionUser, note?: string) {
  return updateBooking(id, { status: "CANCELLED", note }, user);
}

/** re-exported for the dashboard */
export { ACTIVE };
