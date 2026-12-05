"use client";

import { useGLTF } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { acceleratedRaycast, computeBoundsTree, disposeBoundsTree } from "three-mesh-bvh";
import { type AdOverlay, dressAdSurface, type Occluder, setOverlay, type SpotState } from "./adSurface";
import type { HallColliders } from "./HallModel";
import { HIDDEN_SURFACES, PLAIN_SURFACES, VENUE_SPOTS } from "@/lib/venue-catalog";
import { applyPaving, hideOldRoads, PAVING_MATERIAL, projectAsphalt, projectRoad } from "./pavingTexture";
import { fixStretchedUVs } from "./uvFix";

const DRACO = "/draco/";

// fast raycasts for walking collisions and pointer picking on big models
THREE.Mesh.prototype.raycast = acceleratedRaycast;
THREE.BufferGeometry.prototype.computeBoundsTree = computeBoundsTree;
THREE.BufferGeometry.prototype.disposeBoundsTree = disposeBoundsTree;

/**
 * Key for matching a spot's surface name to a model node: three.js GLTFLoader renames nodes the
 * same way (spaces → _, drops [ ] . : /). Trailing spaces/underscores are ignored, as Venue Hive
 * does — some Hall 2 nodes are named "… Poster " while the spot says "… Poster".
 */
export function sanitizeName(name: string): string {
  return name.trim().replace(/\s/g, "_").replace(/[[\].:/]/g, "").replace(/_+$/, "");
}

/** Where a spot's real object sits in the scene (world space), for camera flights. */
export interface SurfaceInfo {
  centre: THREE.Vector3;
  normal: THREE.Vector3;
  size: number;
  /** normal points to the side the logo reads from (no need to guess which side to view) */
  facing: boolean;
}

export interface SpotHighlight {
  hovered: string | null;
  selected: Set<string>;
  /** spots that pass the current filters (others are left as they are) */
  visible: Set<string>;
  /** a filter is on: matching spots get Venue Hive's blue "filter match" tint */
  filtering: boolean;
  inCart: Set<string>;
  /** live booking state of spots that aren't available (from the database) */
  status?: Map<string, "RESERVED" | "BOOKED" | "UNAVAILABLE">;
}

/** spot id → [width factor, height factor] against the size built in the model */
export type SpotScale = Map<string, readonly [number, number]>;

interface VenueModelProps {
  url: string;
  /** absolute site model → shared frame */
  position: [number, number, number];
  /** show ceilings / roof (walk) or cut them away (explore) */
  showRoof: boolean;
  /** surface mesh name (sanitized) → spot id */
  surfaceToSpot: Map<string, string>;
  highlight: SpotHighlight;
  /** SketchUp-origin geometry (the Blender supplement) needs double-sided faces */
  sketchup?: boolean;
  /** the outdoor site model: all of it counts as exterior for lighting */
  exterior?: boolean;
  onColliders?: (c: HallColliders) => void;
  /** the model is loaded, prepared and in the scene */
  onReady?: () => void;
  onSurfaces?: (s: Map<string, SurfaceInfo>) => void;
  /** admin-set sizes: the spot's real meshes are scaled to them */
  spotScale?: SpotScale;
  /** show this model's ad-coloured faces as plain fascia (its spots come from the spot layer) */
  plainAds?: boolean;
}

const ROOF = /ceiling|roof|^ROOF/i;
/** model node names (as the loader renames them) of surfaces shown plain */
const PLAIN = new Set(PLAIN_SURFACES.map(sanitizeName));
/** hall-model faces of signs the latest files removed or moved (the spot layer has the new ones) */
const HIDDEN = new Set(HIDDEN_SURFACES.map(sanitizeName));
/** every current spot's surface names: a hall model's old ad face of one is redrawn by the spot layer */
const SPOT_SURFACES = new Set(VENUE_SPOTS.flatMap((s) => s.surfaces).map(sanitizeName));
/** digital spots (SketchUp's blue in the venue files): drawn as screens, the rest as printed banners */
const SCREENS = new Set(VENUE_SPOTS.filter((s) => s.format === "digital").map((s) => s.id));
/** spot id → indoor / outdoor */
const ENVIRONMENT = new Map(VENUE_SPOTS.map((s) => [s.id, s.environment]));

interface Prepared {
  meshes: THREE.Mesh[];
  colliders: THREE.Mesh[];
  roofs: THREE.Object3D[];
  /** height of the highest roof in this model (model space) */
  roofTop: number;
  spotMeshes: Map<string, THREE.Mesh[]>;
  overlays: Map<string, AdOverlay[]>;
  /** resize frames, worked out from the untouched model the first time a spot is resized */
  bases: Map<string, SpotBasis>;
  /** spots currently drawn at a size other than the model's */
  scaled: Map<string, readonly [number, number]>;
}

interface SpotBasis {
  /** model space: the point that stays put (face centre, or bottom centre for floor-standing items) */
  pivot: THREE.Vector3;
  /** columns: width direction (along the face), height direction, face normal */
  axes: THREE.Matrix4;
  parts: { mesh: THREE.Mesh; original: THREE.Matrix4; parentToModel: THREE.Matrix4 }[];
}

const PLAIN_METAL = /^Metal Plate$/;

// Venue Hive's ad materials: SketchUp's pink (posters) and blue (screens), or any material named so
const AD_MATERIALS = new Set(["[0003_DeepPink]", "[0004_HotPink]", "[0098_DodgerBlue]"]);
function isAdMaterial(material: THREE.Material | THREE.Material[]): boolean {
  return (Array.isArray(material) ? material : [material]).some((m) => {
    const name = m?.name ?? "";
    return AD_MATERIALS.has(name) || /poster|posteer|screen|blue/i.test(name);
  });
}

// the hall models' own ad faces, shown plain under the spot layer: exactly these materials (not
// "Translucent_Glass_Blue" glass, "[0107_MidnightBlue]" trims or the arches' "Screenshot…" picture)
const OLD_AD = /^(?:\[0003_DeepPink\]|\[0004_HotPink\]|\[0098_DodgerBlue\]|posters?|posteer|blue)$/i;
const isOldAd = (m: THREE.Material) => OLD_AD.test(m?.name ?? "");

function isRoof(obj: THREE.Object3D): boolean {
  for (let p: THREE.Object3D | null = obj; p; p = p.parent) if (ROOF.test(p.name)) return true;
  return false;
}

function plainCopy(m: THREE.Material): THREE.Material {
  const c = m.clone() as THREE.MeshStandardMaterial;
  c.map = null;
  c.emissiveMap = null;
  c.emissive?.setHex(0);
  c.color?.setHex(0xe4e5e7);
  c.roughness = 0.8;
  c.metalness = 0;
  return c;
}

function prepare(scene: THREE.Object3D, surfaceToSpot: Map<string, string>, sketchup: boolean, exterior: boolean, plainAds: boolean): Prepared {
  scene.userData.exterior = exterior;
  const out: Prepared = {
    meshes: [],
    colliders: [],
    roofs: [],
    roofTop: -Infinity,
    spotMeshes: new Map(),
    overlays: new Map(),
    bases: new Map(),
    scaled: new Map(),
  };
  scene.updateMatrixWorld(true);
  // snapshot first: dressing a spot adds overlay children that must not be walked again
  const objects: THREE.Object3D[] = [];
  scene.traverse((obj) => objects.push(obj));
  // every object's box, so a panel knows what it is mounted on
  const occluders: Occluder[] = [];
  for (const o of objects) {
    const m = o as THREE.Mesh;
    if (!m.isMesh) continue;
    occluders.push({ mesh: m, box: new THREE.Box3().setFromObject(m) });
  }
  for (const obj of objects) {
    if (ROOF.test(obj.name)) out.roofs.push(obj);
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) continue;
    out.meshes.push(mesh);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    if (sketchup) {
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      // except the supplement's white cladding: it shows only from the side it faces in the design
      for (const m of mats) if (m.name !== "SUPP_Cladding") m.side = THREE.DoubleSide;
    }
    for (const m of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
      const std = m as THREE.MeshStandardMaterial;
      // floors seen at a low angle stay crisp instead of shimmering (three clamps to the GPU's max)
      for (const t of [std.map, std.normalMap, std.roughnessMap, std.aoMap]) if (t) t.anisotropy = 16;
      // the plazas' flat slab texture becomes real-looking paving
      if (std.isMeshStandardMaterial && PAVING_MATERIAL.test(std.name)) applyPaving(std);
      // the floor's perforated metal strips (Hall 1's grid lines): plain, no hole texture
      if (std.isMeshStandardMaterial && PLAIN_METAL.test(std.name)) {
        std.map = null;
        std.normalMap = null; // its normal map still drew the holes as dents
        std.color.set("#a1a09d"); // the texture's average tone
        std.metalness = 0.3; // fully metallic mirrored the warm sky as a brown tint
        std.roughness = 0.7;
        std.needsUpdate = true;
      }
    }
    // roads: their own UVs smear the asphalt into streaks, so map them from above instead
    projectAsphalt(mesh);
    // the road layer from the venue team's master site model replaces the outdoor model's own roads
    projectRoad(mesh);
    if (exterior) hideOldRoads(mesh);
    // faces whose texture mapping collapsed to a line (streaked walls): map them flat at the texture's scale
    fixStretchedUVs(mesh);
    // surfaces of spots that are not sold: plain fascia, no picture that looks like an ad
    let plain = false;
    for (let p: THREE.Object3D | null = mesh; p && !plain; p = p.parent) plain = PLAIN.has(sanitizeName(p.name));
    // signs the latest files removed or moved: the hall model's old one goes (the spot layer has the new)
    let hidden = false;
    for (let p: THREE.Object3D | null = mesh; p && plainAds && !hidden; p = p.parent) hidden = HIDDEN.has(sanitizeName(p.name));
    if (hidden) {
      mesh.visible = false;
      mesh.raycast = () => {};
      continue;
    }
    if (plain) {
      const mats = (Array.isArray(mesh.material) ? mesh.material : [mesh.material]).map(plainCopy);
      mesh.material = Array.isArray(mesh.material) ? mats : mats[0];
    } else if (plainAds && (Array.isArray(mesh.material) ? mesh.material : [mesh.material]).some(isOldAd)) {
      // the hall model's own ad faces: plain fascia, or gone where the spot layer redraws that sign
      // (Venue Hive's copy can stand up to ~10 cm proud of the venue files' panel and would cover it)
      let redrawn = false;
      for (let p: THREE.Object3D | null = mesh; p && !redrawn; p = p.parent) redrawn = SPOT_SURFACES.has(sanitizeName(p.name));
      const mats = (Array.isArray(mesh.material) ? mesh.material : [mesh.material]).map((m) => {
        if (!isOldAd(m)) return m;
        const c = plainCopy(m);
        if (redrawn) c.visible = false;
        return c;
      });
      mesh.material = Array.isArray(mesh.material) ? mats : mats[0];
      if (redrawn && mats.every((m) => !m.visible)) {
        mesh.visible = false;
        mesh.raycast = () => {};
        continue;
      }
      if (redrawn) {
        // clicks go through the hidden faces to the spot behind them
        mesh.raycast = function (raycaster, hits) {
          const from = hits.length;
          acceleratedRaycast.call(this, raycaster, hits);
          const kept = hits.splice(from).filter((h) => mats[h.face?.materialIndex ?? 0]?.visible !== false);
          hits.push(...kept);
        };
      }
    }
    // which ad spot (if any) this mesh belongs to: its own name or an ancestor's
    let spotId: string | null = null;
    let owner: THREE.Object3D | null = null;
    for (let p: THREE.Object3D | null = mesh; p && !spotId; p = p.parent) {
      spotId = surfaceToSpot.get(sanitizeName(p.name)) ?? null;
      if (spotId) owner = p;
    }
    // a spot node split into parts by material (wall + poster face): only its ad-material parts
    // are the ad, the same rule Venue Hive uses. Sela's own supplement walls are whole meshes.
    if (spotId && owner !== mesh && !sketchup && !isAdMaterial(mesh.material)) spotId = null;
    if (spotId) {
      mesh.userData.spotId = spotId;
      // own material copy so highlighting one spot doesn't light up every poster
      const mats = (Array.isArray(mesh.material) ? mesh.material : [mesh.material]).map((m) => m.clone());
      mesh.material = Array.isArray(mesh.material) ? mats : mats[0];
      // Sela logo on the panel (printed banner or lit screen) + highlight overlay, as Venue Hive dresses its spots
      out.overlays.set(spotId, [...(out.overlays.get(spotId) ?? []), dressAdSurface(mesh, occluders, SCREENS.has(spotId))]);
      out.spotMeshes.set(spotId, [...(out.spotMeshes.get(spotId) ?? []), mesh]);
    }
    // collision trees are built after the model is on screen (see buildCollidersLater)
    if (isRoof(mesh)) mesh.raycast = () => {};
    else out.colliders.push(mesh);
  }
  const roofBox = new THREE.Box3();
  for (const r of out.roofs) roofBox.expandByObject(r);
  if (!roofBox.isEmpty()) out.roofTop = roofBox.max.y;
  return out;
}

/**
 * A model is prepared once per load and reused: switching halls remounts the scene, and
 * preparing again would re-fit every logo and add a second set of highlight overlays.
 */
const preparedCache = new WeakMap<THREE.Object3D, Prepared>();
function prepareOnce(scene: THREE.Object3D, surfaceToSpot: Map<string, string>, sketchup: boolean, exterior: boolean, plainAds: boolean): Prepared {
  let p = preparedCache.get(scene);
  if (!p) {
    p = prepare(scene, surfaceToSpot, sketchup, exterior, plainAds);
    preparedCache.set(scene, p);
  }
  return p;
}

/**
 * Build the collision trees (walking, clicking) in small slices after the model is showing,
 * so the hall appears without waiting for them. Calls done() once all are ready.
 */
function buildCollidersLater(meshes: THREE.Mesh[], done: () => void): () => void {
  const todo = meshes.filter((m) => !m.geometry.boundsTree);
  let i = 0;
  let timer = 0;
  const step = () => {
    const until = performance.now() + 12;
    while (i < todo.length && performance.now() < until) {
      const g = todo[i++].geometry;
      if (!g.boundsTree) g.computeBoundsTree();
    }
    if (i < todo.length) timer = window.setTimeout(step, 0);
    else done();
  };
  timer = window.setTimeout(step, todo.length ? 60 : 0);
  return () => window.clearTimeout(timer);
}

/** World-space centre / facing / size of every spot's meshes (after the model is placed). */
function measureSpots(p: Prepared): Map<string, SurfaceInfo> {
  const out = new Map<string, SurfaceInfo>();
  const box = new THREE.Box3();
  const tmp = new THREE.Box3();
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  for (const [id, meshes] of p.spotMeshes) {
    box.makeEmpty();
    const normal = new THREE.Vector3();
    let best = 0;
    let facing = false;
    for (const m of meshes) {
      const ln = m.userData.logoNormal as THREE.Vector3 | undefined;
      if (ln && !facing) {
        // already in model space; the model is only ever translated into place
        normal.copy(ln);
        facing = true;
        best = Infinity;
      }
      m.updateWorldMatrix(true, false);
      tmp.setFromObject(m);
      box.union(tmp);
      // largest triangle's normal = the face people look at
      const pos = m.geometry.getAttribute("position");
      const idx = m.geometry.getIndex();
      const n = idx ? idx.count : pos.count;
      for (let i = 0; i < n; i += 3) {
        const i0 = idx ? idx.getX(i) : i, i1 = idx ? idx.getX(i + 1) : i + 1, i2 = idx ? idx.getX(i + 2) : i + 2;
        a.fromBufferAttribute(pos, i0).applyMatrix4(m.matrixWorld);
        b.fromBufferAttribute(pos, i1).applyMatrix4(m.matrixWorld);
        c.fromBufferAttribute(pos, i2).applyMatrix4(m.matrixWorld);
        const cross = new THREE.Vector3().subVectors(b, a).cross(new THREE.Vector3().subVectors(c, a));
        const area = cross.length();
        if (area > best) {
          best = area;
          normal.copy(cross).normalize();
        }
      }
    }
    const size = box.getSize(new THREE.Vector3());
    out.set(id, { centre: box.getCenter(new THREE.Vector3()), normal, size: Math.max(size.x, size.y, size.z), facing });
  }
  return out;
}

/** Model-space frame for resizing a spot: its face's width / height / normal directions and a pivot. */
function spotBasis(scene: THREE.Object3D, meshes: THREE.Mesh[]): SpotBasis {
  scene.updateMatrixWorld(true);
  const toModel = scene.matrixWorld.clone().invert();
  const box = new THREE.Box3();
  const normal = new THREE.Vector3();
  let best = 0;
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  const parts: SpotBasis["parts"] = [];
  for (const m of meshes) {
    m.updateMatrix();
    const meshToModel = toModel.clone().multiply(m.matrixWorld);
    parts.push({ mesh: m, original: m.matrix.clone(), parentToModel: toModel.clone().multiply(m.parent!.matrixWorld) });
    if (!m.geometry.boundingBox) m.geometry.computeBoundingBox();
    box.union(m.geometry.boundingBox!.clone().applyMatrix4(meshToModel));
    // the face people look at: the logo side if one was fitted, else the largest triangle
    const ln = m.userData.logoNormal as THREE.Vector3 | undefined;
    if (ln && best < Infinity) {
      normal.copy(ln);
      best = Infinity;
      continue;
    }
    const pos = m.geometry.getAttribute("position");
    const idx = m.geometry.getIndex();
    const n = idx ? idx.count : pos.count;
    for (let i = 0; i < n; i += 3) {
      a.fromBufferAttribute(pos, idx ? idx.getX(i) : i).applyMatrix4(meshToModel);
      b.fromBufferAttribute(pos, idx ? idx.getX(i + 1) : i + 1).applyMatrix4(meshToModel);
      c.fromBufferAttribute(pos, idx ? idx.getX(i + 2) : i + 2).applyMatrix4(meshToModel);
      const cross = b.clone().sub(a).cross(c.clone().sub(a));
      if (cross.length() > best) {
        best = cross.length();
        normal.copy(cross);
      }
    }
  }
  normal.normalize();
  const up = new THREE.Vector3(0, 1, 0);
  let u: THREE.Vector3, v: THREE.Vector3;
  if (Math.abs(normal.y) > 0.8) {
    // lying flat (floor graphic, ceiling banner): width along x, "height" along z
    u = new THREE.Vector3(1, 0, 0);
    v = new THREE.Vector3(0, 0, 1);
  } else {
    u = up.clone().cross(normal).normalize();
    v = up;
  }
  const n = u.clone().cross(v).normalize();
  const pivot = box.getCenter(new THREE.Vector3());
  // standing on the floor (totems, stand fronts): grow upwards instead of sinking into the floor
  if (Math.abs(normal.y) <= 0.8 && box.min.y < 1) pivot.y = box.min.y;
  return { pivot, axes: new THREE.Matrix4().makeBasis(u, v, n), parts };
}

/** Draw each spot at its admin-set size by scaling its real meshes about the spot's pivot. */
function applySpotScale(p: Prepared, scene: THREE.Object3D, scale: SpotScale | undefined) {
  const want = new Map<string, readonly [number, number]>();
  for (const [id, s] of scale ?? []) {
    if (!p.spotMeshes.has(id)) continue;
    if (Math.abs(s[0] - 1) > 1e-3 || Math.abs(s[1] - 1) > 1e-3) want.set(id, s);
  }
  for (const id of new Set([...p.scaled.keys(), ...want.keys()])) {
    const next = want.get(id);
    const prev = p.scaled.get(id);
    if (next && prev && next[0] === prev[0] && next[1] === prev[1]) continue;
    let basis = p.bases.get(id);
    if (!basis) {
      if (!next) continue;
      basis = spotBasis(scene, p.spotMeshes.get(id)!); // measured while the meshes are still untouched
      p.bases.set(id, basis);
    }
    // in model space: move pivot to origin, turn the face's axes onto x/y, scale, and back
    const w = next
      ? new THREE.Matrix4()
          .makeTranslation(basis.pivot.x, basis.pivot.y, basis.pivot.z)
          .multiply(basis.axes)
          .multiply(new THREE.Matrix4().makeScale(next[0], next[1], 1))
          .multiply(basis.axes.clone().transpose())
          .multiply(new THREE.Matrix4().makeTranslation(-basis.pivot.x, -basis.pivot.y, -basis.pivot.z))
      : null;
    for (const part of basis.parts) {
      if (w) {
        part.mesh.matrixAutoUpdate = false;
        part.mesh.matrix.copy(part.parentToModel.clone().invert().multiply(w).multiply(part.parentToModel).multiply(part.original));
      } else {
        part.mesh.matrix.copy(part.original);
        part.mesh.matrix.decompose(part.mesh.position, part.mesh.quaternion, part.mesh.scale);
        part.mesh.matrixAutoUpdate = true;
      }
      part.mesh.matrixWorldNeedsUpdate = true;
    }
    if (next) p.scaled.set(id, next);
    else p.scaled.delete(id);
  }
}

function applyHighlight(p: Prepared, h: SpotHighlight, pulse: number) {
  for (const [id, overlays] of p.overlays) {
    const live = h.status?.get(id);
    const state: SpotState = h.selected.has(id)
      ? "active"
      : h.hovered === id
        ? "hovered"
        : h.inCart.has(id)
          ? "in_cart"
          : live === "BOOKED"
            ? "booked"
            : live === "RESERVED"
              ? "reserved"
              : live === "UNAVAILABLE"
                ? "unavailable"
                : h.filtering && h.visible.has(id)
                  ? "filter_match"
                  : "neutral";
    for (const o of overlays) setOverlay(o, state, pulse);
  }
}

const liftRay = new THREE.Raycaster();

/**
 * The venue files put some panels where the hall model has a thick wall (a new banner drawn on the
 * wall's inner face, 19 cm behind the outer face people see). Move each flat spot panel that the
 * hall model covers on its viewing side out in front of that cover (at most 0.6 m).
 * Runs once per panel, after both models' collision trees are built.
 */
export function liftBuriedSpots(spotMeshes: THREE.Mesh[], blockers: THREE.Mesh[]) {
  const solid = (o: THREE.Object3D) => {
    const m = (o as THREE.Mesh).material as THREE.MeshPhysicalMaterial | undefined;
    return o.visible && !!m && !m.transparent && m.opacity === 1 && !(m.transmission > 0);
  };
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3();
  // the hall's middle: an outdoor sign faces away from it, an indoor one towards it. A panel facing
  // the other way is turned wrong, and pushing it would put it through the wall: leave it be.
  const hallBox = new THREE.Box3();
  for (const m of blockers) hallBox.expandByObject(m);
  const middle = hallBox.getCenter(new THREE.Vector3());
  for (const mesh of spotMeshes) {
    const ln = mesh.userData.logoNormal as THREE.Vector3 | undefined;
    if (!ln || mesh.userData.lifted) continue;
    mesh.userData.lifted = true;
    mesh.updateWorldMatrix(true, false);
    const env = ENVIRONMENT.get(mesh.userData.spotId as string);
    const centre = new THREE.Box3().setFromObject(mesh).getCenter(new THREE.Vector3());
    const outwards = ln.x * (centre.x - middle.x) + ln.z * (centre.z - middle.z) > 0;
    if (!env || (env === "outdoor") !== outwards) continue;
    const pos = mesh.geometry.getAttribute("position");
    const idx = mesh.geometry.getIndex();
    const count = idx ? idx.count : pos.count;
    const tris: { area: number; centre: THREE.Vector3 }[] = [];
    let total = 0, flat = 0;
    for (let i = 0; i < count; i += 3) {
      a.fromBufferAttribute(pos, idx ? idx.getX(i) : i).applyMatrix4(mesh.matrixWorld);
      b.fromBufferAttribute(pos, idx ? idx.getX(i + 1) : i + 1).applyMatrix4(mesh.matrixWorld);
      c.fromBufferAttribute(pos, idx ? idx.getX(i + 2) : i + 2).applyMatrix4(mesh.matrixWorld);
      n.subVectors(b, a).cross(c.clone().sub(a));
      const area = n.length() / 2;
      if (area < 1e-6) continue;
      total += area;
      if (Math.abs(n.normalize().dot(ln)) > 0.98) {
        flat += area;
        tris.push({ area, centre: a.clone().add(b).add(c).divideScalar(3) });
      }
    }
    // only flat panels: a column wrap or a box sign has faces all round and is never inside a wall
    if (!total || flat < 0.9 * total) continue;
    tris.sort((x, y) => y.area - x.area);
    const samples = tris.slice(0, 24);
    const depths: number[] = [];
    for (const t of samples) {
      liftRay.set(t.centre.clone().addScaledVector(ln, 0.004), ln);
      liftRay.near = 0;
      liftRay.far = 0.6;
      const hit = liftRay.intersectObjects(blockers, false).find((h) => solid(h.object));
      if (hit) depths.push(hit.distance + 0.004);
    }
    if (depths.length < 0.5 * samples.length) continue;
    depths.sort((x, y) => x - y);
    const lift = depths[Math.floor(0.8 * (depths.length - 1))] + 0.015;
    mesh.userData.liftedBy = lift;
    // move the geometry (shared with the highlight fill) and the outline along the panel's facing
    const local = ln.clone().transformDirection(mesh.matrixWorld.clone().invert()).multiplyScalar(lift);
    mesh.geometry.translate(local.x, local.y, local.z);
    if (mesh.geometry.boundsTree) mesh.geometry.computeBoundsTree();
    for (const child of mesh.children) {
      const g = (child as THREE.Mesh).geometry;
      if (g && g !== mesh.geometry) g.translate(local.x, local.y, local.z);
    }
  }
}

/**
 * Remove from the hall model whatever lies wholly inside one of the detail groups (the venue files'
 * real loading gates, where Venue Hive drew a closed box). The wall behind a gate is one big face
 * reaching well outside it and stays; the floor under it stays too. Removed triangles are collapsed
 * to a point, so material groups and index ranges stay as they are. Runs once per hall mesh.
 */
export function cutAwayInside(hallMeshes: THREE.Mesh[], detailMeshes: THREE.Mesh[]) {
  const groups = new Map<THREE.Object3D, THREE.Box3>();
  for (const m of detailMeshes) {
    let root: THREE.Object3D | null = m;
    while (root && !/^DETAIL_/.test(root.name)) root = root.parent;
    if (!root) continue;
    const box = groups.get(root) ?? new THREE.Box3();
    groups.set(root, box.union(new THREE.Box3().setFromObject(m)));
  }
  const boxes = [...groups.values()].map((b) => b.clone().expandByScalar(0.25));
  if (!boxes.length) return;
  const all = boxes.reduce((u, b) => u.union(b), new THREE.Box3());
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3();
  for (const mesh of hallMeshes) {
    if (mesh.userData.cutDone || mesh.userData.spotId) continue;
    mesh.userData.cutDone = true;
    mesh.updateWorldMatrix(true, false);
    if (!new THREE.Box3().setFromObject(mesh).intersectsBox(all)) continue;
    const geo = mesh.geometry;
    const pos = geo.getAttribute("position");
    const index = geo.getIndex();
    if (!index) continue; // collision trees index every mesh before this runs
    let cut = 0;
    for (let i = 0; i < index.count; i += 3) {
      a.fromBufferAttribute(pos, index.getX(i)).applyMatrix4(mesh.matrixWorld);
      b.fromBufferAttribute(pos, index.getX(i + 1)).applyMatrix4(mesh.matrixWorld);
      c.fromBufferAttribute(pos, index.getX(i + 2)).applyMatrix4(mesh.matrixWorld);
      const box = boxes.find((x) => x.containsPoint(a) && x.containsPoint(b) && x.containsPoint(c));
      if (!box) continue;
      // keep the ground: an upward face at the bottom of the box
      n.subVectors(b, a).cross(c.clone().sub(a)).normalize();
      if (n.y > 0.9 && Math.max(a.y, b.y, c.y) < box.min.y + 0.6) continue;
      const v = index.getX(i);
      index.setX(i + 1, v);
      index.setX(i + 2, v);
      cut++;
    }
    if (cut) {
      index.needsUpdate = true;
      if (geo.boundsTree) geo.computeBoundsTree();
    }
  }
}

/** Smallest on-screen size (pixels across) a fixed detail must have to be drawn. */
const MIN_PIXELS = 1.5;

/**
 * Screen-size culling: a fixed mesh (not an ad spot) whose bounding sphere would be under
 * MIN_PIXELS on screen leaves the camera's layer, so it is neither drawn nor picked. From above the
 * site that drops thousands of fittings, louvres and rooftop parts; close up they come back.
 */
interface CullState {
  frame: number;
  spheres: THREE.Sphere[] | null;
  /** the model's position the spheres were measured at: measured again when it moves (switching halls) */
  key: string;
}

function cullSmall(p: Prepared, state: CullState, key: string, camera: THREE.PerspectiveCamera, height: number) {
  if (!camera.isPerspectiveCamera) return;
  if (!state.spheres || state.key !== key || state.spheres.length !== p.meshes.length) {
    state.key = key;
    state.spheres = p.meshes.map((m) => {
      if (!m.geometry.boundingSphere) m.geometry.computeBoundingSphere();
      m.updateWorldMatrix(true, false);
      return m.geometry.boundingSphere!.clone().applyMatrix4(m.matrixWorld);
    });
  }
  const k = height / 2 / Math.tan((camera.fov * Math.PI) / 360);
  const eye = camera.position;
  p.meshes.forEach((m, i) => {
    if (m.userData.spotId) return;
    const s = state.spheres![i];
    const d = Math.max(s.center.distanceTo(eye) - s.radius, 0.1);
    const show = (2 * s.radius * k) / d >= MIN_PIXELS;
    if (show) m.layers.enable(0);
    else m.layers.disable(0);
  });
}

function setVisible(objects: THREE.Object3D[], visible: boolean) {
  for (const o of objects) o.visible = visible;
}

/** A Venue Hive hall / environment model, placed in Sela's shared frame. */
export function VenueModel({
  url,
  position,
  showRoof,
  surfaceToSpot,
  highlight,
  sketchup = false,
  exterior = false,
  onColliders,
  onReady,
  onSurfaces,
  spotScale,
  plainAds = false,
}: VenueModelProps) {
  const { scene } = useGLTF(url, DRACO);
  const prepared = useMemo(
    () => prepareOnce(scene, surfaceToSpot, sketchup, exterior, plainAds),
    [scene, surfaceToSpot, sketchup, exterior, plainAds],
  );

  useEffect(() => {
    onReady?.();
  }, [prepared, onReady]);

  useEffect(() => buildCollidersLater(prepared.colliders, () => onColliders?.({ meshes: prepared.colliders })), [prepared, onColliders]);

  useEffect(() => {
    // measure once the model sits at its final position
    const id = requestAnimationFrame(() => onSurfaces?.(measureSpots(prepared)));
    return () => cancelAnimationFrame(id);
  }, [prepared, onSurfaces, position]);

  useEffect(() => {
    setVisible(prepared.roofs, showRoof);
  }, [prepared, showRoof]);

  useEffect(() => {
    applySpotScale(prepared, scene, spotScale);
  }, [prepared, scene, spotScale]);

  const cull = useRef<CullState>({ frame: 0, spheres: null, key: "" });

  useFrame(({ clock, camera, size }) => {
    // the cutaway only applies from above: once the camera is down inside a hall (zone view,
    // close-up, zooming in), its ceiling is back so the hall looks real from the inside
    if (!showRoof) setVisible(prepared.roofs, camera.position.y < prepared.roofTop + position[1] + 1);
    // skip drawing fixed details too small to see from here (a few times a second is enough)
    if (cull.current.frame++ % 15 === 0) cullSmall(prepared, cull.current, `${position.join(",")}`, camera as THREE.PerspectiveCamera, size.height);
    applyHighlight(prepared, highlight, 0.5 + 0.5 * Math.sin(clock.getElapsedTime() * 4));
  });

  return <primitive object={scene} position={position} />;
}
