import "server-only";
import { z } from "zod";
import type { Prisma } from "@/generated/prisma/client";
import { audit } from "../audit";
import type { SessionUser } from "../auth";
import { prisma } from "../db";
import { notFound } from "../http";
import { publish } from "../realtime";
import { bookingView, num } from "../serialize";
import { CompanyInput } from "./bookings";

export const CompanyFilter = z.object({
  q: z.string().trim().max(100).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(200).default(25),
});

/** Companies with their booking totals (confirmed + pending count; cancelled/rejected kept in history only). */
export async function listCompanies(f: z.infer<typeof CompanyFilter>) {
  const where: Prisma.CompanyWhereInput = f.q
    ? {
        OR: [
          { companyName: { contains: f.q, mode: "insensitive" } },
          { contactPerson: { contains: f.q, mode: "insensitive" } },
          { email: { contains: f.q, mode: "insensitive" } },
        ],
      }
    : {};
  const [total, rows] = await prisma.$transaction([
    prisma.company.count({ where }),
    prisma.company.findMany({
      where,
      orderBy: { companyName: "asc" },
      skip: (f.page - 1) * f.pageSize,
      take: f.pageSize,
      include: { bookings: { select: { status: true, areaSnapshot: true, priceSnapshot: true } } },
    }),
  ]);
  return {
    total,
    page: f.page,
    pageSize: f.pageSize,
    items: rows.map((c) => {
      const live = c.bookings.filter((b) => b.status === "CONFIRMED" || b.status === "PENDING");
      return {
        id: c.id,
        companyName: c.companyName,
        contactPerson: c.contactPerson,
        email: c.email,
        phone: c.phone,
        description: c.description,
        registeredAt: c.createdAt.toISOString(),
        bookings: c.bookings.length,
        activeBookings: live.length,
        totalArea: live.reduce((s, b) => s + num(b.areaSnapshot)!, 0),
        totalValue: live.reduce((s, b) => s + num(b.priceSnapshot)!, 0),
      };
    }),
  };
}

export async function getCompany(id: string) {
  const c = await prisma.company.findUnique({
    where: { id },
    include: {
      bookings: {
        orderBy: { bookingDate: "desc" },
        include: { company: true, spot: { include: { hall: true } }, payments: { orderBy: { createdAt: "desc" }, take: 1 } },
      },
    },
  });
  if (!c) throw notFound("Company not found.");
  const live = c.bookings.filter((b) => b.status === "CONFIRMED" || b.status === "PENDING");
  return {
    id: c.id,
    companyName: c.companyName,
    contactPerson: c.contactPerson,
    email: c.email,
    phone: c.phone,
    description: c.description,
    registeredAt: c.createdAt.toISOString(),
    totalArea: live.reduce((s, b) => s + num(b.areaSnapshot)!, 0),
    totalValue: live.reduce((s, b) => s + num(b.priceSnapshot)!, 0),
    bookings: c.bookings.map(bookingView),
  };
}

export async function createCompany(input: z.infer<typeof CompanyInput>, user: SessionUser) {
  const c = await prisma.$transaction(async (tx) => {
    const company = await tx.company.create({ data: { ...input, email: input.email.toLowerCase() } });
    await audit(tx, user.id, "company.create", "Company", company.id, { companyName: company.companyName });
    return company;
  });
  await publish("admin", { event: "company:updated", companyId: c.id });
  return getCompany(c.id);
}

export const CompanyPatch = CompanyInput.partial();

export async function updateCompany(id: string, input: z.infer<typeof CompanyPatch>, user: SessionUser) {
  await prisma.$transaction(async (tx) => {
    await tx.company.update({ where: { id }, data: { ...input, email: input.email?.toLowerCase() } });
    await audit(tx, user.id, "company.update", "Company", id, input);
  });
  await publish("admin", { event: "company:updated", companyId: id });
  return getCompany(id);
}
