"use client";

import { useGLTF } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import { Suspense, useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { SEED_AD_TYPES } from "@/lib/seed";
import { SpotMesh } from "../../venue/SpotMesh";
import { CinematicEffects } from "../TrailerScene";
import { seg } from "../timeline";
import {
  BRAND_REVEAL,
  BRAND_SPOT,
  cutHit,
  featuredSpot,
  HALL_INFO,
  type HallId,
  playhead,
  scanHeight,
  shotAt,
  SPOTS_BY_HALL,
} from "./timeline";

const DRACO = "/draco/";
const TYPES = new Map(SEED_AD_TYPES.map((t) => [t.id, t]));
const UP = new THREE.Vector3(0, 1, 0);

/** Halls whose model has finished loading (the recorder waits on this). */
export const loadedHalls = new Set<HallId>();

for (const h of ["hall1", "hall2", "hall3"] as HallId[]) useGLTF.preload(HALL_INFO[h].model, DRACO);

// ---------- camera ----------
function Director() {
  useFrame(({ camera }) => {
    const t = playhead.t;
    const s = shotAt(t);
    const p = s.ease(seg(t, s.start, s.end));
    camera.position.copy(s.pos(p));
    camera.up.copy(s.up ? s.up(p) : UP);
    camera.lookAt(s.look(p));
    const cam = camera as THREE.PerspectiveCamera;
    if (cam.fov !== s.fov) {
      cam.fov = s.fov;
      cam.updateProjectionMatrix();
    }
  }, -1);
  return null;
}

// ---------- hall model with scanner clipping ----------
function prepareHall(scene: THREE.Object3D, plane: THREE.Plane) {
  scene.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    let roof = false;
    for (let p: THREE.Object3D | null = mesh; p; p = p.parent) if (p.name.startsWith("ROOF")) roof = true;
    mesh.userData.roof = roof;
    mesh.raycast = () => {};
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const m of mats) {
      const std = m as THREE.MeshStandardMaterial;
      if ("metalness" in std) std.metalness = Math.min(std.metalness, 0.3);
      if ("roughness" in std) std.roughness = Math.max(std.roughness, 0.45);
      m.side = THREE.DoubleSide;
      m.clippingPlanes = [plane];
    }
  });
}

function applyHallState(scene: THREE.Object3D, plane: THREE.Plane, roof: boolean, h: number) {
  plane.constant = Number.isFinite(h) ? h : 1e6;
  scene.traverse((obj) => {
    if (obj.userData.roof !== undefined && obj.userData.roof) obj.visible = roof;
  });
}

function HallStage({ id }: { id: HallId }) {
  const { scene } = useGLTF(HALL_INFO[id].model, DRACO);
  const plane = useMemo(() => new THREE.Plane(new THREE.Vector3(0, -1, 0), 1e6), []);
  useMemo(() => prepareHall(scene, plane), [scene, plane]);
  useEffect(() => {
    loadedHalls.add(id);
  }, [id]);
  useFrame(() => {
    const s = shotAt(playhead.t);
    applyHallState(scene, plane, s.roof, scanHeight(playhead.t, s));
  });
  return <primitive object={scene} />;
}

// ---------- glowing scanner plane ----------
const SCAN_FRAGMENT = /* glsl */ `
  uniform float uTime;
  uniform float uOpacity;
  varying vec2 vUv;
  varying vec3 vWorld;
  void main() {
    vec2 g = abs(fract(vWorld.xz / 4.0) - 0.5);
    float grid = smoothstep(0.47, 0.5, max(g.x, g.y));
    vec2 e = min(vUv, 1.0 - vUv);
    float edge = smoothstep(0.03, 0.0, min(e.x, e.y));
    float sweep = 0.5 + 0.5 * sin(vWorld.x * 0.05 + uTime * 3.0);
    vec3 col = vec3(0.25, 0.95, 1.0) * (grid * (0.55 + 0.45 * sweep) + edge * 2.0) + vec3(0.1, 0.5, 0.9) * 0.08;
    gl_FragColor = vec4(col * 2.2, (grid * 0.7 + edge + 0.06) * uOpacity);
  }
`;

function ScanPlane() {
  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader:
          "varying vec2 vUv; varying vec3 vWorld; void main(){ vUv = uv; vec4 w = modelMatrix * vec4(position,1.0); vWorld = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }",
        fragmentShader: SCAN_FRAGMENT,
        uniforms: { uTime: { value: 0 }, uOpacity: { value: 0 } },
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        toneMapped: false,
      }),
    [],
  );
  useEffect(() => () => material.dispose(), [material]);
  const mesh = useRef<THREE.Mesh>(null);
  const mat = useRef<THREE.ShaderMaterial>(null);
  useFrame(() => {
    const t = playhead.t;
    const s = shotAt(t);
    const h = scanHeight(t, s);
    if (!mesh.current || !mat.current) return;
    mesh.current.visible = Number.isFinite(h);
    if (!Number.isFinite(h) || !s.reveal) return;
    const info = HALL_INFO[s.hall];
    const { target } = info.explore;
    mesh.current.position.set(target[0], h, target[2]);
    mesh.current.scale.set(info.size[0] * 1.15, info.size[2] * 1.15, 1);
    const k = seg(t, s.reveal[0], s.reveal[0] + 0.4) * (1 - seg(t, s.reveal[1] - 0.5, s.reveal[1]));
    mat.current.uniforms.uOpacity.value = k;
    mat.current.uniforms.uTime.value = t;
  });
  return (
    <mesh ref={mesh} rotation={[-Math.PI / 2, 0, 0]} renderOrder={10}>
      <planeGeometry args={[1, 1]} />
      <primitive ref={mat} object={material} attach="material" />
    </mesh>
  );
}

// ---------- brand glitch reveal on a real LED wall ----------
function makeBrandTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 1800;
  c.height = 1000;
  const g = c.getContext("2d")!;
  const bg = g.createRadialGradient(1350, 300, 40, 1000, 500, 1400);
  bg.addColorStop(0, "#ff8a3d");
  bg.addColorStop(0.45, "#d9381e");
  bg.addColorStop(1, "#4a0d27");
  g.fillStyle = bg;
  g.fillRect(0, 0, 1800, 1000);
  g.fillStyle = "#fff";
  g.font = "600 52px Arial";
  g.fillText("G R A N D   O P E N I N G", 130, 300);
  g.font = "900 300px Arial";
  g.fillText("NOVA", 110, 580);
  g.font = "600 72px Arial";
  g.fillText("Visit us at Hall 3", 130, 700);
  g.beginPath();
  g.arc(1400, 500, 250, 0, Math.PI * 2);
  g.fillStyle = "rgba(255,255,255,0.15)";
  g.fill();
  g.lineWidth = 10;
  g.strokeStyle = "rgba(255,255,255,0.7)";
  g.stroke();
  g.fillStyle = "#fff";
  g.textAlign = "center";
  g.font = "900 140px Arial";
  g.fillText("30%", 1400, 520);
  g.font = "800 64px Arial";
  g.fillText("OFF", 1400, 610);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

const WIPE_FRAGMENT = /* glsl */ `
  uniform sampler2D uMap;
  uniform float uProgress;
  uniform float uTime;
  varying vec2 vUv;
  float hash(float n) { return fract(sin(n) * 43758.5453); }
  void main() {
    float row = floor(vUv.y * 36.0);
    float glitch = (1.0 - abs(uProgress * 2.0 - 1.0));
    float jitter = (hash(row + floor(uTime * 24.0)) - 0.5) * 0.22 * glitch;
    float edge = uProgress * 1.25 - 0.12 + jitter;
    if (vUv.x > edge) discard;
    vec2 uv = vUv + vec2((hash(row * 3.1 + floor(uTime * 30.0)) - 0.5) * 0.04 * glitch, 0.0);
    vec3 col = vec3(texture2D(uMap, uv + vec2(0.006 * glitch, 0.0)).r, texture2D(uMap, uv).g, texture2D(uMap, uv - vec2(0.006 * glitch, 0.0)).b);
    float scan = 0.88 + 0.12 * sin(vUv.y * 900.0);
    float rim = smoothstep(0.035, 0.0, edge - vUv.x) * glitch;
    gl_FragColor = vec4((col * scan + vec3(0.3, 0.95, 1.0) * rim * 2.5) * 1.1, 1.0);
  }
`;

function BrandReveal() {
  const tex = useMemo(() => makeBrandTexture(), []);
  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        uniforms: { uMap: { value: tex }, uProgress: { value: 0 }, uTime: { value: 0 } },
        vertexShader: "varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }",
        fragmentShader: WIPE_FRAGMENT,
        toneMapped: false,
      }),
    [tex],
  );
  useEffect(
    () => () => {
      tex.dispose();
      material.dispose();
    },
    [tex, material],
  );
  const ref = useRef<THREE.ShaderMaterial>(null);
  useFrame(() => {
    if (!ref.current) return;
    ref.current.uniforms.uProgress.value = seg(playhead.t, BRAND_REVEAL[0], BRAND_REVEAL[1]);
    ref.current.uniforms.uTime.value = playhead.t;
  });
  const s = BRAND_SPOT;
  return (
    <group position={s.position} rotation={[0, s.rotationY, 0]}>
      <mesh position={[0, 0, 0.03]}>
        <planeGeometry args={[s.width, s.height]} />
        <primitive ref={ref} object={material} attach="material" />
      </mesh>
    </group>
  );
}

// ---------- lights ----------
function Lights() {
  return (
    <>
      <hemisphereLight args={["#e3ebff", "#2a2f3a", 1.4]} />
      <ambientLight intensity={0.5} />
      <directionalLight position={[120, 220, 80]} intensity={1.3} />
    </>
  );
}

export function HallsTrailerScene({ t }: { t: number }) {
  const shot = shotAt(t);
  const h = scanHeight(t, shot);
  const featured = featuredSpot(t);
  const spots = SPOTS_BY_HALL[shot.hall];
  const wave = shot.hall === "hall3" && t >= 23 && t < 25 ? Math.floor((t - 23) / 0.09) % spots.length : -1;
  const finale = t >= 37;
  // poster stands sit in the walkways — keep them out of the eye-level walk-through shot
  const hidePosters = (t >= 6 && t < 11) || (t >= 16 && t < 20);

  return (
    <>
      <color attach="background" args={["#070b14"]} />
      <fog attach="fog" args={["#070b14", 260, 900]} />
      <Director />
      <Lights />
      <Suspense fallback={null}>
        <HallStage key={shot.hall} id={shot.hall} />
      </Suspense>
      {spots.map((s, i) => {
        const type = TYPES.get(s.typeId);
        if (!type || (hidePosters && s.typeId === "poster")) return null;
        return (
          <SpotMesh
            key={s.id}
            spot={s}
            type={type}
            dimmed={s.position[1] - s.height / 2 > h}
            hovered={finale}
            selected={featured === s.id || wave === i}
            showLabel={false}
          />
        );
      })}
      {shot.hall === "hall3" && <BrandReveal />}
      <ScanPlane />
      <CinematicEffects cutAmount={() => cutHit(playhead.t)} bloomThreshold={0.82} bloomIntensity={0.9} />
    </>
  );
}
