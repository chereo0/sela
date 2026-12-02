import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "./db";

type Tx = Prisma.TransactionClient | typeof prisma;

/** Record an important admin operation (inside the same transaction when one is given). */
export function audit(
  db: Tx,
  userId: string | null,
  action: string,
  entity: string,
  entityId: string,
  data?: Prisma.InputJsonValue,
) {
  return db.auditLog.create({ data: { userId, action, entity, entityId, data } });
}
