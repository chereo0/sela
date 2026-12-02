import { notFound, ok, route } from "@/server/http";
import { listHalls } from "@/server/services/dashboard";

/** GET /api/halls/:id */
export const GET = route<{ params: Promise<{ id: string }> }>(async (_req, { params }) => {
  const { id } = await params;
  const hall = (await listHalls()).find((h) => h.hallId === id);
  if (!hall) throw notFound("Hall not found.");
  return ok(hall);
});
