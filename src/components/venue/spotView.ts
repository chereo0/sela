import * as THREE from "three";
import type { AdSpot } from "@/lib/types";

export interface SpotView {
  target: THREE.Vector3;
  camera: THREE.Vector3;
}

/** World-space center of the ad face. */
export function spotCenter(spot: AdSpot): THREE.Vector3 {
  const [x, y, z] = spot.position;
  if (spot.placement === "stand") return new THREE.Vector3(x, 0.45 + spot.height / 2, z);
  return new THREE.Vector3(x, y, z);
}

/** Where the camera should fly to look at a spot. */
export function spotView(spot: AdSpot): SpotView {
  const target = spotCenter(spot);
  const size = Math.max(spot.width, spot.height);

  if (spot.placement === "floor") {
    return { target, camera: target.clone().add(new THREE.Vector3(0, size * 1.4 + 2, size * 1.2 + 2)) };
  }

  const normal = new THREE.Vector3(Math.sin(spot.rotationY), 0, Math.cos(spot.rotationY));
  const distance = size * 1.15 + 2.5;
  const camera = target.clone().addScaledVector(normal, distance);
  camera.y = Math.max(1.7, target.y - (spot.placement === "hanging" ? 2.2 : 0.4));
  return { target, camera };
}
