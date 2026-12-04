"use client";

import { createBrowserClient } from "@supabase/ssr";
import { useCallback, useEffect, useRef, useState } from "react";

/** A spot as the database has it now: size, price and booking state (see /api/spots). */
export interface LiveSpot {
  /** database id */
  id: string;
  /** 3D catalog id (VenueSpot.id) */
  spotId: string;
  name: string;
  width: number;
  height: number;
  baseWidth: number;
  baseHeight: number;
  area: number;
  pricingModel: "FIXED" | "PER_SQM";
  price: number;
  pricePerSquareMeter: number | null;
  status: "AVAILABLE" | "RESERVED" | "BOOKED" | "UNAVAILABLE";
  /** public: the advertiser of a confirmed booking */
  companyName?: string | null;
  /** admins only: the booking holding the spot */
  booking?: { id: string; bookingReference: string; status: "PENDING" | "CONFIRMED"; companyName: string } | null;
}

export interface Viewer {
  role: "ADMIN" | "CLIENT";
  name: string;
}

async function getData<T>(url: string): Promise<T | null> {
  const res = await fetch(url, { cache: "no-store" });
  if (!res.ok) return null;
  const json = (await res.json()) as { data?: T };
  return json.data ?? null;
}

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

/**
 * Live spot data for the 3D view, kept fresh by Supabase Realtime: the server broadcasts on the
 * "venue" channel after every spot or booking change, and we re-fetch (admins get the admin view).
 * Without a database the map stays empty and the venue shows its built-in catalog.
 */
export function useLiveSpots() {
  const [spots, setSpots] = useState<Map<string, LiveSpot>>(new Map());
  const [viewer, setViewer] = useState<Viewer | null>(null);
  const timer = useRef<number | undefined>(undefined);

  const reload = useCallback(async () => {
    const [me, list] = await Promise.all([getData<Viewer | null>("/api/auth/me"), getData<LiveSpot[]>("/api/spots")]);
    setViewer(me);
    if (list) setSpots(new Map(list.map((s) => [s.spotId, s])));
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- initial data fetch
    void reload();
    if (!supabaseUrl || !supabaseKey) return;
    const supabase = createBrowserClient(supabaseUrl, supabaseKey);
    const soon = () => {
      // several changes in a row (a multi-spot booking) → one re-fetch
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => void reload(), 400);
    };
    const channel = supabase.channel("venue").on("broadcast", { event: "*" }, soon).subscribe();
    return () => {
      window.clearTimeout(timer.current);
      void supabase.removeChannel(channel);
    };
  }, [reload]);

  return { spots, viewer, reload };
}
