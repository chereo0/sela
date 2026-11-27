import * as THREE from "three";

/** Total trailer length in seconds. */
export const DURATION = 30;

/** Shared, mutable playhead read by the 3D scene every frame. */
export const playhead = { t: 0 };

export const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
/** 0→1 progress of t through [a, b]. */
export const seg = (t: number, a: number, b: number) => clamp01((t - a) / (b - a));
export const easeInOut = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
export const easeOut = (x: number) => 1 - Math.pow(1 - x, 3);
export const easeOutExpo = (x: number) => (x >= 1 ? 1 : 1 - Math.pow(2, -10 * x));
export const lerp = THREE.MathUtils.lerp;

/** Hard cuts between shots — each gets a flash + chromatic hit. */
export const CUTS = [5, 9.5, 10.9, 12.3, 13.7, 15, 20.5, 25];

/** Brightness of the white flash / glitch at a cut (0..1). */
export function cutHit(t: number): number {
  let v = 0;
  for (const c of CUTS) {
    if (t >= c - 0.07 && t < c) v = Math.max(v, (t - (c - 0.07)) / 0.07);
    else if (t >= c) v = Math.max(v, Math.exp(-(t - c) * 11));
  }
  return v;
}

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const path = (...points: THREE.Vector3[]) => new THREE.CatmullRomCurve3(points, false, "centripetal");

export interface Shot {
  start: number;
  end: number;
  fov: number;
  ease: (x: number) => number;
  pos: (p: number) => THREE.Vector3;
  look: (p: number) => THREE.Vector3;
  up?: (p: number) => THREE.Vector3;
}

const LED_MAIN = V(0, 4.6, -14.85);

const s1Pos = path(V(0, 0.45, 14.2), V(0, 0.95, 10.4), V(0, 1.7, 6.2));
const s1Look = path(V(0, 1.0, 0), V(0, 2.6, -8), V(0, 3.8, -14));
const s5Pos = path(V(-15.6, 1.7, 4.05), V(-10.5, 1.75, 4.0), V(-6.2, 1.8, 3.95), V(-2.4, 1.95, 3.1), V(-0.4, 2.15, 0.6));
const s5Look = path(V(-8, 1.8, 4.2), V(-2, 1.9, 4.1), V(1.5, 2.3, 2), V(0.5, 3.8, -8), V(0, 4.5, -14.85));
const s6Pos = path(V(0, 2.1, -2), V(0, 6.5, 5), V(0, 13.2, 13.6));
const s6Look = path(V(0, 3.4, -11), V(0, 2.2, -6), V(0, 0.8, -2.5));

export const SHOTS: Shot[] = [
  // 1 · Ignition — ground-level push down the main aisle as the hall lights up
  { start: 0, end: 5, fov: 64, ease: easeOut, pos: (p) => s1Pos.getPoint(p), look: (p) => s1Look.getPoint(p) },
  // 2 · Crane — sweeping orbit above the whole exhibition floor
  {
    start: 5,
    end: 9.5,
    fov: 56,
    ease: easeInOut,
    pos: (p) => {
      const a = lerp(0.3, -1.0, p);
      const r = lerp(11.5, 12.5, p);
      return V(Math.sin(a) * r, lerp(12.5, 9.5, p), Math.cos(a) * r);
    },
    look: (p) => V(0, lerp(0.5, 1.5, p), lerp(-3, -6, p)),
  },
  // 3a · LED screens — dolly into the main stage screen
  { start: 9.5, end: 10.9, fov: 50, ease: easeOut, pos: (p) => V(0, 2.6, 3).lerp(V(0, 4.1, -4.8), p), look: () => LED_MAIN.clone() },
  // 3b · Hanging banners — low angle looking up from the aisle
  {
    start: 10.9,
    end: 12.3,
    fov: 58,
    ease: easeOut,
    pos: (p) => V(-1.2, 1.1, 4.8).lerp(V(-2.7, 1.5, 2.6), p),
    look: () => V(-7, 6.0, -2),
  },
  // 3c · Poster stands — tight orbit around the stand
  {
    start: 12.3,
    end: 13.7,
    fov: 52,
    ease: easeInOut,
    pos: (p) => {
      const a = lerp(-0.45, 0.95, p);
      return V(-4.5 + Math.sin(a) * 2.4, 1.55, 5 + Math.cos(a) * 2.4);
    },
    look: () => V(-4.5, 1.3, 5),
  },
  // 3d · Floor graphics — top-down spin
  {
    start: 13.7,
    end: 15,
    fov: 50,
    ease: easeOut,
    pos: (p) => V(0, lerp(7, 5.2, p), 10.001),
    look: () => V(0, 0, 10),
    up: (p) => {
      const a = lerp(0, Math.PI * 0.6, p);
      return V(Math.sin(a), 0, -Math.cos(a));
    },
  },
  // 4 · Brand reveal — slow push toward the main screen
  {
    start: 15,
    end: 20.5,
    fov: 54,
    ease: easeInOut,
    pos: (p) => V(0, 2.5, 7.5).lerp(V(0, 3.4, 0), p),
    look: (p) => V(0, 4.1, -14.85).lerp(LED_MAIN, p),
  },
  // 5 · Walk — glide through a booth aisle, turning to the stage
  { start: 20.5, end: 25, fov: 68, ease: (x) => x, pos: (p) => s5Pos.getPoint(p), look: (p) => s5Look.getPoint(p) },
  // 6 · Finale — pull back and rise over the hall
  { start: 25, end: 30, fov: 60, ease: easeInOut, pos: (p) => s6Pos.getPoint(p), look: (p) => s6Look.getPoint(p) },
];

export function shotAt(t: number): Shot {
  return SHOTS.find((s) => t >= s.start && t < s.end) ?? SHOTS[SHOTS.length - 1];
}

/** Which spot is featured (highlighted) at time t. */
export function featuredSpot(t: number): string | null {
  if (t >= 9.5 && t < 10.9) return "AD_LED_01";
  if (t >= 10.9 && t < 12.3) return "AD_HANG_01";
  if (t >= 12.3 && t < 13.7) return "AD_POSTER_01";
  if (t >= 13.7 && t < 15) return "AD_FLOOR_01";
  return null;
}

/** Hall light level: dark → flickering ignition → full. */
export function stripOn(t: number, index: number): number {
  const on = 0.75 + index * 0.32;
  if (t < on) return 0;
  const k = t - on;
  if ((k > 0.05 && k < 0.1) || (k > 0.17 && k < 0.21)) return 0.15; // flicker
  return 1;
}

export function ambientLevel(t: number): number {
  return lerp(0.04, 1, easeOut(seg(t, 0.9, 2.6)));
}

/** Beat pulse for the finale (120 bpm). */
export function beat(t: number): number {
  if (t < 25) return 0;
  const k = (t - 25) % 0.5;
  return Math.exp(-k * 9);
}
