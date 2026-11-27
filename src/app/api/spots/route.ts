import { getAdTypes, getSpots } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET() {
  const [adTypes, spots] = await Promise.all([getAdTypes(), getSpots()]);
  return Response.json({ adTypes, spots });
}
