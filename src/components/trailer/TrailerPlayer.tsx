"use client";

import { Canvas } from "@react-three/fiber";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { DURATION, playhead as defaultPlayhead } from "./timeline";
import { TrailerOverlay } from "./TrailerOverlay";
import { TrailerScene } from "./TrailerScene";

declare global {
  interface Window {
    __trailer?: { readonly ready: boolean; seek: (t: number) => Promise<void>; duration: number };
  }
}

const nextFrame = () => new Promise<void>((r) => requestAnimationFrame(() => r()));
let sceneCreated = false;

interface TrailerShellProps {
  duration: number;
  /** Shared mutable playhead read by the 3D scene each frame. */
  playhead: { t: number };
  aspect: "portrait" | "landscape";
  far?: number;
  /** Called before a recorder captures a frame at time t (e.g. wait for that shot's model). */
  beforeFrame?: (t: number) => Promise<void>;
  scene: (t: number) => ReactNode;
  overlay: (t: number) => ReactNode;
}

/**
 * Plays a trailer in a loop. A recorder can take over with
 * `window.__trailer.seek(t)` to render exact frames (no dropped frames).
 */
export function TrailerShell({ duration, playhead, aspect, far = 200, beforeFrame, scene, overlay }: TrailerShellProps) {
  const [t, setT] = useState(0);
  const manual = useRef(false);

  useEffect(() => {
    let raf = 0;
    const start = performance.now();
    const loop = () => {
      if (!manual.current) {
        const now = ((performance.now() - start) / 1000) % duration;
        playhead.t = now;
        setT(now);
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);

    window.__trailer = {
      get ready() {
        return sceneCreated;
      },
      duration,
      seek: async (time: number) => {
        manual.current = true;
        playhead.t = time;
        flushSync(() => setT(time));
        if (beforeFrame) await beforeFrame(time);
        // two frames: one to render the scene at the new time, one to present it
        await nextFrame();
        await nextFrame();
      },
    };
    return () => cancelAnimationFrame(raf);
  }, [duration, playhead, beforeFrame]);

  return (
    <div className="fixed inset-0 grid place-items-center bg-black">
      <div
        className={`relative max-h-full max-w-full overflow-hidden ${
          aspect === "portrait" ? "aspect-[9/16] h-full" : "aspect-video w-full"
        }`}
      >
        <Canvas
          dpr={[1, 2]}
          gl={{ antialias: false, preserveDrawingBuffer: true, powerPreference: "high-performance" }}
          camera={{ fov: 64, near: 0.1, far, position: [0, 0.5, 14] }}
          onCreated={({ gl }) => {
            gl.localClippingEnabled = true;
            sceneCreated = true;
          }}
        >
          {scene(t)}
        </Canvas>
        {overlay(t)}
      </div>
    </div>
  );
}

/** The vertical Instagram trailer of the demo hall. */
export function TrailerPlayer() {
  return (
    <TrailerShell
      duration={DURATION}
      playhead={defaultPlayhead}
      aspect="portrait"
      scene={(t) => <TrailerScene t={t} />}
      overlay={(t) => <TrailerOverlay t={t} />}
    />
  );
}
