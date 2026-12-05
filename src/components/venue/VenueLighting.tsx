"use client";

import { Environment, useEnvironment } from "@react-three/drei";
import { useFrame, useThree } from "@react-three/fiber";
import { EffectComposer, HueSaturation, N8AO } from "@react-three/postprocessing";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { ENVIRONMENT } from "@/lib/venue-catalog";

/**
 * Lighting copied from Venue Hive's own viewer settings:
 *  - scene lighting: the sunny-day HDRI at environment intensity 3.1
 *  - "split env": every hall material reflects the terminal-interior HDRI
 *    (0.3 for indoor surfaces, 0.65 for the outdoor site / façades / glass)
 *  - background: the sky photo at intensity 0.3, rotated 244°
 *  - warm low sun (10) with half-strength shadows, grey ambient fill (2.5)
 *  - ACES Filmic at exposure 1.3, SSAO and a light saturation lift
 */
const DAYLIGHT_HDRI = "/venue/sunny-day.exr";
const SPLIT_HDRI = "/venue/interior.hdr";
const DEG = Math.PI / 180;
const SUN_DIR = new THREE.Vector3(...ENVIRONMENT.sun.direction).normalize();
const SKY_ROT: [number, number, number] = [0, ENVIRONMENT.sky.rotationDeg * DEG, 0];
const FOG = "#d8d4cf";

function RendererSetup() {
  const gl = useThree((s) => s.gl);
  useEffect(() => configureRenderer(gl), [gl]);
  return null;
}

function configureRenderer(gl: THREE.WebGLRenderer) {
  // don't stall on each shader to read its error log: the venue compiles hundreds of them
  gl.debug.checkShaderErrors = false;
  gl.toneMapping = THREE.ACESFilmicToneMapping;
  gl.toneMappingExposure = ENVIRONMENT.exposure;
  gl.shadowMap.enabled = true;
  gl.shadowMap.type = THREE.PCFShadowMap;
}

/** Shadows are redrawn when the sun's area moves this far (metres), and at least every REFRESH frames. */
const SHADOW_STEP = 8;
const SHADOW_REFRESH = 60;

/**
 * Sun that follows what you're looking at, so its sharp shadow area is always on screen.
 * Nothing in the venue moves, so the shadow map (a second drawing of the whole scene) is only
 * redrawn when that area moves to a new 8 m grid point, and once a second for models that load in.
 */
function Sun({ focus }: { focus: () => THREE.Vector3 }) {
  const light = useRef<THREE.DirectionalLight>(null);
  const target = useRef<THREE.Object3D>(null);
  const last = useRef({ x: NaN, z: NaN, frame: 0 });
  useFrame(({ gl }) => {
    gl.shadowMap.autoUpdate = false;
    const f = focus();
    const x = Math.round(f.x / SHADOW_STEP) * SHADOW_STEP;
    const z = Math.round(f.z / SHADOW_STEP) * SHADOW_STEP;
    const l = last.current;
    if (x !== l.x || z !== l.z || ++l.frame >= SHADOW_REFRESH) {
      l.x = x;
      l.z = z;
      l.frame = 0;
      placeSun(light.current, target.current, new THREE.Vector3(x, f.y, z));
      gl.shadowMap.needsUpdate = true;
    }
  });
  return (
    <>
      <directionalLight
        ref={light}
        color={ENVIRONMENT.sun.color}
        intensity={ENVIRONMENT.sun.intensity}
        castShadow
        shadow-mapSize={[4096, 4096]}
        shadow-bias={-0.0004}
        shadow-normalBias={ENVIRONMENT.sun.shadowNormalBias}
        shadow-intensity={ENVIRONMENT.sun.shadowStrength}
        shadow-camera-left={-160}
        shadow-camera-right={160}
        shadow-camera-top={160}
        shadow-camera-bottom={-160}
        shadow-camera-near={1}
        shadow-camera-far={1200}
      />
      <object3D ref={target} />
    </>
  );
}

function placeSun(light: THREE.DirectionalLight | null, target: THREE.Object3D | null, focus: THREE.Vector3) {
  if (!light || !target) return;
  target.position.copy(focus);
  target.updateMatrixWorld();
  light.target = target;
  light.position.copy(focus).addScaledVector(SUN_DIR, 500);
}

/**
 * The site's ground ends ~3 km out, where the dim sky photo begins: without help that edge
 * shows as a hard line. A ring of haze in the fog colour, always centred on the camera and
 * fading out upwards, blends ground into sky the way distance haze does in real life.
 */
function makeHaze(): THREE.Mesh {
  const radius = 2400, bottom = -60, height = 900;
  const geo = new THREE.CylinderGeometry(radius, radius, height, 96, 24, true);
  geo.translate(0, bottom + height / 2, 0);
  const pos = geo.getAttribute("position");
  const colors = new Float32Array(pos.count * 4);
  const fog = new THREE.Color(FOG);
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    const a = 1 - THREE.MathUtils.smoothstep(y, 40, 480);
    colors.set([fog.r, fog.g, fog.b, a], i * 4);
  }
  geo.setAttribute("color", new THREE.BufferAttribute(colors, 4));
  const mat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, fog: false, side: THREE.BackSide });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.raycast = () => {};
  mesh.frustumCulled = false;
  mesh.renderOrder = -1;
  return mesh;
}

function HorizonHaze() {
  const camera = useThree((s) => s.camera);
  const haze = useMemo(() => makeHaze(), []);
  useFrame(() => haze.position.set(camera.position.x, 0, camera.position.z));
  return <primitive object={haze} />;
}

const EXTERIOR_NAME = /^(exterior|outdoor)/i;

/** Venue Hive's rule for which surfaces count as outside */
function isExterior(mesh: THREE.Object3D): boolean {
  for (let p: THREE.Object3D | null = mesh; p; p = p.parent) {
    if (p.userData.exterior || EXTERIOR_NAME.test(p.name.trim())) return true;
  }
  const n = mesh.name.toLowerCase();
  return n.includes("glass") && !/poster|screen|banner/.test(n);
}

/** Give every newly loaded hall material the split-env reflections. */
function SplitEnv() {
  const scene = useThree((s) => s.scene);
  const gl = useThree((s) => s.gl);
  const map = useEnvironment({ files: SPLIT_HDRI });
  const seen = useRef(-1);
  useFrame(() => {
    // only walk the scene when geometry was added (a model finished loading)
    const count = gl.info.memory.geometries;
    if (count === seen.current) return;
    seen.current = count;
    applySplitEnv(scene, map);
  });
  return null;
}

function applySplitEnv(scene: THREE.Scene, map: THREE.Texture) {
  scene.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh || !mesh.material) return;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    if (!mats.some((m) => (m as THREE.MeshStandardMaterial).isMeshStandardMaterial && !m.userData.splitEnv)) return;
    const intensity = isExterior(mesh) ? ENVIRONMENT.sky.exteriorIntensity : ENVIRONMENT.sky.interiorIntensity;
    for (const m of mats) {
      const std = m as THREE.MeshStandardMaterial;
      if (!std.isMeshStandardMaterial || m.userData.splitEnv) continue;
      std.envMap = map;
      std.envMapIntensity = intensity;
      m.userData.splitEnv = true;
      std.needsUpdate = true;
    }
  });
}

export function VenueLighting({ focus }: { focus: () => THREE.Vector3 }) {
  return (
    <>
      <RendererSetup />
      {/* scene lighting */}
      <Environment files={DAYLIGHT_HDRI} environmentIntensity={ENVIRONMENT.sky.envIntensity} />
      {/* sky photo behind everything */}
      <Environment files={ENVIRONMENT.sky.file} background="only" backgroundIntensity={ENVIRONMENT.sky.backgroundIntensity} backgroundRotation={SKY_ROT} />
      <SplitEnv />
      <HorizonHaze />
      <ambientLight color={ENVIRONMENT.ambient.color} intensity={ENVIRONMENT.ambient.intensity} />
      {/* sky-blue / sand-brown bounce light, on while split env is on */}
      <hemisphereLight args={["#88b5d4", "#9c8058", 0.35 * ENVIRONMENT.sky.exteriorIntensity]} />
      <Sun focus={focus} />
      <fog attach="fog" args={[FOG, ENVIRONMENT.fog.near, ENVIRONMENT.fog.far]} />
      <EffectComposer multisampling={4}>
        <N8AO aoRadius={ENVIRONMENT.ssao.radius * 1.5} intensity={2.2} distanceFalloff={0.6} quality="medium" halfRes />
        <HueSaturation saturation={ENVIRONMENT.grade.saturation - 1} />
      </EffectComposer>
    </>
  );
}
