"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { DRACOLoader } from "three/examples/jsm/loaders/DRACOLoader.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import type { VenueSpot } from "@/lib/venue";
import { MODEL_SHIFT } from "@/lib/venue-catalog";
import { SPOT_STATES } from "./adSurface";

/**
 * Venue Hive's hall map: a top-down picture of the hall floor (rendered in the browser from a
 * small map model) with a marker per ad space. Markers appear when a space is open, picked or
 * in the cart — or all of them while multi-select is on. Click a marker to open that space.
 */

interface MapImage {
  url: string;
  w: number;
  h: number;
  rect: { minX: number; maxX: number; minZ: number; maxZ: number };
}

interface Bounds {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

const FLOOR = /floor|land|ground/i;
const MINI = { w: 196, h: 120, posterW: 3, posterH: 7, screenW: 7, screenH: 4, rx: 1 };
const BIG = { w: 720, h: 460, posterW: 8, posterH: 18, screenW: 18, screenH: 10, rx: 2.5 };
const cache = new Map<string, Promise<MapImage>>();

const norm = (s: unknown) => String(s ?? "").trim().toLowerCase();
const loose = (s: unknown) => norm(s).replace(/[_-]+/g, " ").replace(/\s+/g, " ").trim();

function renderMap(urls: string[], hidden: string[], spots: Bounds | null): Promise<MapImage> {
  const key = `${urls.join("|")}::${hidden.join("|")}::${spots ? [spots.minX, spots.maxX, spots.minZ, spots.maxZ].map((v) => v.toFixed(2)).join(",") : ""}`;
  let job = cache.get(key);
  if (!job) {
    job = drawMap(urls, hidden, spots);
    cache.set(key, job);
    job.catch(() => cache.delete(key));
  }
  return job;
}

async function drawMap(urls: string[], hidden: string[], spots: Bounds | null): Promise<MapImage> {
  const draco = new DRACOLoader().setDecoderPath("/draco/");
  const loader = new GLTFLoader().setDRACOLoader(draco);
  const root = new THREE.Group();
  try {
    for (const url of urls) {
      const gltf = await loader.loadAsync(url);
      gltf.scene.position.set(...MODEL_SHIFT);
      root.add(gltf.scene);
    }
  } finally {
    draco.dispose();
  }
  // spaces the venue team hid from the map
  const hide = new Set(hidden.flatMap((n) => [norm(n), loose(n)]));
  if (hide.size) {
    const drop: THREE.Object3D[] = [];
    root.traverse((o) => {
      if (hide.has(norm(o.name)) || hide.has(loose(o.name))) drop.push(o);
    });
    for (const o of drop) o.parent?.remove(o);
  }
  // keep just the floor plan when the model has one
  const floors: THREE.Mesh[] = [];
  const rest: THREE.Mesh[] = [];
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    let isFloor = false;
    for (let p: THREE.Object3D | null = m; p && !isFloor; p = p.parent) isFloor = FLOOR.test(p.name);
    (isFloor ? floors : rest).push(m);
  });
  if (floors.length) for (const m of rest) m.parent?.remove(m);
  root.updateMatrixWorld(true);

  const box = new THREE.Box3().setFromObject(root);
  const x0 = Math.min(box.min.x, spots?.minX ?? Infinity), x1 = Math.max(box.max.x, spots?.maxX ?? -Infinity);
  const z0 = Math.min(box.min.z, spots?.minZ ?? Infinity), z1 = Math.max(box.max.z, spots?.maxZ ?? -Infinity);
  const padX = 0.04 * (x1 - x0), padZ = 0.04 * (z1 - z0);
  const rect = { minX: x0 - padX, maxX: x1 + padX, minZ: z0 - padZ, maxZ: z1 + padZ };
  const spanX = rect.maxX - rect.minX, spanZ = rect.maxZ - rect.minZ;
  const cx = (rect.minX + rect.maxX) / 2, cz = (rect.minZ + rect.maxZ) / 2;
  const aspect = spanX / spanZ;
  const w = aspect >= 1 ? 1600 : Math.round(1600 * aspect);
  const h = aspect >= 1 ? Math.round(1600 / aspect) : 1600;

  const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true });
  try {
    renderer.setSize(w, h, false);
    renderer.setPixelRatio(1);
    renderer.setClearColor(0x000000, 0);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    const scene = new THREE.Scene();
    scene.add(root);
    scene.add(new THREE.HemisphereLight(0xffffff, 0x404040, 1.15));
    scene.add(new THREE.AmbientLight(0xffffff, 0.35));
    const sun = new THREE.DirectionalLight(0xffffff, 1.1);
    sun.position.set(cx + 0.15 * spanX, box.max.y + Math.max(spanX, spanZ), cz - 0.1 * spanZ);
    sun.target.position.set(cx, 0, cz);
    scene.add(sun, sun.target);
    const height = box.max.y + Math.max(spanX, spanZ) + 10;
    const cam = new THREE.OrthographicCamera(-spanX / 2, spanX / 2, spanZ / 2, -spanZ / 2, 0.1, height - box.min.y + 1000);
    cam.position.set(cx, height, cz);
    cam.up.set(0, 0, -1);
    cam.lookAt(cx, 0, cz);
    renderer.render(scene, cam);
    const url = renderer.domElement.toDataURL("image/png");
    root.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      m.geometry.dispose();
      for (const mat of Array.isArray(m.material) ? m.material : [m.material]) mat.dispose();
    });
    return { url, w, h, rect };
  } finally {
    renderer.dispose();
    renderer.forceContextLoss();
  }
}

/** Venue Hive's layout: turn the hall so its long axis runs across the map, then fit it in. */
function makeProjector(points: [number, number][], W: number, H: number, angleDeg: number | null, rect: Bounds | null) {
  if (!points.length) return (): [number, number] => [W / 2, H / 2];
  const n = points.length;
  const mx = points.reduce((s, p) => s + p[0], 0) / n;
  const mz = points.reduce((s, p) => s + p[1], 0) / n;
  let angle: number;
  if (angleDeg !== null) angle = (angleDeg * Math.PI) / 180;
  else {
    let sxx = 0, szz = 0, sxz = 0;
    for (const [x, z] of points) {
      sxx += (x - mx) ** 2;
      szz += (z - mz) ** 2;
      sxz += (x - mx) * (z - mz);
    }
    angle = 0.5 * Math.atan2(2 * sxz, sxx - szz);
  }
  const cos = Math.cos(angle), sin = Math.sin(angle);
  const rot = (x: number, z: number): [number, number] => {
    const r = x - mx, q = z - mz;
    return [r * cos + q * sin, -r * sin + q * cos];
  };
  let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
  const grow = (x: number, z: number) => {
    const [u, v] = rot(x, z);
    u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v);
  };
  for (const [x, z] of points) grow(x, z);
  if (rect) {
    grow(rect.minX, rect.minZ);
    grow(rect.maxX, rect.minZ);
    grow(rect.minX, rect.maxZ);
    grow(rect.maxX, rect.maxZ);
  }
  const spanU = Math.max(u1 - u0, 20), spanV = Math.max(v1 - v0, 20);
  const margin = rect ? 0.02 : 0.13;
  const pu = spanU * margin, pv = spanV * margin;
  const totalU = spanU + 2 * pu, totalV = spanV + 2 * pv;
  const scale = Math.min(W / totalU, H / totalV);
  const ox = (W - totalU * scale) / 2, oy = (H - totalV * scale) / 2;
  return (x: number, z: number): [number, number] => {
    const [u, v] = rot(x, z);
    return [ox + (u - u0 + pu) * scale, oy + (v - v0 + pv) * scale];
  };
}

interface HallMapProps {
  title: string;
  mapUrls: string[];
  hidden: string[];
  angleDeg: number | null;
  /** spots in site coordinates */
  spots: VenueSpot[];
  activeId: string | null;
  picked: Set<string>;
  reveal: boolean;
  activeZone: string | null;
  expanded: boolean;
  onExpand: () => void;
  onCollapse: () => void;
  onSpotClick: (id: string) => void;
}

export function HallMap(p: HallMapProps) {
  const size = p.expanded ? BIG : MINI;
  const bounds = useMemo<Bounds | null>(() => {
    if (!p.spots.length) return null;
    const xs = p.spots.map((s) => s.position[0]), zs = p.spots.map((s) => s.position[2]);
    return { minX: Math.min(...xs), maxX: Math.max(...xs), minZ: Math.min(...zs), maxZ: Math.max(...zs) };
  }, [p.spots]);
  const key = p.mapUrls.join("|");
  const [image, setImage] = useState<{ key: string; img: MapImage } | null>(null);
  const hiddenKey = p.hidden.join("|");
  useEffect(() => {
    let live = true;
    renderMap(key.split("|"), hiddenKey ? hiddenKey.split("|") : [], bounds)
      .then((img) => live && setImage({ key, img }))
      .catch((e) => console.error("[hall map] render failed:", e));
    return () => {
      live = false;
    };
  }, [key, hiddenKey, bounds]);
  const img = image?.key === key ? image.img : null;

  const project = useMemo(
    () => makeProjector(p.spots.map((s) => [s.position[0], s.position[2]]), size.w, size.h, p.angleDeg, img?.rect ?? null),
    [p.spots, size.w, size.h, p.angleDeg, img],
  );

  // image placement: where the picture's corners land on the map
  const transform = useMemo(() => {
    if (!img) return null;
    const [ax, ay] = project(img.rect.minX, img.rect.minZ);
    const [bx, by] = project(img.rect.maxX, img.rect.minZ);
    const [cx, cy] = project(img.rect.minX, img.rect.maxZ);
    return `matrix(${(bx - ax) / img.w} ${(by - ay) / img.w} ${(cx - ax) / img.h} ${(cy - ay) / img.h} ${ax} ${ay})`;
  }, [img, project]);

  // expanded map zooms to the chosen zone
  const zoneBox = useMemo(() => {
    if (!p.expanded || !p.activeZone) return null;
    const pts = p.spots.filter((s) => s.zone === p.activeZone).map((s) => project(s.position[0], s.position[2]));
    if (!pts.length) return null;
    const xs = pts.map((q) => q[0]), ys = pts.map((q) => q[1]);
    const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
    const mx = Math.max((x1 - x0) * 0.55, 40), my = Math.max((y1 - y0) * 0.55, 30);
    // grow to the map's own shape so nothing is squeezed, then keep it on the map
    let w = x1 - x0 + 2 * mx, h = y1 - y0 + 2 * my;
    const aspect = size.w / size.h;
    if (w / h < aspect) w = h * aspect;
    else h = w / aspect;
    w = Math.min(w, size.w);
    h = Math.min(h, size.h);
    const x = THREE.MathUtils.clamp((x0 + x1) / 2 - w / 2, 0, size.w - w);
    const y = THREE.MathUtils.clamp((y0 + y1) / 2 - h / 2, 0, size.h - h);
    return { x, y, w, h };
  }, [p.expanded, p.activeZone, p.spots, project, size.w, size.h]);
  const viewBox = useAnimatedBox(zoneBox ?? { x: 0, y: 0, w: size.w, h: size.h });

  return (
    <div
      className={`hall-map relative overflow-hidden border border-white/10 bg-[rgba(6,10,22,0.9)] shadow-[0_8px_36px_rgba(0,0,0,0.6)] backdrop-blur-xl ${
        p.expanded ? "rounded-2xl" : "w-[200px] rounded-[11px]"
      }`}
    >
      <div className={`flex items-center justify-between border-b border-white/[0.07] ${p.expanded ? "px-3.5 py-2" : "px-2 py-[5px]"}`}>
        <span className={`font-bold uppercase tracking-[0.08em] text-white/70 ${p.expanded ? "text-[11px]" : "text-[9px]"}`}>{p.title}</span>
        <button
          type="button"
          onClick={p.expanded ? p.onCollapse : p.onExpand}
          title={p.expanded ? "Collapse" : "Expand map"}
          aria-label={p.expanded ? "Collapse map" : "Expand map"}
          className="flex items-center rounded-md border border-white/15 bg-white/[0.08] px-1.5 py-0.5 text-[11px] leading-snug text-white/65 hover:text-white"
        >
          {p.expanded ? "↙" : "⤢"}
        </button>
      </div>
      <div className={`relative ${p.expanded ? "px-2.5 pb-1.5 pt-2" : "px-[5px] py-1"}`}>
        <svg viewBox={`${viewBox.x} ${viewBox.y} ${viewBox.w} ${viewBox.h}`} width={size.w} height={size.h} className={`block max-w-full ${p.expanded ? "overflow-hidden" : "overflow-visible"}`}>
          {img && transform && <image href={img.url} x={0} y={0} width={img.w} height={img.h} preserveAspectRatio="none" transform={transform} />}
          {p.spots.map((s) => {
            const [x, y] = project(s.position[0], s.position[2]);
            return (
              <Marker
                key={s.id}
                x={x}
                y={y}
                size={size}
                poster={s.format === "branding"}
                active={s.id === p.activeId}
                picked={p.picked.has(s.id)}
                booked={s.status === "booked"}
                reveal={p.reveal}
                onClick={() => p.onSpotClick(s.id)}
              />
            );
          })}
        </svg>
      </div>
      {p.expanded && <Legend />}
    </div>
  );
}

function Marker({
  x,
  y,
  size,
  poster,
  active,
  picked,
  booked,
  reveal,
  onClick,
}: {
  x: number;
  y: number;
  size: typeof MINI;
  poster: boolean;
  active: boolean;
  picked: boolean;
  booked: boolean;
  reveal: boolean;
  onClick: () => void;
}) {
  const [w, h] = poster ? [size.posterW, size.posterH] : [size.screenW, size.screenH];
  const r = size.rx;
  const shown = active || picked || booked || reveal;
  const color = active ? SPOT_STATES.active.color : booked ? "#64748b" : SPOT_STATES.neutral.color;
  const opacity = !shown ? 0 : active ? 1 : booked ? 0.48 : reveal && !picked ? 0.5 : 0.82;
  return (
    <g transform={`translate(${x},${y})`} onClick={shown ? onClick : undefined} style={shown ? { cursor: "pointer" } : undefined} pointerEvents={shown ? "auto" : "none"}>
      {shown && <rect x={-w / 2 - 6} y={-h / 2 - 6} width={w + 12} height={h + 12} rx={r + 3} fill="transparent" />}
      <rect x={-w / 2} y={-h / 2} width={w} height={h} rx={r} fill={color} opacity={opacity} />
      {booked && <line x1={-w / 2} y1={h / 2} x2={w / 2} y2={-h / 2} stroke="rgba(255,255,255,0.6)" strokeWidth={1} opacity={0.8} />}
      {picked && (
        <>
          <rect x={-w / 2 - 3} y={-h / 2 - 3} width={w + 6} height={h + 6} rx={r + 2} fill="none" stroke={SPOT_STATES.in_cart.color} strokeWidth={1.8} />
          <g transform={`translate(${w / 2 + 1.5},${-h / 2 - 1.5})`}>
            <circle r={3.5} fill={SPOT_STATES.in_cart.color} />
            <path d="M-1.6,0 L-0.3,1.3 L1.6,-1.3" stroke="#1a1a1a" strokeWidth={0.9} fill="none" strokeLinecap="round" strokeLinejoin="round" />
          </g>
        </>
      )}
    </g>
  );
}

function Legend() {
  const item = (icon: React.ReactNode, label: string) => (
    <div className="flex items-center gap-1">
      <svg width={14} height={18} viewBox="-7 -9 14 18">
        {icon}
      </svg>
      <span className="whitespace-nowrap text-[8.5px] text-white/40">{label}</span>
    </div>
  );
  return (
    <div className="mt-0.5 flex flex-wrap items-center gap-2.5 border-t border-white/[0.06] px-3.5 pb-2 pt-1.5">
      {item(
        <>
          <rect x={-3.5} y={-6} width={7} height={12} rx={1.5} fill="none" stroke="#34d399" strokeWidth={1.6} />
          <circle cx={3} cy={-5} r={3.2} fill="#34d399" />
          <path d="M1.5,-5 L2.6,-3.9 L4.4,-6.2" stroke="#1a1a1a" strokeWidth={0.8} fill="none" strokeLinecap="round" strokeLinejoin="round" />
        </>,
        "In cart",
      )}
      {item(<rect x={-4} y={-6} width={8} height={12} rx={1.5} fill={SPOT_STATES.active.color} fillOpacity={0.88} stroke="rgba(255,255,255,0.22)" strokeWidth={0.5} />, "Open")}
      {item(
        <>
          <rect x={-4} y={-6} width={8} height={12} rx={1.5} fill="#6b7280" fillOpacity={0.88} stroke="rgba(255,255,255,0.22)" strokeWidth={0.5} />
          <line x1={-4} y1={6} x2={4} y2={-6} stroke="#6b7280" strokeWidth={1.2} opacity={0.65} />
        </>,
        "Unavailable",
      )}
    </div>
  );
}

type Box = { x: number; y: number; w: number; h: number };

/** ease the map's view box to a new zone (280 ms) */
function useAnimatedBox(to: Box): Box {
  const [box, setBox] = useState(to);
  const from = useRef(to);
  const { x, y, w, h } = to;
  useEffect(() => {
    const start = performance.now();
    const a = from.current;
    let raf = 0;
    const step = (now: number) => {
      const t = Math.min((now - start) / 280, 1);
      const e = t < 0.5 ? 2 * t * t : -1 + (4 - 2 * t) * t;
      const b = { x: a.x + (x - a.x) * e, y: a.y + (y - a.y) * e, w: a.w + (w - a.w) * e, h: a.h + (h - a.h) * e };
      from.current = b;
      setBox(b);
      if (t < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [x, y, w, h]);
  return box;
}
