"use client";

import { Html } from "@react-three/drei";
import { Canvas, type ThreeEvent, useThree } from "@react-three/fiber";
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { hallCentre, type Portal } from "@/lib/connections";
import { ENV_MODEL, onStage, ROADS_MODEL, type Stage, VENUE_ID, VENUE_MODELS } from "@/lib/halls";
import { MODEL_SHIFT } from "@/lib/venue-catalog";
import { findPortalId, findSpotId, OrbitRig, type Teleport, ViewShift, WalkControls, type WalkTarget } from "./Controls";
import type { HallColliders } from "./HallModel";
import { modelWorld } from "./HallModel";
import { PortalMesh } from "./PortalMesh";
import type { SpotView } from "./spotView";
import { VenueLighting } from "./VenueLighting";
import { cutAwayInside, liftBuriedSpots, type SpotHighlight, type SpotScale, type SurfaceInfo, VenueModel } from "./VenueModel";

export type CameraMode = "orbit" | "walk";
type Vec3 = [number, number, number];

interface VenueSceneProps {
  stage: Stage;
  /** model mesh name (sanitized) → spot id */
  surfaceToSpot: Map<string, string>;
  highlight: SpotHighlight;
  mode: CameraMode;
  /** camera flight target (orbit) / look-at (walk) */
  view: SpotView | null;
  flightId: number;
  walkTarget: WalkTarget | null;
  /** show the inside (roofs cut away) */
  cutaway: boolean;
  onHover: (id: string | null) => void;
  onSpotClick: (id: string) => void;
  onWalkTo: (point: Vec3) => void;
  onSurfaces: (s: Map<string, SurfaceInfo>) => void;
  portals?: Portal[];
  onPortal?: (id: string) => void;
  teleport?: Teleport | null;
  /** the halls themselves are on screen (the site and extra parts may still be streaming in) */
  onFirstView?: (ready: boolean) => void;
  /** admin-set spot sizes, drawn by scaling the real meshes */
  spotScale?: SpotScale;
  /** floating names over spots (e.g. the company that booked it), world positions */
  labels?: SpotLabel[];
  /** on the all-halls stage: each hall's name floats over it; clicking it opens that hall */
  onHallSelect?: (hallId: string) => void;
}

export interface SpotLabel {
  id: string;
  text: string;
  position: Vec3;
}

/**
 * One WebGL canvas for the whole session: switching stages swaps the content inside it,
 * so models already loaded stay on the GPU.
 */
export function VenueScene(props: VenueSceneProps) {
  const start = props.stage.explore;
  return (
    <Canvas
      shadows
      camera={{ position: start.camera, fov: 60, near: 0.3, far: 8000 }}
      dpr={[1, 2]}
      style={{ touchAction: "none" }}
      onCreated={({ camera }) => camera.lookAt(...start.target)}
    >
      <SceneContent key={props.stage.id} {...props} />
    </Canvas>
  );
}

function CameraReset({ position, target, far }: { position: Vec3; target: Vec3; far: number }) {
  const camera = useThree((s) => s.camera);
  useEffect(() => resetCamera(camera as THREE.PerspectiveCamera, position, target, far), [camera, position, target, far]);
  return null;
}

function resetCamera(camera: THREE.PerspectiveCamera, position: Vec3, target: Vec3, far: number) {
  camera.position.set(...position);
  camera.up.set(0, 1, 0);
  camera.lookAt(...target);
  camera.far = far;
  camera.clearViewOffset();
  camera.updateProjectionMatrix();
}

const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];

/** Each hall's name floating above its roof (all-halls view); click a name to open that hall. */
function HallNames({ stage, onSelect }: { stage: Stage; onSelect: (hallId: string) => void }) {
  return (
    <>
      {stage.halls.map(({ config }) => {
        const [x, z] = hallCentre(config.id);
        const position = onStage([x, config.size[1] + 10, z], stage);
        return (
          <Html key={config.id} position={position} center zIndexRange={[30, 10]}>
            <button
              type="button"
              onClick={() => onSelect(config.id)}
              title={`Open ${config.name}`}
              className="group flex flex-col items-center whitespace-nowrap"
            >
              <span className="rounded-full border border-[#fcb331]/60 bg-black/80 px-4 py-1.5 text-base font-bold text-white shadow-[0_6px_24px_rgba(0,0,0,0.5)] backdrop-blur transition group-hover:border-[#fcb331] group-hover:bg-[#fcb331] group-hover:text-black">
                {config.name}
              </span>
              <span className="mt-1 rounded-full bg-black/60 px-2 py-0.5 text-[10px] font-medium uppercase tracking-widest text-white/70 opacity-0 transition group-hover:opacity-100">
                Click to enter
              </span>
              {/* pin down to the hall */}
              <span className="h-5 w-px bg-[#fcb331]/70" />
            </button>
          </Html>
        );
      })}
    </>
  );
}
const NO_SPOTS = new Map<string, string>();

function SceneContent(props: VenueSceneProps) {
  const { stage, surfaceToSpot, highlight, mode, onHover } = props;
  const orbit = mode === "orbit";
  const focus = !orbit ? props.view : null;
  const modelPos = add(MODEL_SHIFT, stage.shift);
  const [colliders, setColliders] = useState<Record<string, HallColliders>>({});
  const [hoveredPortal, setHoveredPortal] = useState<string | null>(null);
  const surfaces = useRef(new Map<string, SurfaceInfo>());
  const camera = useThree((s) => s.camera);
  const getThree = useThree((s) => s.get);

  // development-only hook so automated checks can read the scene and place the camera: __selaThree()
  useEffect(() => {
    if (process.env.NODE_ENV === "production") return;
    (window as unknown as { __selaThree?: typeof getThree }).__selaThree = getThree;
  }, [getThree]);

  // models to load on this stage: each hall + its Blender supplement, and the outdoor site
  const models = useMemo(
    () => [
      ...stage.halls.flatMap(({ config }) => [
        { key: `${config.id}`, url: VENUE_MODELS[config.id]?.model, sketchup: false },
        // the ad spots, as split in the venue team's latest files (drawn over the hall's own faces)
        { key: `${config.id}-spots`, url: VENUE_MODELS[config.id]?.spots, sketchup: true },
        { key: `${config.id}-supp`, url: VENUE_MODELS[config.id]?.supplement, sketchup: true },
        { key: `${config.id}-details`, url: VENUE_MODELS[config.id]?.details, sketchup: true },
      ]),
      { key: "env", url: ENV_MODEL, sketchup: false },
      // roads and hard ground from the venue team's master site model (replace the outdoor model's own)
      { key: "roads", url: ROADS_MODEL, sketchup: false },
    ].filter((m): m is { key: string; url: string; sketchup: boolean } => Boolean(m.url)),
    [stage],
  );

  // load in two waves: the halls first so there is something to look at quickly, then the
  // Blender-only extra parts and the outdoor site stream in around them
  const [ready, setReady] = useState<ReadonlySet<string>>(new Set());
  const firstWave = useMemo(() => models.filter((m) => !m.key.endsWith("-supp") && !m.key.endsWith("-details") && m.key !== "env" && m.key !== "roads"), [models]);
  // spots live only in the spot layer: the hall models' own ad faces are shown plain, not as spots
  const isSpotLayer = (key: string) => key.endsWith("-spots");
  const hallsReady = firstWave.every((m) => ready.has(m.key));
  const shown = hallsReady ? models : firstWave;
  const readySetters = useMemo(
    () => Object.fromEntries(models.map((m) => [m.key, () => setReady((p) => (p.has(m.key) ? p : new Set(p).add(m.key)))])),
    [models],
  );
  const onFirstView = props.onFirstView;
  useEffect(() => {
    onFirstView?.(hallsReady);
  }, [hallsReady, onFirstView]);

  const colliderSetters = useMemo(
    () => Object.fromEntries(models.map((m) => [m.key, (c: HallColliders) => setColliders((p) => ({ ...p, [m.key]: c }))])),
    [models],
  );
  const onSurfaces = props.onSurfaces;
  const reportSurfaces = useCallback(
    (s: Map<string, SurfaceInfo>) => {
      for (const [k, v] of s) surfaces.current.set(k, v);
      onSurfaces(new Map(surfaces.current));
    },
    [onSurfaces],
  );

  // spot panels the venue files put inside a hall wall come out in front of it once both models are ready
  useEffect(() => {
    for (const { config } of stage.halls) {
      const hall = colliders[config.id], spots = colliders[`${config.id}-spots`];
      if (hall && spots) liftBuriedSpots(spots.meshes.filter((m) => m.userData.spotId), hall.meshes);
      // the venue files' own version of what Venue Hive draws wrong: the hall model's part inside it goes
      const details = colliders[`${config.id}-details`];
      if (hall && details) cutAwayInside(hall.meshes, details.meshes);
    }
  }, [colliders, stage.halls]);

  const world = useMemo(() => {
    if (!models.every((m) => colliders[m.key])) return null;
    return modelWorld({ meshes: models.flatMap((m) => colliders[m.key].meshes) }, stage.walkStart);
  }, [models, colliders, stage.walkStart]);

  const start = stage.explore;
  const span = Math.max(stage.size[0], stage.size[2]);

  // where the sun's shadow area should be centred: what the camera is looking at
  const focusPoint = useRef(new THREE.Vector3());
  const getFocus = useCallback(() => {
    const dir = new THREE.Vector3();
    camera.getWorldDirection(dir);
    const dist = orbit ? Math.min(camera.position.y * 1.2 + 20, 220) : 25;
    return focusPoint.current.copy(camera.position).addScaledVector(dir, dist).setY(0);
  }, [camera, orbit]);

  const over = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation();
    onHover(findSpotId(e.object));
    setHoveredPortal(findPortalId(e.object));
  };
  const out = () => {
    onHover(null);
    setHoveredPortal(null);
  };
  const click = (e: ThreeEvent<MouseEvent>) => {
    if (e.delta > 5) return; // it was a drag, not a click
    e.stopPropagation();
    const portal = findPortalId(e.object);
    if (portal) return props.onPortal?.(portal);
    const id = findSpotId(e.object);
    if (id) return props.onSpotClick(id);
    if (!orbit && e.face && Math.abs(e.face.normal.y) > 0.7 && e.point.y < e.camera.position.y - 0.5) {
      props.onWalkTo([e.point.x, e.point.y, e.point.z]);
    }
  };

  return (
    <>
      <CameraReset position={start.camera} target={start.target} far={Math.max(span * 6, 4000)} />
      <VenueLighting focus={getFocus} />

      <group onPointerOver={over} onPointerOut={out} onClick={click}>
        {shown.map((m) => (
          <Suspense key={m.key} fallback={null}>
            <VenueModel
              url={m.url}
              position={modelPos}
              showRoof={!props.cutaway}
              surfaceToSpot={isSpotLayer(m.key) ? surfaceToSpot : NO_SPOTS}
              plainAds={!isSpotLayer(m.key)}
              highlight={highlight}
              sketchup={m.sketchup}
              exterior={m.key === "env" || m.key === "roads"}
              onColliders={colliderSetters[m.key]}
              onReady={readySetters[m.key]}
              onSurfaces={reportSurfaces}
              spotScale={props.spotScale}
            />
          </Suspense>
        ))}
        {(props.portals ?? []).map((p) => (
          <PortalMesh key={p.id} portal={{ ...p, position: onStage(p.position, stage) }} hovered={hoveredPortal === p.id} />
        ))}
      </group>

      {(props.labels ?? []).map((l) => (
        <Html key={l.id} position={l.position} center zIndexRange={[20, 0]} style={{ pointerEvents: "none" }}>
          <div className="whitespace-nowrap rounded-full border border-white/20 bg-black/75 px-2.5 py-1 text-[11px] font-semibold text-white shadow-lg backdrop-blur">
            {l.text}
          </div>
        </Html>
      ))}

      {orbit && stage.id === VENUE_ID && props.onHallSelect && (
        <HallNames stage={stage} onSelect={props.onHallSelect} />
      )}

      <ViewShift active={props.view !== null && orbit} />
      {orbit ? (
        <OrbitRig view={props.view} flightId={props.flightId} target={start.target} maxDistance={span * 1.8} />
      ) : (
        world && <WalkControls walkTarget={props.walkTarget} focus={focus} focusId={props.flightId} world={world} teleport={props.teleport} />
      )}
    </>
  );
}
