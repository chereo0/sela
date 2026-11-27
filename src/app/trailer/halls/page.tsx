import type { Metadata } from "next";
import { HallsTrailerPlayer } from "@/components/trailer/halls/HallsTrailerPlayer";

export const metadata: Metadata = {
  title: "Sela — Halls Preview",
  robots: { index: false },
};

/** Landscape progress-preview trailer of the three real halls (rendered to video by the recorder). */
export default function HallsTrailerPage() {
  return <HallsTrailerPlayer />;
}
