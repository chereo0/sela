"use client";

import { OrbitControls } from "@react-three/drei";
import { useFrame, useThree } from "@react-three/fiber";
import { type ComponentRef, useEffect, useRef } from "react";
import * as THREE from "three";
import { navInput } from "./navInput";
import type { SpotView } from "./spotView";

/** What the walking visitor can collide with, and where they start. */
export interface WalkWorld {
  /** [x, z, yaw] — yaw 0 looks toward −Z */
  start: [number, number, number];
  /** Is the step from → to blocked by a wall / obstacle? */
  blocked: (from: THREE.Vector3, to: THREE.Vector3) => boolean;
  /** Floor height under (x, z), searched downward from `fromY`; null = no floor. */
  floorAt?: (x: number, z: number, fromY: number) => number | null;
  /** Yaw of the most open view from (x, y, z) — used to face visitors down the hall on entry. */
  openYaw?: (x: number, y: number, z: number) => number | null;
}

function findUserData(object: THREE.Object3D | null, key: string): string | null {
  let current = object;
  while (current) {
    const id = current.userData?.[key];
    if (typeof id === "string") return id;
    current = current.parent;
  }
  return null;
}

export const findSpotId = (object: THREE.Object3D | null) => findUserData(object, "spotId");
export const findPortalId = (object: THREE.Object3D | null) => findUserData(object, "portalId");

/** Instantly move the walking visitor (e.g. through a portal to another hall). */
export interface Teleport {
  x: number;
  z: number;
  yaw: number;
  /** true: ignore yaw and face the longest clear view */
  openView: boolean;
  id: number;
}

/**
 * Shifts the rendered view so the focused spot isn't hidden behind the details panel
 * (panel on the right on desktop, at the bottom on mobile).
 */
export function ViewShift({ active }: { active: boolean }) {
  const current = useRef({ x: 0, y: 0 });
  useFrame(({ camera, size }) => {
    const desktop = size.width >= 640;
    const tx = active && desktop ? Math.min(200, size.width * 0.22) : 0;
    const ty = active && !desktop ? size.height * 0.25 : 0;
    const c = current.current;
    c.x += (tx - c.x) * 0.08;
    c.y += (ty - c.y) * 0.08;
    const cam = camera as THREE.PerspectiveCamera;
    if (!active && Math.abs(c.x) < 0.5 && Math.abs(c.y) < 0.5) {
      if (cam.view?.enabled) cam.clearViewOffset();
      return;
    }
    cam.setViewOffset(size.width, size.height, c.x, c.y, size.width, size.height);
  });
  return null;
}

/** Orbit / pan / zoom camera that can smoothly fly to a spot. */
export function OrbitRig({
  view,
  flightId,
  target,
  maxDistance = 40,
}: {
  view: SpotView | null;
  flightId: number;
  /** Initial orbit pivot; on later mounts (e.g. back from walk mode) the pivot is placed this far ahead. */
  target: [number, number, number];
  maxDistance?: number;
}) {
  const controls = useRef<ComponentRef<typeof OrbitControls>>(null);
  const camera = useThree((s) => s.camera);
  const flying = useRef(false);
  const [tx, ty, tz] = target;

  useEffect(() => {
    if (view) flying.current = true;
  }, [view, flightId]);

  useEffect(() => {
    const c = controls.current;
    if (!c) return;
    const dir = new THREE.Vector3();
    camera.getWorldDirection(dir);
    const dist = THREE.MathUtils.clamp(camera.position.distanceTo(new THREE.Vector3(tx, ty, tz)), 6, maxDistance);
    c.target.copy(camera.position).addScaledVector(dir, dist);
    c.update();
    const stop = () => {
      flying.current = false;
    };
    c.addEventListener("start", stop);
    return () => c.removeEventListener("start", stop);
  }, [camera, tx, ty, tz, maxDistance]);

  // keyboard (Venue Hive layout): W/S or ↑/↓ move, A/D strafe, ←/→ turn, E/Q up/down
  const keys = useRef<Record<string, boolean>>({});
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (isTyping()) return;
      keys.current[e.code] = true;
      if (e.code.startsWith("Arrow")) e.preventDefault();
    };
    const up = (e: KeyboardEvent) => {
      keys.current[e.code] = false;
    };
    const clear = () => {
      keys.current = {};
    };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", clear);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", clear);
    };
  }, []);

  useFrame(({ camera }, delta) => {
    const c = controls.current;
    if (!c) return;
    const k = keys.current;
    const axis = (pos: boolean, neg: boolean, pad: number) => THREE.MathUtils.clamp(Number(pos) - Number(neg) + pad, -1, 1);
    const fwd = axis(!!(k.KeyW || k.ArrowUp), !!(k.KeyS || k.ArrowDown), navInput.forward);
    const side = axis(!!k.KeyD, !!k.KeyA, navInput.strafe);
    const turn = axis(!!k.ArrowRight, !!k.ArrowLeft, navInput.turn);
    const lift = axis(!!k.KeyE, !!k.KeyQ, navInput.lift);
    if (fwd || side || turn || lift) moveOrbit(camera, c.target, fwd, side, turn, lift, Math.min(delta, 0.05), !!(k.ShiftLeft || k.ShiftRight));
    if (fwd || side || turn || lift) {
      flying.current = false;
      c.update();
    }
  });

  useFrame(({ camera }, dt) => {
    const c = controls.current;
    if (!c || !view || !flying.current) return;
    const k = 1 - Math.exp(-dt * 3.2);
    camera.position.lerp(view.camera, k);
    c.target.lerp(view.target, k);
    c.update();
    if (camera.position.distanceTo(view.camera) < 0.02 && c.target.distanceTo(view.target) < 0.02) {
      flying.current = false;
    }
  });

  return (
    <OrbitControls
      ref={controls}
      makeDefault
      // no glide: the view stops the moment the drag / scroll stops
      enableDamping={false}
      maxPolarAngle={Math.PI / 2 - 0.03}
      minDistance={1.5}
      maxDistance={maxDistance}
      zoomSpeed={1.2}
      panSpeed={1.2}
      screenSpacePanning={false}
    />
  );
}

/** Pad / keyboard moves in explore mode: glide over the ground, turn on the spot, rise and sink. */
function moveOrbit(camera: THREE.Camera, target: THREE.Vector3, fwd: number, side: number, turn: number, lift: number, dt: number, fast: boolean) {
  const dist = camera.position.distanceTo(target);
  const speed = Math.max(6, dist * 0.7) * (fast ? 2.5 : 1) * dt;
  const dir = new THREE.Vector3().subVectors(target, camera.position).setY(0);
  if (dir.lengthSq() < 1e-6) camera.getWorldDirection(dir).setY(0);
  dir.normalize();
  const right = new THREE.Vector3(-dir.z, 0, dir.x);
  const move = dir.multiplyScalar(fwd * speed).addScaledVector(right, side * speed);
  move.y = lift * speed;
  if (camera.position.y + move.y < 1.2) move.y = 1.2 - camera.position.y;
  camera.position.add(move);
  target.add(move);
  if (turn) {
    // turn the view around the camera itself, like turning your head
    const offset = target.clone().sub(camera.position);
    offset.applyAxisAngle(new THREE.Vector3(0, 1, 0), -turn * 1.1 * dt);
    target.copy(camera.position).add(offset);
  }
}

export interface WalkTarget {
  point: [number, number, number];
  id: number;
}

interface WalkControlsProps {
  /** Floor point the visitor clicked — walk there. */
  walkTarget: WalkTarget | null;
  /** Selected ad's camera view: walk up to stand in front of it and face it (like explore's fly-to). */
  focus: SpotView | null;
  focusId: number;
  world: WalkWorld;
  /** Jump to another place (portal to another hall) */
  teleport?: Teleport | null;
}

const EYE_HEIGHT = 1.7;
const LOOK_SPEED = 0.0035;
// how far in front of a selected ad the visitor stops (metres, on the ground)
const FOCUS_MIN_DIST = 2.5;
const FOCUS_MAX_DIST = 14;

interface Glide {
  fromX: number;
  fromZ: number;
  fromFloor: number;
  toX: number;
  toZ: number;
  toFloor: number;
  t: number;
  duration: number;
}

/**
 * Where to stand to look at a selected ad: on the floor below the view's camera, kept a sensible
 * distance from the ad. Null when there is no floor there (then the visitor only turns to face it).
 */
function standPoint(view: SpotView, world: WalkWorld): { x: number; z: number; floor: number } | null {
  if (!world.floorAt) return null;
  const dx = view.camera.x - view.target.x;
  const dz = view.camera.z - view.target.z;
  const len = Math.hypot(dx, dz);
  if (len < 1e-3) return null;
  const dist = THREE.MathUtils.clamp(len, FOCUS_MIN_DIST, FOCUS_MAX_DIST);
  const x = view.target.x + (dx / len) * dist;
  const z = view.target.z + (dz / len) * dist;
  // search down from just above the view's camera, so ceilings above it don't count as floor
  const floor = world.floorAt(x, z, view.camera.y + 0.5);
  return floor === null ? null : { x, z, floor };
}

function isTyping(): boolean {
  const el = document.activeElement;
  return !!el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT");
}

function angleDiff(a: number, b: number): number {
  return Math.atan2(Math.sin(b - a), Math.cos(b - a));
}

/**
 * First-person walking that works everywhere (no pointer lock):
 * drag to look around, WASD / arrow keys to move, click the floor to walk there.
 */
export function WalkControls({ walkTarget, focus, focusId, world, teleport }: WalkControlsProps) {
  const gl = useThree((s) => s.gl);
  const look = useRef({ yaw: 0, pitch: 0.08, dragging: false, lastX: 0, lastY: 0, ready: false, floor: 0 });
  const keys = useRef<Record<string, boolean>>({});
  const target = useRef<THREE.Vector3 | null>(null);
  const facing = useRef<THREE.Vector3 | null>(null);
  const jump = useRef<Teleport | null>(null);
  const glide = useRef<Glide | null>(null);
  const pendingFocus = useRef<SpotView | null>(null);
  const mountFocusId = useRef(focusId);
  const marker = useRef<THREE.Mesh>(null);

  useEffect(() => {
    target.current = walkTarget ? new THREE.Vector3(...walkTarget.point) : null;
  }, [walkTarget]);

  useEffect(() => {
    jump.current = teleport ?? null;
  }, [teleport]);

  useEffect(() => {
    facing.current = focus ? focus.target.clone() : null;
    glide.current = null;
    // entering walk mode only turns toward the last ad; picking an ad while walking walks up to it
    pendingFocus.current = focus && focusId !== mountFocusId.current ? focus : null;
  }, [focus, focusId]);

  useEffect(() => {
    const el = gl.domElement;
    const l = look.current;
    const down = (e: PointerEvent) => {
      l.dragging = true;
      l.lastX = e.clientX;
      l.lastY = e.clientY;
    };
    const move = (e: PointerEvent) => {
      if (!l.dragging) return;
      const dx = e.clientX - l.lastX;
      const dy = e.clientY - l.lastY;
      l.lastX = e.clientX;
      l.lastY = e.clientY;
      if (dx || dy) {
        facing.current = null;
        glide.current = null;
      }
      l.yaw += dx * LOOK_SPEED;
      l.pitch = THREE.MathUtils.clamp(l.pitch + dy * LOOK_SPEED, -1.2, 1.2);
    };
    const up = () => {
      l.dragging = false;
    };
    const keyDown = (e: KeyboardEvent) => {
      if (isTyping()) return;
      keys.current[e.code] = true;
      if (e.code.startsWith("Arrow")) e.preventDefault();
    };
    const keyUp = (e: KeyboardEvent) => {
      keys.current[e.code] = false;
    };
    const blur = () => {
      keys.current = {};
    };
    el.addEventListener("pointerdown", down);
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("keydown", keyDown);
    window.addEventListener("keyup", keyUp);
    window.addEventListener("blur", blur);
    return () => {
      el.removeEventListener("pointerdown", down);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("keydown", keyDown);
      window.removeEventListener("keyup", keyUp);
      window.removeEventListener("blur", blur);
    };
  }, [gl]);

  useFrame(({ camera }, delta) => {
    const dt = Math.min(delta, 0.05);
    const l = look.current;
    const pos = camera.position;

    if (jump.current) {
      // arrive through a portal: stand on the floor there, facing into the hall
      const j = jump.current;
      jump.current = null;
      l.floor = world.floorAt?.(j.x, j.z, 4) ?? l.floor;
      pos.set(j.x, l.floor + EYE_HEIGHT, j.z);
      // face down the hall (longest clear view); fall back to the portal's suggested direction
      l.yaw = j.openView ? (world.openYaw?.(j.x, l.floor + EYE_HEIGHT, j.z) ?? j.yaw) : j.yaw;
      l.pitch = 0.04;
      l.ready = true; // a portal arrival replaces the default start position
      target.current = null;
      facing.current = null;
      glide.current = null;
    }

    if (!l.ready) {
      const [sx, sz, syaw] = world.start;
      // search from just above head height: ceilings, ducts and trusses must not count as "floor"
      l.floor = world.floorAt?.(sx, sz, 4) ?? 0;
      pos.set(sx, l.floor + EYE_HEIGHT, sz);
      l.yaw = world.openYaw?.(sx, l.floor + EYE_HEIGHT, sz) ?? syaw;
      l.pitch = 0.04;
      l.ready = true;
    }

    // a newly selected ad: glide to a spot in front of it (straight line, like explore's fly-to)
    if (pendingFocus.current) {
      const view = pendingFocus.current;
      pendingFocus.current = null;
      const stand = standPoint(view, world);
      if (stand) {
        const dist = Math.hypot(stand.x - pos.x, stand.z - pos.z);
        glide.current = {
          fromX: pos.x,
          fromZ: pos.z,
          fromFloor: l.floor,
          toX: stand.x,
          toZ: stand.z,
          toFloor: stand.floor,
          t: 0,
          duration: THREE.MathUtils.clamp(dist / 18, 0.6, 2.2),
        };
        target.current = null;
      }
    }

    if (glide.current) {
      const g = glide.current;
      g.t = Math.min(1, g.t + dt / g.duration);
      const e = g.t < 0.5 ? 4 * g.t ** 3 : 1 - (-2 * g.t + 2) ** 3 / 2; // ease in-out
      pos.x = THREE.MathUtils.lerp(g.fromX, g.toX, e);
      pos.z = THREE.MathUtils.lerp(g.fromZ, g.toZ, e);
      l.floor = THREE.MathUtils.lerp(g.fromFloor, g.toFloor, e);
      pos.y = l.floor + EYE_HEIGHT;
      if (g.t >= 1) {
        glide.current = null;
        if (focus) facing.current = focus.target.clone(); // finish turning toward it on arrival
      }
    }

    // turn toward a selected ad
    if (facing.current) {
      const d = facing.current.clone().sub(pos);
      const wantYaw = Math.atan2(-d.x, -d.z);
      const wantPitch = Math.atan2(d.y, Math.hypot(d.x, d.z));
      const k = 1 - Math.exp(-dt * 5);
      l.yaw += angleDiff(l.yaw, wantYaw) * k;
      l.pitch = THREE.MathUtils.lerp(l.pitch, wantPitch, k);
      if (Math.abs(angleDiff(l.yaw, wantYaw)) < 0.002) facing.current = null;
    }

    if (navInput.turn) {
      l.yaw -= navInput.turn * 1.4 * dt;
      facing.current = null;
    }
    camera.rotation.set(l.pitch, l.yaw, 0, "YXZ");

    // movement
    const k = keys.current;
    const forward = THREE.MathUtils.clamp(Number(!!(k.KeyW || k.ArrowUp)) - Number(!!(k.KeyS || k.ArrowDown)) + navInput.forward, -1, 1);
    const strafe = THREE.MathUtils.clamp(Number(!!(k.KeyD || k.ArrowRight)) - Number(!!(k.KeyA || k.ArrowLeft)) + navInput.strafe, -1, 1);
    const speed = (k.ShiftLeft || k.ShiftRight ? 12 : 5) * dt;
    let dx = 0;
    let dz = 0;

    if (forward || strafe) {
      target.current = null;
      glide.current = null; // the visitor takes over
      const sin = Math.sin(l.yaw);
      const cos = Math.cos(l.yaw);
      // forward = (-sin, -cos), right = (cos, -sin)
      dx = -sin * forward + cos * strafe;
      dz = -cos * forward - sin * strafe;
      const len = Math.hypot(dx, dz);
      dx = (dx / len) * speed;
      dz = (dz / len) * speed;
    } else if (target.current) {
      const tx = target.current.x - pos.x;
      const tz = target.current.z - pos.z;
      const dist = Math.hypot(tx, tz);
      if (dist < 0.1) {
        target.current = null;
      } else {
        // long trips across a big hall go faster, then ease in on arrival
        const cruise = THREE.MathUtils.clamp(dist * 0.9, 1.2, 14);
        const step = Math.min(dist, cruise * dt);
        dx = (tx / dist) * step;
        dz = (tz / dist) * step;
      }
    }

    if (dx || dz) {
      const beforeX = pos.x;
      const beforeZ = pos.z;
      // try the full step, then slide along each axis
      const step = new THREE.Vector3(pos.x + dx, pos.y, pos.z + dz);
      if (!world.blocked(pos, step)) pos.copy(step);
      else {
        const sx = new THREE.Vector3(pos.x + dx, pos.y, pos.z);
        if (dx && !world.blocked(pos, sx)) pos.copy(sx);
        const sz = new THREE.Vector3(pos.x, pos.y, pos.z + dz);
        if (dz && !world.blocked(pos, sz)) pos.copy(sz);
      }
      // stuck against a wall while auto-walking → stop
      if (target.current && pos.x === beforeX && pos.z === beforeZ) target.current = null;
      // follow the floor (ramps, raised VIP areas); ignore drops bigger than a step
      const f = world.floorAt?.(pos.x, pos.z, l.floor + 1.2);
      if (f !== undefined && f !== null && Math.abs(f - l.floor) < 1.2) l.floor = f;
    }
    pos.y = THREE.MathUtils.lerp(pos.y, l.floor + EYE_HEIGHT, 0.25);

    if (marker.current) {
      marker.current.visible = !!target.current;
      if (target.current) marker.current.position.set(target.current.x, 0.03, target.current.z);
    }
  });

  return (
    <mesh ref={marker} rotation={[-Math.PI / 2, 0, 0]} visible={false} raycast={() => null}>
      <ringGeometry args={[0.28, 0.4, 40]} />
      <meshBasicMaterial color="#22d3ee" transparent opacity={0.85} toneMapped={false} />
    </mesh>
  );
}
