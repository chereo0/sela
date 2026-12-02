/**
 * Integration tests for the booking/spot rules, against the database in .env.local
 * (use the local `npm run db:dev` server — the tests create and then remove their own records).
 *
 *   npm test
 */

import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, describe, it } from "node:test";
import type { SessionUser } from "@/server/auth";
import { prisma } from "@/server/db";
import { ApiError } from "@/server/http";
import { createBookings, getBooking, listBookings, updateBooking } from "@/server/services/bookings";
import { overview } from "@/server/services/dashboard";
import { setDimensions, setPrice, setStatus } from "@/server/services/spots";

const admin: SessionUser = { id: randomUUID(), email: `admin-${Date.now()}@test.local`, name: "Test Admin", role: "ADMIN" };
const alice: SessionUser = { id: randomUUID(), email: `alice-${Date.now()}@test.local`, name: "Alice", role: "CLIENT" };
const bob: SessionUser = { id: randomUUID(), email: `bob-${Date.now()}@test.local`, name: "Bob", role: "CLIENT" };
const company = (u: SessionUser, name: string) => ({ companyName: name, contactPerson: u.name, email: u.email, phone: "+966 50 123 4567" });

let spots: { id: string; spotId: string; width: number; height: number; price: number; status: string }[] = [];
const touchedCompanies: string[] = [];

async function expectError(p: Promise<unknown>, status: number) {
  await assert.rejects(p, (e: unknown) => e instanceof ApiError && e.status === status);
}

before(async () => {
  for (const u of [admin, alice, bob]) await prisma.user.create({ data: { id: u.id, email: u.email, name: u.name, role: u.role } });
  const rows = await prisma.spot.findMany({ where: { status: "AVAILABLE", hallId: "hall2" }, take: 4, orderBy: { name: "asc" } });
  assert.equal(rows.length, 4, "needs 4 available spots in hall2 (run npm run db:seed)");
  spots = rows.map((s) => ({ id: s.id, spotId: s.spotId, width: s.width.toNumber(), height: s.height.toNumber(), price: s.price.toNumber(), status: s.status }));
});

after(async () => {
  const ids = spots.map((s) => s.id);
  const companies = await prisma.company.findMany({ where: { email: { in: [admin.email, alice.email, bob.email] } }, select: { id: true } });
  touchedCompanies.push(...companies.map((c) => c.id));
  const bookings = await prisma.booking.findMany({ where: { companyId: { in: touchedCompanies } }, select: { id: true } });
  await prisma.payment.deleteMany({ where: { bookingId: { in: bookings.map((b) => b.id) } } });
  await prisma.booking.deleteMany({ where: { id: { in: bookings.map((b) => b.id) } } });
  await prisma.company.deleteMany({ where: { id: { in: touchedCompanies } } });
  await prisma.auditLog.deleteMany({ where: { userId: { in: [admin.id, alice.id, bob.id] } } });
  for (const s of spots)
    await prisma.spot.update({ where: { id: s.id }, data: { width: s.width, height: s.height, area: Math.round(s.width * s.height * 100) / 100, price: s.price, pricingModel: "FIXED", pricePerSquareMeter: null, status: "AVAILABLE" } });
  await prisma.user.deleteMany({ where: { id: { in: [admin.id, alice.id, bob.id] } } });
  await prisma.$disconnect();
  void ids;
});

describe("booking flow", () => {
  let first: Awaited<ReturnType<typeof createBookings>>;

  it("books two spots from a cart; they become RESERVED with price/size snapshots", async () => {
    first = await createBookings({ spotIds: [spots[0].spotId, spots[1].spotId], company: company(alice, "Alice Co") }, alice);
    assert.equal(first.length, 2);
    for (const b of first) {
      assert.equal(b.status, "PENDING");
      assert.match(b.bookingReference, /^SEL-\d{6}-[0-9A-F]{6}$/);
      assert.equal(b.price, spots.find((s) => s.id === b.spot.id)!.price);
    }
    const s0 = await prisma.spot.findUniqueOrThrow({ where: { id: spots[0].id } });
    assert.equal(s0.status, "RESERVED");
  });

  it("refuses to book a spot that is already reserved", async () => {
    await expectError(createBookings({ spotIds: [spots[0].spotId], company: company(bob, "Bob Ltd") }, bob), 409);
  });

  it("lets only one of two simultaneous bookings of the same spot win", async () => {
    const results = await Promise.allSettled([
      createBookings({ spotIds: [spots[2].spotId], company: company(alice, "Alice Co") }, alice),
      createBookings({ spotIds: [spots[2].spotId], company: company(bob, "Bob Ltd") }, bob),
    ]);
    assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);
    const active = await prisma.booking.count({ where: { spotId: spots[2].id, status: { in: ["PENDING", "CONFIRMED"] } } });
    assert.equal(active, 1);
  });

  it("clients see only their own bookings; admins see all", async () => {
    const mine = await listBookings({ sort: "bookingDate", dir: "desc", page: 1, pageSize: 50 }, alice);
    assert.ok(mine.items.every((b) => b.company.email === alice.email));
    await expectError(getBooking(first[0].id, bob), 404);
    const all = await listBookings({ sort: "bookingDate", dir: "desc", page: 1, pageSize: 200 }, admin);
    assert.ok(all.items.some((b) => b.company.email === alice.email));
  });

  it("a client can't confirm their own booking", async () => {
    await expectError(updateBooking(first[0].id, { status: "CONFIRMED" }, alice), 403);
  });

  it("admin confirms → spot BOOKED, history records it", async () => {
    await updateBooking(first[0].id, { status: "CONFIRMED", note: "approved" }, admin);
    const s0 = await prisma.spot.findUniqueOrThrow({ where: { id: spots[0].id } });
    assert.equal(s0.status, "BOOKED");
    const detail = await getBooking(first[0].id, admin);
    assert.deepEqual(detail.history.map((h) => h.to), ["PENDING", "CONFIRMED"]);
  });

  it("resizing a booked spot needs confirmation and is noted in the booking history", async () => {
    await expectError(setDimensions(spots[0].id, { width: spots[0].width + 1, height: spots[0].height }, admin), 409);
    const r = await setDimensions(spots[0].id, { width: spots[0].width + 1, height: spots[0].height, confirmBooked: true }, admin);
    assert.equal(r.width, Math.round((spots[0].width + 1) * 100) / 100);
    const detail = await getBooking(first[0].id, admin);
    assert.ok(detail.history.some((h) => /resized/.test(h.note ?? "")));
    assert.equal(detail.price, spots[0].price, "the booking keeps its agreed price");
  });

  it("rejects bad sizes (too small, beyond 3× the built size)", async () => {
    await expectError(setDimensions(spots[3].id, { width: 0.1, height: 1 }, admin), 400);
    await expectError(setDimensions(spots[3].id, { width: spots[3].width * 4, height: spots[3].height }, admin), 400);
  });

  it("price per m² recalculates when the size changes", async () => {
    await setPrice(spots[3].id, { pricingModel: "PER_SQM", pricePerSquareMeter: 100 }, admin);
    const r = await setDimensions(spots[3].id, { width: 2, height: 3 }, admin);
    assert.equal(r.area, 6);
    assert.equal(r.price, 600);
  });

  it("cancelling keeps the record, frees the spot, and allows a new booking", async () => {
    await updateBooking(first[1].id, { status: "CANCELLED", note: "client withdrew" }, alice);
    const b = await prisma.booking.findUniqueOrThrow({ where: { id: first[1].id } });
    assert.equal(b.status, "CANCELLED");
    assert.equal(b.activeSpotKey, null);
    const s1 = await prisma.spot.findUniqueOrThrow({ where: { id: spots[1].id } });
    assert.equal(s1.status, "AVAILABLE");
    const again = await createBookings({ spotIds: [spots[1].spotId], company: company(bob, "Bob Ltd") }, bob);
    assert.equal(again[0].status, "PENDING");
  });

  it("a confirmed booking can't go back to pending; manual status is blocked while a booking holds the spot", async () => {
    await expectError(updateBooking(first[0].id, { status: "REJECTED" }, admin), 400);
    await expectError(setStatus(spots[0].id, "AVAILABLE", admin), 409);
  });

  it("dashboard numbers come from the database", async () => {
    const o = await overview();
    const total = await prisma.spot.count();
    assert.equal(o.totalSpots, total);
    assert.equal(o.booked, await prisma.spot.count({ where: { status: "BOOKED" } }));
    assert.ok(o.totalRevenue >= spots[0].price);
  });
});
