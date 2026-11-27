"use client";

import { useFrame, useThree } from "@react-three/fiber";
import { EffectComposer } from "@react-three/postprocessing";
import { useEffect, useMemo, useRef } from "react";
import { BlendFunction, BloomEffect, ChromaticAberrationEffect, NoiseEffect, VignetteEffect } from "postprocessing";
import * as THREE from "three";
import { DEMO_SPOTS, SEED_AD_TYPES } from "@/lib/seed";
import type { AdSpot } from "@/lib/types";
import { PlaceholderHall } from "../venue/PlaceholderHall";
import { SpotMesh } from "../venue/SpotMesh";
import { ambientLevel, beat, cutHit, featuredSpot, playhead, seg, shotAt, stripOn } from "./timeline";

// In the trailer every space is shown as available.
const SPOTS: AdSpot[] = DEMO_SPOTS.map((s) => ({ ...s, status: "available" }));
const TYPES = new Map(SEED_AD_TYPES.map((t) => [t.id, t]));
const UP = new THREE.Vector3(0, 1, 0);
const TRUSS_Z = [-10, -2, 6, 13];

/** Make every clock-driven animation (e.g. LED shaders) follow the trailer playhead. */
function bindClock(clock: THREE.Clock) {
  clock.getElapsedTime = () => playhead.t;
}

function Director() {
  const clock = useThree((s) => s.clock);
  useEffect(() => bindClock(clock), [clock]);

  useFrame(({ camera }) => {
    const t = playhead.t;
    const shot = shotAt(t);
    const p = shot.ease(seg(t, shot.start, shot.end));
    camera.position.copy(shot.pos(p));
    camera.up.copy(shot.up ? shot.up(p) : UP);
    camera.lookAt(shot.look(p));
    const cam = camera as THREE.PerspectiveCamera;
    if (cam.fov !== shot.fov) {
      cam.fov = shot.fov;
      cam.updateProjectionMatrix();
    }
  }, -1);
  return null;
}

function Lights() {
  const hemi = useRef<THREE.HemisphereLight>(null);
  const ambient = useRef<THREE.AmbientLight>(null);
  const key = useRef<THREE.DirectionalLight>(null);
  const stage = useRef<THREE.PointLight>(null);
  const left = useRef<THREE.PointLight>(null);
  const right = useRef<THREE.PointLight>(null);

  useFrame(() => {
    const t = playhead.t;
    const a = ambientLevel(t);
    const b = beat(t);
    if (hemi.current) hemi.current.intensity = 1.5 * a;
    if (ambient.current) ambient.current.intensity = 0.65 * a;
    if (key.current) key.current.intensity = 1.3 * a;
    if (stage.current) stage.current.intensity = 45 * seg(t, 2.2, 3.2) + 30 * b;
    if (left.current) left.current.intensity = 25 * a + 18 * b;
    if (right.current) right.current.intensity = 25 * a + 18 * b;
  });

  return (
    <>
      <hemisphereLight ref={hemi} args={["#9fb4ff", "#0b0d14", 0]} />
      <ambientLight ref={ambient} intensity={0} />
      <directionalLight ref={key} position={[8, 14, 10]} intensity={0} />
      <pointLight ref={stage} position={[0, 7, -8]} intensity={0} distance={26} color="#7dd3fc" />
      <pointLight ref={left} position={[-12, 6, 6]} intensity={0} distance={20} color="#c4b5fd" />
      <pointLight ref={right} position={[12, 6, 6]} intensity={0} distance={20} color="#f9a8d4" />
    </>
  );
}

/** Glowing light strips under the ceiling trusses — they switch on one by one. */
function LightStrips() {
  const mats = useRef<(THREE.MeshBasicMaterial | null)[]>([]);
  useFrame(() => {
    const t = playhead.t;
    const b = beat(t);
    mats.current.forEach((m, i) => {
      if (!m) return;
      const k = stripOn(t, i) * (1.6 + b * 1.4);
      m.color.setRGB(0.75 * k, 0.9 * k, 1.15 * k);
    });
  });
  return (
    <>
      {TRUSS_Z.map((z, i) => (
        <mesh key={z} position={[0, 8.42, z]}>
          <boxGeometry args={[38, 0.07, 0.22]} />
          <meshBasicMaterial
            ref={(m) => {
              mats.current[i] = m;
            }}
            color="#000000"
            toneMapped={false}
          />
        </mesh>
      ))}
    </>
  );
}

function makeNovaTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 1200;
  c.height = 500;
  const g = c.getContext("2d")!;
  const bg = g.createRadialGradient(960, 150, 20, 700, 250, 900);
  bg.addColorStop(0, "#ff8a3d");
  bg.addColorStop(0.45, "#d9381e");
  bg.addColorStop(1, "#4a0d27");
  g.fillStyle = bg;
  g.fillRect(0, 0, 1200, 500);
  g.fillStyle = "#ffffff";
  g.font = "500 30px Arial";
  g.fillText("G R A N D   O P E N I N G", 90, 150);
  g.font = "900 150px Arial";
  g.fillText("NOVA", 82, 290);
  g.font = "600 40px Arial";
  g.fillText("Visit us at Booth B3", 90, 360);
  g.beginPath();
  g.arc(960, 250, 150, 0, Math.PI * 2);
  g.fillStyle = "rgba(255,255,255,0.15)";
  g.fill();
  g.lineWidth = 6;
  g.strokeStyle = "rgba(255,255,255,0.7)";
  g.stroke();
  g.fillStyle = "#ffffff";
  g.textAlign = "center";
  g.font = "900 78px Arial";
  g.fillText("30%", 960, 255);
  g.font = "800 36px Arial";
  g.fillText("OFF", 960, 310);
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
    vec3 col = vec3(texture2D(uMap, uv + vec2(0.006 * glitch, 0.0)).r,
                    texture2D(uMap, uv).g,
                    texture2D(uMap, uv - vec2(0.006 * glitch, 0.0)).b);
    float scan = 0.88 + 0.12 * sin(vUv.y * 900.0);
    float rim = smoothstep(0.035, 0.0, edge - vUv.x) * glitch;
    col = col * scan + vec3(0.3, 0.95, 1.0) * rim * 2.5;
    gl_FragColor = vec4(col * 1.15, 1.0);
  }
`;

/** Glitch-wipe reveal of a brand design on the main stage LED. */
function BrandReveal() {
  const tex = useMemo(() => makeNovaTexture(), []);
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
    ref.current.uniforms.uProgress.value = seg(playhead.t, 16.4, 17.5);
    ref.current.uniforms.uTime.value = playhead.t;
  });
  return (
    <mesh position={[0, 4.6, -14.82]}>
      <planeGeometry args={[12, 5]} />
      <primitive ref={ref} object={material} attach="material" />
    </mesh>
  );
}

/** Chromatic split that spikes on every cut (k = 0..1). */
function applyCutAberration(effect: ChromaticAberrationEffect, k: number) {
  effect.offset.set(0.0006 + k * 0.012, 0.0004 + k * 0.006);
}

function makeEffects(bloomThreshold: number, bloomIntensity: number) {
  const noise = new NoiseEffect({ premultiply: true, blendFunction: BlendFunction.SOFT_LIGHT });
  noise.blendMode.opacity.value = 0.35;
  return {
    bloom: new BloomEffect({ mipmapBlur: true, intensity: bloomIntensity, luminanceThreshold: bloomThreshold, luminanceSmoothing: 0.25, radius: 0.75 }),
    aberration: new ChromaticAberrationEffect({ offset: new THREE.Vector2(0, 0), radialModulation: false, modulationOffset: 0 }),
    vignette: new VignetteEffect({ offset: 0.22, darkness: 0.78 }),
    noise,
  };
}

/**
 * Bloom + cut-synced chromatic split + vignette + film grain.
 * Effects are created directly (the library's JSX wrappers crash when re-rendered every frame).
 */
export function CinematicEffects({
  cutAmount,
  bloomThreshold = 0.55,
  bloomIntensity = 1.15,
}: {
  /** 0..1 flash amount at the current playhead (drives the chromatic split) */
  cutAmount: () => number;
  bloomThreshold?: number;
  bloomIntensity?: number;
}) {
  const fx = useMemo(() => makeEffects(bloomThreshold, bloomIntensity), [bloomThreshold, bloomIntensity]);
  useEffect(() => () => Object.values(fx).forEach((e) => e.dispose()), [fx]);
  useFrame(() => applyCutAberration(fx.aberration, cutAmount()));
  return (
    <EffectComposer multisampling={4}>
      <primitive object={fx.bloom} />
      <primitive object={fx.aberration} />
      <primitive object={fx.vignette} />
      <primitive object={fx.noise} />
    </EffectComposer>
  );
}

/** The whole 3D trailer. `t` drives the discrete per-spot states (re-rendered each frame). */
export function TrailerScene({ t }: { t: number }) {
  const featured = featuredSpot(t);
  const waveIndex = t >= 25.6 && t < 28.2 ? Math.floor((t - 25.6) / 0.17) % SPOTS.length : -1;

  return (
    <>
      <color attach="background" args={["#020306"]} />
      <fog attach="fog" args={["#020306", 26, 64]} />
      <Director />
      <Lights />
      <LightStrips />
      <PlaceholderHall />
      {SPOTS.map((spot, i) => {
        const type = TYPES.get(spot.typeId);
        if (!type) return null;
        const booted = t >= 2.3 + i * 0.07;
        return (
          <SpotMesh
            key={spot.id}
            spot={spot}
            type={type}
            dimmed={!booted}
            hovered={t >= 28.2}
            selected={featured === spot.id || waveIndex === i}
            showLabel={false}
          />
        );
      })}
      <BrandReveal />
      <CinematicEffects cutAmount={() => cutHit(playhead.t)} />
    </>
  );
}
