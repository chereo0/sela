"use client";

import { TrailerShell } from "../TrailerPlayer";
import { HallsTrailerOverlay } from "./HallsTrailerOverlay";
import { HallsTrailerScene, loadedHalls } from "./HallsTrailerScene";
import { DURATION, playhead, shotAt } from "./timeline";

/** Before capturing a frame, make sure that shot's hall model is loaded. */
async function waitForHall(t: number) {
  const hall = shotAt(t).hall;
  const start = performance.now();
  while (!loadedHalls.has(hall) && performance.now() - start < 90000) {
    await new Promise((r) => setTimeout(r, 50));
  }
}

export function HallsTrailerPlayer() {
  return (
    <TrailerShell
      duration={DURATION}
      playhead={playhead}
      aspect="landscape"
      far={3000}
      beforeFrame={waitForHall}
      scene={(t) => <HallsTrailerScene t={t} />}
      overlay={(t) => <HallsTrailerOverlay t={t} />}
    />
  );
}
