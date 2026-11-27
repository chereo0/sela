"use client";

import { Grid } from "@react-three/drei";
import { useEffect, useMemo } from "react";
import * as THREE from "three";
import type { WalkWorld } from "./Controls";

/**
 * Temporary exhibition hall (40 m × 30 m) used until the Blender model arrives.
 * Origin is the hall center; the entrance is on the +Z side, the stage at −Z.
 */
export const HALL = { halfWidth: 20, halfDepth: 15, height: 9 } as const;

/** Axis-aligned floor rectangle the visitor can't walk through. */
export interface Rect {
  x1: number;
  x2: number;
  z1: number;
  z2: number;
}

interface Booth {
  code: string;
  x: number;
  z: number;
  /** -1 = open toward the stage (−Z), +1 = open toward the entrance (+Z) */
  facing: -1 | 1;
  color: string;
}

const BOOTH = { size: 3, wall: 2.5, thickness: 0.08 } as const;
const BRAND_COLORS = ["#22d3ee", "#a78bfa", "#f472b6", "#fbbf24", "#34d399", "#60a5fa", "#fb7185", "#c084fc"];

function makeBooths(): Booth[] {
  const booths: Booth[] = [];
  const rows: { z: number; facing: -1 | 1; xs: number[]; hall: string }[] = [
    { z: -1.5, facing: -1, xs: [6.5, 9.5, 12.5], hall: "A" },
    { z: 1.5, facing: 1, xs: [6.5, 9.5, 12.5], hall: "B" },
    { z: 6.5, facing: -1, xs: [9.5, 12.5], hall: "C" },
    { z: 9.5, facing: 1, xs: [9.5, 12.5], hall: "D" },
  ];
  let n = 0;
  for (const row of rows) {
    const xs = [...row.xs.map((x) => -x).reverse(), ...row.xs];
    xs.forEach((x, i) => {
      booths.push({ code: `${row.hall}${i + 1}`, x, z: row.z, facing: row.facing, color: BRAND_COLORS[n++ % BRAND_COLORS.length] });
    });
  }
  return booths;
}

export const BOOTHS = makeBooths();

const PILLARS: [number, number][] = [
  [-16.5, 1.5],
  [16.5, 1.5],
  [-16.5, 11],
  [16.5, 11],
];

function boothRects(b: Booth): Rect[] {
  const h = BOOTH.size / 2;
  const t = BOOTH.thickness / 2;
  const backZ = b.z - b.facing * h;
  // counter sits at local (-0.6, +0.8); the booth group is rotated 180° when facing −Z
  const counterX = b.x - 0.6 * b.facing;
  const counterZ = b.z + 0.8 * b.facing;
  return [
    { x1: b.x - h, x2: b.x + h, z1: backZ - t, z2: backZ + t },
    { x1: b.x - h - t, x2: b.x - h + t, z1: b.z - h, z2: b.z + h },
    { x1: b.x + h - t, x2: b.x + h + t, z1: b.z - h, z2: b.z + h },
    { x1: counterX - 0.5, x2: counterX + 0.5, z1: counterZ - 0.25, z2: counterZ + 0.25 },
  ];
}

export const OBSTACLES: Rect[] = [
  // stage
  { x1: -8, x2: 8, z1: -15, z2: -9 },
  ...PILLARS.map(([x, z]) => ({ x1: x - 0.4, x2: x + 0.4, z1: z - 0.4, z2: z + 0.4 })),
  ...BOOTHS.flatMap(boothRects),
];

const WALK_MARGIN = 0.6;

/** Walking rules for the placeholder hall: stay inside, don't walk through booths / stage. */
export const placeholderWorld: WalkWorld = {
  start: [0, 13, 0],
  blocked: (_from, to) => {
    const { x, z } = to;
    if (Math.abs(x) > HALL.halfWidth - WALK_MARGIN || Math.abs(z) > HALL.halfDepth - WALK_MARGIN) return true;
    return OBSTACLES.some(
      (r) => x > r.x1 - WALK_MARGIN && x < r.x2 + WALK_MARGIN && z > r.z1 - WALK_MARGIN && z < r.z2 + WALK_MARGIN,
    );
  },
};

const WALL = "#1a1f2e";

export function PlaceholderHall() {
  const { halfWidth: w, halfDepth: d, height: h } = HALL;
  return (
    <group>
      {/* floor */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[w * 2, d * 2]} />
        <meshStandardMaterial color="#0d111c" metalness={0.35} roughness={0.55} />
      </mesh>
      <Grid
        position={[0, 0.005, 0]}
        args={[w * 2, d * 2]}
        cellSize={1}
        cellThickness={0.5}
        cellColor="#1e2638"
        sectionSize={5}
        sectionThickness={1}
        sectionColor="#2b3550"
        fadeDistance={60}
        fadeStrength={1}
      />
      {/* main aisle carpet */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.008, 2.5]}>
        <planeGeometry args={[6, 23]} />
        <meshStandardMaterial color="#1b1530" roughness={0.95} />
      </mesh>

      {/* walls */}
      <mesh position={[0, h / 2, -d]} receiveShadow>
        <boxGeometry args={[w * 2, h, 0.2]} />
        <meshStandardMaterial color={WALL} roughness={0.9} />
      </mesh>
      <mesh position={[-w, h / 2, 0]} receiveShadow>
        <boxGeometry args={[0.2, h, d * 2]} />
        <meshStandardMaterial color={WALL} roughness={0.9} />
      </mesh>
      <mesh position={[w, h / 2, 0]} receiveShadow>
        <boxGeometry args={[0.2, h, d * 2]} />
        <meshStandardMaterial color={WALL} roughness={0.9} />
      </mesh>
      {/* front wall with entrance gap */}
      {[-1, 1].map((side) => (
        <mesh key={side} position={[side * 11.5, h / 2, d]} receiveShadow>
          <boxGeometry args={[17, h, 0.2]} />
          <meshStandardMaterial color={WALL} roughness={0.9} />
        </mesh>
      ))}
      <mesh position={[0, h - 1.5, d]}>
        <boxGeometry args={[6, 3, 0.2]} />
        <meshStandardMaterial color={WALL} roughness={0.9} />
      </mesh>

      {/* stage */}
      <mesh position={[0, 0.4, -12]} castShadow receiveShadow>
        <boxGeometry args={[16, 0.8, 6]} />
        <meshStandardMaterial color="#111827" metalness={0.4} roughness={0.5} />
      </mesh>
      <mesh position={[0, 0.81, -9.02]}>
        <boxGeometry args={[16, 0.02, 0.04]} />
        <meshBasicMaterial color="#22d3ee" toneMapped={false} />
      </mesh>

      {/* pillars */}
      {PILLARS.map(([x, z]) => (
        <mesh key={`${x}-${z}`} position={[x, h / 2, z]} castShadow>
          <boxGeometry args={[0.8, h, 0.8]} />
          <meshStandardMaterial color="#232a3d" roughness={0.7} />
        </mesh>
      ))}

      {/* ceiling trusses */}
      {[-10, -2, 6, 13].map((z) => (
        <mesh key={z} position={[0, h - 0.3, z]}>
          <boxGeometry args={[w * 2, 0.35, 0.35]} />
          <meshStandardMaterial color="#2a3142" metalness={0.7} roughness={0.4} />
        </mesh>
      ))}

      {/* entrance light strip */}
      <mesh position={[0, 0.01, d - 0.4]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[6, 0.15]} />
        <meshBasicMaterial color="#a78bfa" toneMapped={false} />
      </mesh>

      {BOOTHS.map((b) => (
        <BoothMesh key={b.code} booth={b} />
      ))}
    </group>
  );
}

function makeFasciaTexture(code: string, color: string): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 64;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#f8fafc";
  ctx.fillRect(0, 0, 512, 64);
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, 90, 64);
  ctx.fillStyle = "#0b1020";
  ctx.font = "800 34px Arial, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(code, 45, 34);
  ctx.textAlign = "left";
  ctx.font = "700 26px Arial, sans-serif";
  ctx.fillText("EXHIBITOR", 112, 34);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/** Shell-scheme exhibition booth: carpet, back + side walls, fascia with booth number, counter. */
function BoothMesh({ booth }: { booth: Booth }) {
  const { size, wall, thickness } = BOOTH;
  const half = size / 2;
  const fascia = useMemo(() => makeFasciaTexture(booth.code, booth.color), [booth.code, booth.color]);
  useEffect(() => () => fascia.dispose(), [fascia]);
  // rotate so local +Z is the open front
  const rotationY = booth.facing === 1 ? 0 : Math.PI;

  return (
    <group position={[booth.x, 0, booth.z]} rotation={[0, rotationY, 0]}>
      {/* carpet */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.012, 0]}>
        <planeGeometry args={[size, size]} />
        <meshStandardMaterial color="#141a2b" roughness={1} />
      </mesh>
      {/* back wall with brand graphic band */}
      <mesh position={[0, wall / 2, -half]}>
        <boxGeometry args={[size, wall, thickness]} />
        <meshStandardMaterial color="#e5e7eb" roughness={0.8} />
      </mesh>
      <mesh position={[0, wall * 0.55, -half + thickness / 2 + 0.002]}>
        <planeGeometry args={[size * 0.8, 1.1]} />
        <meshStandardMaterial color={booth.color} emissive={booth.color} emissiveIntensity={0.25} roughness={0.6} />
      </mesh>
      {/* side walls */}
      {[-1, 1].map((side) => (
        <mesh key={side} position={[side * half, wall / 2, 0]}>
          <boxGeometry args={[thickness, wall, size]} />
          <meshStandardMaterial color="#d1d5db" roughness={0.8} />
        </mesh>
      ))}
      {/* aluminium frame posts */}
      {[-1, 1].map((side) => (
        <mesh key={`post${side}`} position={[side * half, wall / 2 + 0.15, half]}>
          <boxGeometry args={[0.06, wall + 0.3, 0.06]} />
          <meshStandardMaterial color="#9ca3af" metalness={0.8} roughness={0.3} />
        </mesh>
      ))}
      {/* fascia board */}
      <mesh position={[0, wall + 0.15, half]}>
        <boxGeometry args={[size, 0.3, 0.04]} />
        <meshStandardMaterial color="#f8fafc" />
      </mesh>
      <mesh position={[0, wall + 0.15, half + 0.021]}>
        <planeGeometry args={[size, 0.3]} />
        <meshBasicMaterial map={fascia} toneMapped={false} />
      </mesh>
      {/* counter */}
      <mesh position={[-0.6, 0.5, 0.8]}>
        <boxGeometry args={[1, 1, 0.5]} />
        <meshStandardMaterial color="#f1f5f9" roughness={0.5} />
      </mesh>
      <mesh position={[-0.6, 0.6, 0.8 + 0.252]}>
        <planeGeometry args={[0.9, 0.4]} />
        <meshStandardMaterial color={booth.color} emissive={booth.color} emissiveIntensity={0.3} />
      </mesh>
      {/* small table */}
      <mesh position={[0.7, 0.37, -0.3]}>
        <cylinderGeometry args={[0.35, 0.35, 0.04, 24]} />
        <meshStandardMaterial color="#e2e8f0" />
      </mesh>
      <mesh position={[0.7, 0.18, -0.3]}>
        <cylinderGeometry args={[0.04, 0.04, 0.36, 8]} />
        <meshStandardMaterial color="#64748b" />
      </mesh>
    </group>
  );
}
