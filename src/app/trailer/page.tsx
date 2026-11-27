import type { Metadata } from "next";
import { TrailerPlayer } from "@/components/trailer/TrailerPlayer";

export const metadata: Metadata = {
  title: "Sela — Trailer",
  robots: { index: false },
};

/** Scripted 3D promo trailer (vertical 9:16). Rendered to video by the recorder script. */
export default function TrailerPage() {
  return <TrailerPlayer />;
}
