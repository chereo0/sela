import * as THREE from "three";

/**
 * Venue Hive's exports collapse the texture coordinates of many faces to a line (the SketchUp export
 * lost their mapping): the texture is then dragged across the face as streaks, most visibly on the
 * halls' outer walls. Give those faces a flat projection at the texture's own scale (taken from the
 * faces of the same material that are mapped fine), so the wall shows its real, even texture.
 */
const DEGENERATE = 0.002; // uv area / (uv span)² below this: a sliver, not a mapped face
const DEFAULT_TILE = 2; // metres per texture repeat when a material has no well-mapped face

export function fixStretchedUVs(mesh: THREE.Mesh) {
  const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
  if (!mats.some((m) => (m as THREE.MeshStandardMaterial).map)) return;
  const src = mesh.geometry;
  const pos = src.getAttribute("position");
  const uv = src.getAttribute("uv");
  if (!pos || !uv) return;
  const idx = src.getIndex();
  const count = idx ? idx.count : pos.count;
  const at = (i: number) => (idx ? idx.getX(i) : i);
  const groups = src.groups.length ? src.groups : [{ start: 0, count, materialIndex: 0 }];
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3();

  // per material: which triangles are slivers, and how many metres one texture repeat covers
  const bad: number[] = [];
  const tileOf = new Map<number, number>();
  for (const g of groups) {
    const mat = mats[g.materialIndex ?? 0] as THREE.MeshStandardMaterial | undefined;
    if (!mat?.map) continue;
    const scales: number[] = [];
    for (let i = g.start; i < g.start + g.count; i += 3) {
      const i0 = at(i), i1 = at(i + 1), i2 = at(i + 2);
      a.fromBufferAttribute(pos, i0);
      b.fromBufferAttribute(pos, i1);
      c.fromBufferAttribute(pos, i2);
      const area = n.subVectors(b, a).cross(c.clone().sub(a)).length() / 2;
      if (area < 1e-4) continue;
      const u0 = uv.getX(i0), v0 = uv.getY(i0), u1 = uv.getX(i1), v1 = uv.getY(i1), u2 = uv.getX(i2), v2 = uv.getY(i2);
      const uvArea = Math.abs((u1 - u0) * (v2 - v0) - (u2 - u0) * (v1 - v0)) / 2;
      const span = Math.max(Math.max(u0, u1, u2) - Math.min(u0, u1, u2), Math.max(v0, v1, v2) - Math.min(v0, v1, v2));
      if (span === 0 || uvArea / (span * span) < DEGENERATE) bad.push(i);
      else if (area > 0.05) scales.push(Math.sqrt(area / uvArea));
    }
    scales.sort((x, y) => x - y);
    tileOf.set(g.materialIndex ?? 0, scales.length >= 3 ? scales[scales.length >> 1] : DEFAULT_TILE);
  }
  if (!bad.length) return;

  // slivers' corners can be shared with well-mapped faces: give every triangle its own corners first
  const geo = idx ? src.toNonIndexed() : src;
  const p = geo.getAttribute("position");
  const t = geo.getAttribute("uv") as THREE.BufferAttribute;
  const materialAt = (i: number) => groups.find((g) => i >= g.start && i < g.start + g.count)?.materialIndex ?? 0;
  for (const i of bad) {
    const tile = tileOf.get(materialAt(i)) ?? DEFAULT_TILE;
    a.fromBufferAttribute(p, i);
    b.fromBufferAttribute(p, i + 1);
    c.fromBufferAttribute(p, i + 2);
    n.subVectors(b, a).cross(c.clone().sub(a)).normalize();
    for (let k = 0; k < 3; k++) {
      const x = p.getX(i + k), y = p.getY(i + k), z = p.getZ(i + k);
      let s: number, r: number;
      if (Math.abs(n.y) > 0.7) {
        // floors, ceilings, tops: seen from above
        s = x;
        r = z;
      } else {
        // walls: along the wall horizontally, up the wall vertically
        const len = Math.hypot(n.x, n.z) || 1;
        s = (x * -n.z + z * n.x) / len;
        r = y;
      }
      t.setXY(i + k, s / tile, r / tile);
    }
  }
  t.needsUpdate = true;
  if (geo !== src) {
    mesh.geometry = geo;
    src.dispose();
  }
}
