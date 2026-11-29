"use client";

import { type ReactNode, useEffect, useState } from "react";

/**
 * Weak-graphics fallback: on devices that can't render the venue smoothly, show a cloud-GPU
 * stream of the same site (Vagon Streams) instead of rendering it locally.
 *
 * Off until NEXT_PUBLIC_STREAM_URL is set. Override with ?render=local or ?render=stream
 * (remembered per browser). The streaming machine itself opens the site with ?render=local,
 * so it never streams itself.
 */
const STREAM_URL = process.env.NEXT_PUBLIC_STREAM_URL;
const PREF_KEY = "sela-render";

type Mode = "pending" | "local" | "stream";

const SOFTWARE = /swiftshader|llvmpipe|softpipe|software|basic render|microsoft basic/i;
// older chips that struggle with shadows + SSAO at this scene size: Intel "HD Graphics" and
// "UHD Graphics 6xx" (Gen9, 2015-2020), low-end phone GPUs. Newer Intel iGPUs ("UHD Graphics"
// with no number, Iris Xe, Arc) render the venue fine, so they stay local.
const WEAK_GPU = /intel.*(\bhd graphics|uhd graphics 6\d\d)|mali-[gt]\d{1,2}\b|adreno.*\b[3-5]\d\d\b|powervr/i;

function gpuName(): string | null {
  try {
    const canvas = document.createElement("canvas");
    const gl = (canvas.getContext("webgl2") ?? canvas.getContext("webgl")) as WebGLRenderingContext | null;
    if (!gl) return null;
    const ext = gl.getExtension("WEBGL_debug_renderer_info");
    const name = String(ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
    gl.getExtension("WEBGL_lose_context")?.loseContext();
    return name;
  } catch {
    return null;
  }
}

function isWeakDevice(): boolean {
  const gpu = gpuName();
  if (!gpu) return true; // no WebGL at all
  if (SOFTWARE.test(gpu) || WEAK_GPU.test(gpu)) return true;
  const nav = navigator as Navigator & { deviceMemory?: number };
  if (nav.deviceMemory !== undefined && nav.deviceMemory < 4) return true;
  if (navigator.hardwareConcurrency > 0 && navigator.hardwareConcurrency <= 2) return true;
  return false;
}

function readPref(): Mode | null {
  try {
    const q = new URLSearchParams(window.location.search).get("render");
    if (q === "local" || q === "stream") {
      window.localStorage.setItem(PREF_KEY, q);
      return q;
    }
    const saved = window.localStorage.getItem(PREF_KEY);
    return saved === "local" || saved === "stream" ? saved : null;
  } catch {
    return null;
  }
}

function setPref(mode: Mode) {
  try {
    window.localStorage.setItem(PREF_KEY, mode);
  } catch {
    /* storage unavailable — choice lasts for this page view */
  }
}

export function StreamGate({ children }: { children: ReactNode }) {
  const [mode, setMode] = useState<Mode>(STREAM_URL ? "pending" : "local");

  useEffect(() => {
    if (!STREAM_URL) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- device check needs the browser
    setMode(readPref() ?? (isWeakDevice() ? "stream" : "local"));
  }, []);

  if (mode === "pending") return null; // don't start the 100 MB model download until decided
  if (mode === "local" || !STREAM_URL) return <>{children}</>;

  return (
    <div className="fixed inset-0 bg-black">
      <iframe
        src={STREAM_URL}
        title="Sela venue (cloud stream)"
        className="h-full w-full border-0"
        allow="autoplay; fullscreen; clipboard-read; clipboard-write; gamepad; microphone; keyboard-map"
        allowFullScreen
      />
      <button
        onClick={() => {
          setPref("local");
          setMode("local");
        }}
        className="absolute bottom-3 left-3 rounded-lg bg-black/60 px-3 py-1.5 text-xs text-white/80 backdrop-blur hover:text-white"
      >
        Render on this device instead
      </button>
    </div>
  );
}
