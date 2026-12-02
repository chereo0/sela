import "server-only";

/**
 * Live updates through Supabase Realtime (broadcast), sent only AFTER the database change is
 * committed. Two channels:
 *  - "venue" (everyone): spot changes, with public fields only
 *  - "admin" (admin screens): booking/company/dashboard changes, ids only — the admin UI then
 *    re-fetches through the authenticated API, so no private data goes over the open channel.
 */
type Channel = "spot" | "admin";
const TOPIC: Record<Channel, string> = { spot: "venue", admin: "admin" };

export async function publish(channel: Channel, payload: { event: string } & Record<string, unknown>) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return; // realtime not configured: clients still get fresh data on their next load
  try {
    // Realtime's HTTP broadcast endpoint: no socket needed from a serverless function
    const res = await fetch(`${url}/realtime/v1/api/broadcast`, {
      method: "POST",
      headers: { "Content-Type": "application/json", apikey: key, Authorization: `Bearer ${key}` },
      body: JSON.stringify({ messages: [{ topic: TOPIC[channel], event: payload.event, payload }] }),
    });
    if (!res.ok) console.warn("[realtime] broadcast failed", res.status);
  } catch (err) {
    console.warn("[realtime] broadcast failed", err);
  }
}
