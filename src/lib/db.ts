import "server-only";
import { promises as fs } from "fs";
import path from "path";
import { HALL_SPOTS, SPOTS_VERSION } from "./hall-spots";
import { SEED_AD_TYPES } from "./seed";
import type { AdSpot, AdType, Booking } from "./types";

/**
 * Draft storage: a JSON file in /data. Good enough for the prototype;
 * swap this module for Postgres/Supabase before going live.
 */
interface Db {
  /** Version of the spot layout this file was seeded with. */
  spotsVersion?: number;
  adTypes: AdType[];
  spots: AdSpot[];
  bookings: Booking[];
}

// Vercel's filesystem is read-only except /tmp. Data there is per-instance and
// wiped on cold start — fine for a demo, not for real bookings.
const DB_PATH = process.env.VERCEL
  ? path.join("/tmp", "sela-db.json")
  : path.join(process.cwd(), "data", "db.json");

let queue: Promise<unknown> = Promise.resolve();

async function readDb(): Promise<Db> {
  let db: Db;
  try {
    db = JSON.parse(await fs.readFile(DB_PATH, "utf8")) as Db;
  } catch {
    db = { spotsVersion: SPOTS_VERSION, adTypes: SEED_AD_TYPES, spots: HALL_SPOTS, bookings: [] };
    await writeDb(db);
    return db;
  }
  let changed = false;
  // new spot layout shipped → reseed spots, keep prices and bookings
  if (db.spotsVersion !== SPOTS_VERSION) {
    db.spots = HALL_SPOTS;
    db.spotsVersion = SPOTS_VERSION;
    changed = true;
  }
  // new ad types shipped → add them (existing types keep their edited prices)
  for (const type of SEED_AD_TYPES) {
    if (!db.adTypes.some((t) => t.id === type.id)) {
      db.adTypes.push(type);
      changed = true;
    }
  }
  if (changed) await writeDb(db);
  return db;
}

async function writeDb(db: Db): Promise<void> {
  await fs.mkdir(path.dirname(DB_PATH), { recursive: true });
  await fs.writeFile(DB_PATH, JSON.stringify(db, null, 2), "utf8");
}

/** Serialize all access so concurrent writes can't clobber each other. */
function withDb<T>(fn: (db: Db) => Promise<T> | T): Promise<T> {
  const run = queue.then(async () => fn(await readDb()));
  queue = run.catch(() => undefined);
  return run;
}

export function getAdTypes(): Promise<AdType[]> {
  return withDb((db) => db.adTypes);
}

export function getSpots(): Promise<AdSpot[]> {
  return withDb((db) =>
    db.spots.map((spot) => {
      const approved = db.bookings.some((b) => b.spotId === spot.id && b.status === "approved");
      return approved ? { ...spot, status: "booked" as const } : spot;
    }),
  );
}

export function getBookings(): Promise<Booking[]> {
  return withDb((db) => [...db.bookings].sort((a, b) => b.createdAt.localeCompare(a.createdAt)));
}

export function updateAdTypePrice(id: string, pricePerDay: number): Promise<AdType | null> {
  return withDb(async (db) => {
    const type = db.adTypes.find((t) => t.id === id);
    if (!type) return null;
    type.pricePerDay = pricePerDay;
    await writeDb(db);
    return type;
  });
}

export function updateBookingStatus(id: string, status: Booking["status"]): Promise<Booking | null> {
  return withDb(async (db) => {
    const booking = db.bookings.find((b) => b.id === id);
    if (!booking) return null;
    booking.status = status;
    await writeDb(db);
    return booking;
  });
}

export type CreateBookingResult =
  | { ok: true; booking: Booking }
  | { ok: false; error: string; status: number };

export function createBooking(
  input: Omit<Booking, "id" | "days" | "total" | "status" | "createdAt">,
): Promise<CreateBookingResult> {
  return withDb(async (db) => {
    const spot = db.spots.find((s) => s.id === input.spotId);
    if (!spot) return { ok: false, error: "Ad spot not found.", status: 404 };
    if (spot.status === "booked") return { ok: false, error: "This spot is already booked.", status: 409 };

    const start = Date.parse(input.startDate);
    const end = Date.parse(input.endDate);
    if (Number.isNaN(start) || Number.isNaN(end) || end < start) {
      return { ok: false, error: "Please choose a valid date range.", status: 400 };
    }

    const overlaps = db.bookings.some(
      (b) =>
        b.spotId === spot.id &&
        b.status === "approved" &&
        Date.parse(b.startDate) <= end &&
        Date.parse(b.endDate) >= start,
    );
    if (overlaps) return { ok: false, error: "These dates are already taken for this spot.", status: 409 };

    const type = db.adTypes.find((t) => t.id === spot.typeId);
    const days = Math.round((end - start) / 86_400_000) + 1;
    const booking: Booking = {
      ...input,
      id: `BK-${Date.now().toString(36).toUpperCase()}`,
      days,
      total: days * (type?.pricePerDay ?? 0),
      status: "pending",
      createdAt: new Date().toISOString(),
    };
    db.bookings.push(booking);
    await writeDb(db);
    return { ok: true, booking };
  });
}
