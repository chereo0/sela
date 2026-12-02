import "server-only";
import type { Prisma } from "@/generated/prisma/client";

/** Decimal → number for JSON (money is stored exactly as DECIMAL(12,2); 2 decimals survive as a JS number). */
export const num = (d: Prisma.Decimal | number | null | undefined): number | null =>
  d === null || d === undefined ? null : typeof d === "number" ? d : d.toNumber();

type SpotRow = Prisma.SpotGetPayload<{ include: { hall: true } }>;
type ActiveBooking = Prisma.BookingGetPayload<{ include: { company: true } }>;

/** What any visitor may see about a spot. */
export function publicSpot(s: SpotRow) {
  return {
    id: s.id,
    spotId: s.spotId,
    name: s.name,
    hallId: s.hallId,
    hallName: s.hall.name,
    zone: s.zone,
    environment: s.environment,
    format: s.format,
    kind: s.kind,
    width: num(s.width)!,
    height: num(s.height)!,
    depth: num(s.depth),
    baseWidth: num(s.baseWidth)!,
    baseHeight: num(s.baseHeight)!,
    area: num(s.area)!,
    pricingModel: s.pricingModel,
    price: num(s.price)!,
    pricePerSquareMeter: num(s.pricePerSquareMeter),
    status: s.status,
    updatedAt: s.updatedAt.toISOString(),
  };
}

/** Admin view: plus who holds it. */
export function adminSpot(s: SpotRow, active?: ActiveBooking | null) {
  return {
    ...publicSpot(s),
    position: [s.positionX, s.positionY, s.positionZ] as [number, number, number],
    booking: active
      ? {
          id: active.id,
          bookingReference: active.bookingReference,
          status: active.status,
          companyId: active.companyId,
          companyName: active.company.companyName,
        }
      : null,
  };
}

type BookingRow = Prisma.BookingGetPayload<{ include: { company: true; spot: { include: { hall: true } }; payments: true } }>;

export function bookingView(b: BookingRow) {
  return {
    id: b.id,
    bookingReference: b.bookingReference,
    status: b.status,
    bookingDate: b.bookingDate.toISOString(),
    startDate: b.startDate?.toISOString().slice(0, 10) ?? null,
    endDate: b.endDate?.toISOString().slice(0, 10) ?? null,
    notes: b.notes,
    dimensions: b.dimensionsSnapshot as { width: number; height: number; depth: number | null },
    area: num(b.areaSnapshot)!,
    price: num(b.priceSnapshot)!,
    company: {
      id: b.company.id,
      companyName: b.company.companyName,
      contactPerson: b.company.contactPerson,
      email: b.company.email,
      phone: b.company.phone,
    },
    spot: { id: b.spot.id, spotId: b.spot.spotId, name: b.spot.name, hallId: b.spot.hallId, hallName: b.spot.hall.name, zone: b.spot.zone },
    payment: b.payments[0]
      ? { status: b.payments[0].paymentStatus, amount: num(b.payments[0].amount)!, currency: b.payments[0].currency }
      : null,
  };
}
