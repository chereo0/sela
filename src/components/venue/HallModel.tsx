"use client";

import { useGLTF } from "@react-three/drei";
import { useEffect, useMemo } from "react";
import * as THREE from "three";
import { acceleratedRaycast, computeBoundsTree, disposeBoundsTree } from "three-mesh-bvh";
import type { WalkWorld } from "./Controls";

// Fast raycasts against the (large) hall meshes — used for walking collision.
THREE.Mesh.prototype.raycast = acceleratedRaycast;
THREE.BufferGeometry.prototype.computeBoundsTree = computeBoundsTree;
THREE.BufferGeometry.prototype.disposeBoundsTree = disposeBoundsTree;

const DRACO_PATH = "/draco/";

export interface HallColliders {
  /** Meshes the visitor collides with (everything except the roof/ceiling). */
  meshes: THREE.Mesh[];
}

interface HallModelProps {
  url: string;
  /** Show the roof / ceiling (walk mode) or cut it away (explore mode). */
  showRoof: boolean;
  onColliders: (c: HallColliders) => void;
}

const NO_RAYCAST = () => {};

function prepare(scene: THREE.Object3D): HallColliders {
  const meshes: THREE.Mesh[] = [];
  scene.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    let roof = false;
    for (let p: THREE.Object3D | null = mesh; p; p = p.parent) if (p.name.startsWith("ROOF")) roof = true;
    mesh.userData.roof = roof;
    if (roof) {
      // roof / ceiling is only scenery: no collisions, no pointer picking (saves a lot of CPU)
      mesh.raycast = NO_RAYCAST;
    } else if (!mesh.geometry.boundsTree) {
      mesh.geometry.computeBoundsTree();
    }
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const m of mats) {
      const std = m as THREE.MeshStandardMaterial;
      // SketchUp exports are often fully metallic/black in PBR — make them read well
      if ("metalness" in std) std.metalness = Math.min(std.metalness, 0.3);
      if ("roughness" in std) std.roughness = Math.max(std.roughness, 0.45);
      m.side = THREE.DoubleSide;
    }
    if (!roof) meshes.push(mesh);
  });
  return { meshes };
}

const BODY_RADIUS = 0.45;
const DOWN = new THREE.Vector3(0, -1, 0);

/** Walking rules for a real hall: raycast against its walls, columns and floor. */
export function modelWorld(colliders: HallColliders, start: [number, number, number]): WalkWorld {
  const ray = new THREE.Raycaster();
  ray.firstHitOnly = true;
  const dir = new THREE.Vector3();
  const origin = new THREE.Vector3();
  const hit = (o: THREE.Vector3, d: THREE.Vector3, far: number) => {
    ray.set(o, d);
    ray.far = far;
    return ray.intersectObjects(colliders.meshes, false)[0] ?? null;
  };
  return {
    start,
    blocked: (from, to) => {
      dir.subVectors(to, from).setY(0);
      const len = dir.length();
      if (len < 1e-6) return false;
      dir.divideScalar(len);
      // check at knee and chest height (eye is 1.7 m above the floor)
      for (const drop of [1.25, 0.45]) {
        origin.set(from.x, from.y - drop, from.z);
        if (hit(origin, dir, len + BODY_RADIUS)) return true;
      }
      return false;
    },
    floorAt: (x, z, fromY) => {
      origin.set(x, fromY, z);
      const h = hit(origin, DOWN, fromY + 60);
      return h ? h.point.y : null;
    },
    openYaw: (x, y, z) => {
      // look along the longest clear line of sight (32 directions, at eye height)
      let best = -1;
      let bestYaw: number | null = null;
      for (let i = 0; i < 32; i++) {
        const yaw = (i / 32) * Math.PI * 2;
        dir.set(-Math.sin(yaw), 0, -Math.cos(yaw)); // matches the walk camera's forward
        origin.set(x, y, z);
        const h = hit(origin, dir, 600);
        // a ray that escapes (open door / gap) is a view outside the hall — ignore it
        const d = h ? h.distance : 0;
        if (d > best) {
          best = d;
          bestYaw = yaw;
        }
      }
      return bestYaw;
    },
  };
}

function setRoofVisible(scene: THREE.Object3D, visible: boolean) {
  scene.traverse((obj) => {
    if (obj.userData.roof) obj.visible = visible;
  });
}

/** A real venue hall exported from Blender (Draco GLB, chunks named HALL_* / ROOF_*). */
export function HallModel({ url, showRoof, onColliders }: HallModelProps) {
  const { scene } = useGLTF(url, DRACO_PATH);
  const colliders = useMemo(() => prepare(scene), [scene]);

  useEffect(() => onColliders(colliders), [colliders, onColliders]);
  useEffect(() => setRoofVisible(scene, showRoof), [scene, showRoof]);

  return <primitive object={scene} />;
}
