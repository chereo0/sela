import * as THREE from "three";
import { HALL_LIST } from "@/lib/hall-list";
import { HALL_SPOTS } from "@/lib/hall-spots";
import type { AdSpot } from "@/lib/types";
import { spotView } from "../../venue/spotView";
import { easeInOut, easeOut, lerp, seg } from "../timeline";

/** Landscape "progress preview" trailer built from the real halls. */
export const DURATION = 42;
export const playhead = { t: 0 };

export type HallId = "hall1" | "hall2" | "hall3";

/** Eye-level routes found in each hall by scripts/blender/routes.py */
const ROUTES: Record<HallId, { from: [number, number, number]; to: [number, number, number] }> = {
  hall1: { from: [86.75, 2.54, 77.05], to: [23.31, 3.14, 47.47] },
  hall2: { from: [46.55, 3.09, -96.95], to: [34.96, 3.69, -100.06] },
  hall3: { from: [0.1, 2.31, 2.4], to: [18.22, 2.91, -65.21] },
};

export const HALL_INFO = Object.fromEntries(HALL_LIST.map((h) => [h.id, h])) as Record<HallId, (typeof HALL_LIST)[number]>;
export const SPOTS_BY_HALL: Record<HallId, AdSpot[]> = {
  hall1: HALL_SPOTS.filter((s) => s.hallId === "hall1"),
  hall2: HALL_SPOTS.filter((s) => s.hallId === "hall2"),
  hall3: HALL_SPOTS.filter((s) => s.hallId === "hall3"),
};
const spot = (id: string) => {
  const s = HALL_SPOTS.find((x) => x.id === id);
  if (!s) throw new Error(`trailer: spot ${id} missing`);
  return s;
};

export const CUTS = [6, 11, 16, 20, 25, 30.5, 31.65, 32.8, 34];

export function cutHit(t: number): number {
  let v = 0;
  for (const c of CUTS) {
    if (t >= c - 0.07 && t < c) v = Math.max(v, (t - (c - 0.07)) / 0.07);
    else if (t >= c) v = Math.max(v, Math.exp(-(t - c) * 11));
  }
  return v;
}

const V = (a: [number, number, number] | THREE.Vector3) => (a instanceof THREE.Vector3 ? a.clone() : new THREE.Vector3(...a));

export interface Shot {
  start: number;
  end: number;
  hall: HallId;
  /** show roof / ceiling (interior) or cut it away (aerial) */
  roof: boolean;
  fov: number;
  ease: (x: number) => number;
  pos: (p: number) => THREE.Vector3;
  look: (p: number) => THREE.Vector3;
  up?: (p: number) => THREE.Vector3;
  /** scanner build-up: [start, end] seconds */
  reveal?: [number, number];
}

/** Orbit around the hall's explore target, starting from its explore camera. */
function orbit(hall: HallId, sweep: [number, number], dist: [number, number], lift: [number, number]) {
  const { camera, target } = HALL_INFO[hall].explore;
  const tgt = V(target);
  const rel = V(camera).sub(tgt);
  const flat = Math.hypot(rel.x, rel.z);
  const a0 = Math.atan2(rel.x, rel.z);
  return {
    pos: (p: number) => {
      const a = a0 + lerp(sweep[0], sweep[1], p);
      const d = flat * lerp(dist[0], dist[1], p);
      return new THREE.Vector3(tgt.x + Math.sin(a) * d, rel.y * lerp(lift[0], lift[1], p), tgt.z + Math.cos(a) * d);
    },
    look: () => tgt.clone(),
  };
}

/** Eye-level glide along the hall's route. */
function glide(hall: HallId, portion: number) {
  const from = V(ROUTES[hall].from);
  const to = from.clone().lerp(V(ROUTES[hall].to), portion);
  const dir = to.clone().sub(from).setY(0).normalize();
  return {
    pos: (p: number) => from.clone().lerp(to, p),
    look: (p: number) => from.clone().lerp(to, p).addScaledVector(dir, 25).add(new THREE.Vector3(0, 0.9, 0)),
  };
}

/** Push in on an ad spot from `far`× to 1× its standard viewing distance. */
function pushIn(id: string, far: number, near = 1) {
  const v = spotView(spot(id));
  const off = v.camera.clone().sub(v.target);
  return {
    pos: (p: number) => v.target.clone().addScaledVector(off, lerp(far, near, p)),
    look: () => v.target.clone(),
  };
}

const LED = "H3_LED_01";
const COLUMN = "H3_COLUMN_03";
const HANGING = "H1_HANG_02";
const FLOOR = "H3_FLOOR_02";

const hang = spot(HANGING);
const hangPos = V(hang.position);
const hangNormal = new THREE.Vector3(Math.sin(hang.rotationY), 0, Math.cos(hang.rotationY));
const floor = spot(FLOOR);

export const SHOTS: Shot[] = [
  { start: 0, end: 6, hall: "hall1", roof: false, fov: 50, ease: easeInOut, reveal: [0.5, 4.6], ...orbit("hall1", [-0.35, 0.25], [1.05, 0.85], [1.0, 0.8]) },
  { start: 6, end: 11, hall: "hall1", roof: true, fov: 64, ease: (x) => x, ...glide("hall1", 0.7) },
  { start: 11, end: 16, hall: "hall2", roof: false, fov: 50, ease: easeInOut, reveal: [11.3, 14.6], ...orbit("hall2", [0.4, -0.2], [0.7, 0.55], [0.72, 0.6]) },
  { start: 16, end: 20, hall: "hall2", roof: true, fov: 62, ease: easeOut, ...pushIn("H2_LED_01", 3.4, 1.6) },
  { start: 20, end: 25, hall: "hall3", roof: false, fov: 50, ease: easeInOut, reveal: [20.3, 23.2], ...orbit("hall3", [-0.3, 0.3], [1.0, 0.85], [1.0, 0.85]) },
  { start: 25, end: 30.5, hall: "hall3", roof: true, fov: 52, ease: easeInOut, ...pushIn(LED, 2.6, 1.05) },
  { start: 30.5, end: 31.65, hall: "hall3", roof: true, fov: 52, ease: easeOut, ...pushIn(COLUMN, 2.2, 1.1) },
  {
    start: 31.65,
    end: 32.8,
    hall: "hall1",
    roof: true,
    fov: 60,
    ease: easeOut,
    pos: (p) => hangPos.clone().addScaledVector(hangNormal, lerp(9, 6.5, p)).setY(hangPos.y - lerp(7.4, 6.4, p)),
    look: () => hangPos.clone(),
  },
  {
    start: 32.8,
    end: 34,
    hall: "hall3",
    roof: true,
    fov: 50,
    ease: easeOut,
    pos: (p) => new THREE.Vector3(floor.position[0], floor.position[1] + lerp(9, 6, p), floor.position[2] + 0.001),
    look: () => V(floor.position),
    up: (p) => {
      const a = lerp(0, Math.PI * 0.6, p);
      return new THREE.Vector3(Math.sin(a), 0, -Math.cos(a));
    },
  },
  { start: 34, end: 42.01, hall: "hall3", roof: false, fov: 48, ease: easeInOut, ...orbit("hall3", [0.5, -0.4], [0.75, 1.25], [0.75, 1.15]) },
];

export function shotAt(t: number): Shot {
  return SHOTS.find((s) => t >= s.start && t < s.end) ?? SHOTS[SHOTS.length - 1];
}

/** Height of the scanner plane (everything above is clipped away). Infinity = fully built. */
export function scanHeight(t: number, shot: Shot): number {
  if (!shot.reveal) return Infinity;
  const [a, b] = shot.reveal;
  if (t >= b) return Infinity;
  const height = HALL_INFO[shot.hall].size[1];
  return lerp(-0.2, height + 1.5, easeInOut(seg(t, a, b)));
}

/** Which spot is the hero of the current moment. */
export function featuredSpot(t: number): string | null {
  if (t >= 25 && t < 30.5) return LED;
  if (t >= 30.5 && t < 31.65) return COLUMN;
  if (t >= 31.65 && t < 32.8) return HANGING;
  if (t >= 32.8 && t < 34) return FLOOR;
  return null;
}

export const BRAND_SPOT = spot(LED);
export const BRAND_REVEAL: [number, number] = [26.6, 27.8];
