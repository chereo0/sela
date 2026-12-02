import "server-only";
import { z } from "zod";
import { Prisma } from "@/generated/prisma/client";

/** An error with an HTTP status that is safe to show to the caller. */
export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public details?: unknown,
  ) {
    super(message);
  }
}

export const badRequest = (message: string, details?: unknown) => new ApiError(400, "bad_request", message, details);
export const unauthorized = () => new ApiError(401, "unauthorized", "Please sign in.");
export const forbidden = () => new ApiError(403, "forbidden", "You don't have permission to do this.");
export const notFound = (what = "Not found") => new ApiError(404, "not_found", what);
export const conflict = (message: string) => new ApiError(409, "conflict", message);

/** Consistent JSON envelope: { data } on success, { error: { code, message, details? } } on failure. */
export function ok<T>(data: T, init?: ResponseInit) {
  return Response.json({ data }, init);
}

function fail(err: unknown) {
  if (err instanceof ApiError) {
    return Response.json({ error: { code: err.code, message: err.message, details: err.details } }, { status: err.status });
  }
  if (err instanceof z.ZodError) {
    return Response.json(
      { error: { code: "validation", message: "Some fields are invalid.", details: z.flattenError(err).fieldErrors } },
      { status: 400 },
    );
  }
  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    if (err.code === "P2002") return Response.json({ error: { code: "conflict", message: "This record already exists." } }, { status: 409 });
    if (err.code === "P2025") return Response.json({ error: { code: "not_found", message: "Not found." } }, { status: 404 });
  }
  // a database CHECK constraint (sizes, prices, dates) caught something validation missed
  if (err instanceof Error && /violates check constraint/i.test(err.message)) {
    return Response.json({ error: { code: "validation", message: "The values are not allowed." } }, { status: 400 });
  }
  console.error("[api]", err);
  return Response.json({ error: { code: "server_error", message: "Something went wrong. Please try again." } }, { status: 500 });
}

type Handler<C> = (request: Request, context: C) => Promise<Response>;

/** Wrap a route handler: any thrown ApiError / validation / database error becomes a clean JSON response. */
export function route<C = unknown>(handler: Handler<C>): Handler<C> {
  return async (request, context) => {
    try {
      return await handler(request, context);
    } catch (err) {
      return fail(err);
    }
  };
}

/** Parse and validate a JSON body. */
export async function body<T extends z.ZodType>(request: Request, schema: T): Promise<z.infer<T>> {
  const raw = await request.json().catch(() => {
    throw badRequest("The request body must be JSON.");
  });
  return schema.parse(raw);
}

/** Parse query-string parameters. */
export function query<T extends z.ZodType>(request: Request, schema: T): z.infer<T> {
  return schema.parse(Object.fromEntries(new URL(request.url).searchParams));
}

// ---------- rate limiting ----------
// Fixed-window counter per key, in memory. On serverless each instance counts on its own, so this
// slows down brute force from one client rather than being a hard global limit.
const windows = new Map<string, { start: number; count: number }>();

export function rateLimit(request: Request, bucket: string, limit: number, windowMs: number) {
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || request.headers.get("x-real-ip") || "local";
  const key = `${bucket}:${ip}`;
  const now = Date.now();
  const w = windows.get(key);
  if (!w || now - w.start > windowMs) {
    windows.set(key, { start: now, count: 1 });
    if (windows.size > 10_000) for (const [k, v] of windows) if (now - v.start > windowMs) windows.delete(k);
    return;
  }
  if (++w.count > limit) throw new ApiError(429, "rate_limited", "Too many requests. Please wait a moment and try again.");
}
