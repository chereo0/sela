import * as THREE from "three";

/**
 * Realistic outdoor paving for the site's plazas. The Venue Hive model's own paving ("Matte Stack")
 * is a flat grey slab texture with bright white joints, mapped so each slab is ~5.7 m: from the
 * camera it reads as a white grid. This draws concrete pavers instead (per-stone tone variation,
 * grain, darker recessed joints) plus a matching bump map, sized to ~0.7 m stones.
 */
const SIZE = 1024;
const STONES = 8; // per texture side
/** Texture repeats over one UV unit of the source mapping (≈45.7 m), so a stone is ≈ 0.7 m */
export const PAVING_REPEAT = 8;
/** Material names in the venue models that get this paving */
export const PAVING_MATERIAL = /matte stack/i;

let cache: { map: THREE.CanvasTexture; bump: THREE.CanvasTexture } | null = null;

/** Small deterministic random (same stones every load). */
function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export function pavingTextures(): { map: THREE.CanvasTexture; bump: THREE.CanvasTexture } {
  if (cache) return cache;
  const color = document.createElement("canvas");
  const height = document.createElement("canvas");
  color.width = color.height = height.width = height.height = SIZE;
  const c = color.getContext("2d")!;
  const h = height.getContext("2d")!;
  const rand = rng(7);
  const cell = SIZE / STONES;
  const joint = Math.max(3, Math.round(cell * 0.035));

  // joints: dark, low
  c.fillStyle = "#5d5a55";
  c.fillRect(0, 0, SIZE, SIZE);
  h.fillStyle = "#000";
  h.fillRect(0, 0, SIZE, SIZE);

  for (let row = 0; row < STONES; row++) {
    for (let col = 0; col < STONES; col++) {
      // warm light-grey concrete, each stone a little different
      const tone = 168 + (rand() - 0.5) * 26;
      const warm = (rand() - 0.5) * 6;
      const x = col * cell + joint / 2, y = row * cell + joint / 2, w = cell - joint, s = cell - joint;
      c.fillStyle = `rgb(${tone + warm + 4}, ${tone + 1}, ${tone - warm - 4})`;
      c.fillRect(x, y, w, s);
      // soft bevel: stones slightly raised in the middle
      const g = h.createRadialGradient(x + w / 2, y + s / 2, w * 0.2, x + w / 2, y + s / 2, w * 0.75);
      g.addColorStop(0, "#fff");
      g.addColorStop(1, "#d8d8d8");
      h.fillStyle = g;
      h.fillRect(x, y, w, s);
      // a few stains / weathering patches
      for (let k = 0; k < 3; k++) {
        const r = cell * (0.08 + rand() * 0.2);
        const px = x + rand() * w, py = y + rand() * s;
        const st = c.createRadialGradient(px, py, 0, px, py, r);
        const a = 0.04 + rand() * 0.06;
        st.addColorStop(0, `rgba(70,66,60,${a})`);
        st.addColorStop(1, "rgba(70,66,60,0)");
        c.fillStyle = st;
        c.fillRect(px - r, py - r, r * 2, r * 2);
      }
    }
  }

  // fine grain over everything (concrete aggregate)
  const img = c.getImageData(0, 0, SIZE, SIZE);
  const hi = h.getImageData(0, 0, SIZE, SIZE);
  for (let i = 0; i < img.data.length; i += 4) {
    const n = (rand() - 0.5) * 18;
    img.data[i] += n;
    img.data[i + 1] += n;
    img.data[i + 2] += n;
    hi.data[i] = hi.data[i + 1] = hi.data[i + 2] = Math.max(0, hi.data[i] + (rand() - 0.5) * 30);
  }
  c.putImageData(img, 0, 0);
  h.putImageData(hi, 0, 0);

  const make = (canvas: HTMLCanvasElement, srgb: boolean) => {
    const t = new THREE.CanvasTexture(canvas);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(PAVING_REPEAT, PAVING_REPEAT);
    t.anisotropy = 16;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
  cache = { map: make(color, true), bump: make(height, false) };
  return cache;
}

/** Road surfaces in the venue models whose own UVs are broken (stretched streaks along the curves) */
export const ASPHALT_MATERIAL = /asphalt/i;
/** Metres of road covered by one copy of the generated asphalt */
const ASPHALT_TILE = 4;

let asphaltCache: { map: THREE.CanvasTexture; bump: THREE.CanvasTexture } | null = null;

/**
 * Asphalt drawn in the browser: dark grey, fine low-contrast aggregate and faint wear patches.
 * The model's own asphalt photo is a close-up of coarse stones; at road scale it reads as gravel.
 */
function asphaltTextures() {
  if (asphaltCache) return asphaltCache;
  const S = 1024;
  const color = document.createElement("canvas");
  const height = document.createElement("canvas");
  color.width = color.height = height.width = height.height = S;
  const c = color.getContext("2d")!;
  const h = height.getContext("2d")!;
  const rand = rng(11);
  c.fillStyle = "#4a4b4d";
  c.fillRect(0, 0, S, S);
  h.fillStyle = "#808080";
  h.fillRect(0, 0, S, S);
  // wear: soft lighter / darker patches (drawn wrapped so the tile repeats seamlessly)
  for (let k = 0; k < 40; k++) {
    const r = S * (0.05 + rand() * 0.15);
    const x = rand() * S, y = rand() * S;
    const light = rand() < 0.5;
    const a = 0.03 + rand() * 0.05;
    for (const dx of [-S, 0, S])
      for (const dy of [-S, 0, S]) {
        const g = c.createRadialGradient(x + dx, y + dy, 0, x + dx, y + dy, r);
        g.addColorStop(0, light ? `rgba(120,118,112,${a})` : `rgba(20,20,22,${a})`);
        g.addColorStop(1, "rgba(0,0,0,0)");
        c.fillStyle = g;
        c.fillRect(x + dx - r, y + dy - r, 2 * r, 2 * r);
      }
  }
  // aggregate: per-pixel grain plus small light stones
  const img = c.getImageData(0, 0, S, S);
  const hi = h.getImageData(0, 0, S, S);
  for (let i = 0; i < img.data.length; i += 4) {
    let n = (rand() - 0.5) * 22;
    let b = (rand() - 0.5) * 60;
    if (rand() < 0.012) {
      n += 30 + rand() * 25; // a pale stone chip
      b += 70;
    }
    img.data[i] += n;
    img.data[i + 1] += n;
    img.data[i + 2] += n + 1;
    hi.data[i] = hi.data[i + 1] = hi.data[i + 2] = 128 + b;
  }
  c.putImageData(img, 0, 0);
  h.putImageData(hi, 0, 0);
  const make = (canvas: HTMLCanvasElement, srgb: boolean) => {
    const t = new THREE.CanvasTexture(canvas);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 16;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
  asphaltCache = { map: make(color, true), bump: make(height, false) };
  return asphaltCache;
}

/** The venue's roads and hard ground from the master site model (scripts/blender/roads.py): mesh name → metres per texture repeat. */
const ROAD_TILES: Record<string, number> = { ROAD_Exposed_Aggregate: 2.5, ROAD_Polished_Concrete: 4 };

/**
 * Map a road mesh from above at its texture's real size, measured from the mesh's own corner
 * (site coordinates run into the thousands; UVs that large swim on the GPU).
 */
export function projectRoad(mesh: THREE.Mesh) {
  const tile = ROAD_TILES[mesh.name];
  if (!tile) return;
  const pos = mesh.geometry.getAttribute("position");
  const uv = new Float32Array(pos.count * 2);
  const v = new THREE.Vector3();
  mesh.updateWorldMatrix(true, false);
  mesh.geometry.computeBoundingBox();
  const o = mesh.geometry.boundingBox!.min.clone().applyMatrix4(mesh.matrixWorld);
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld);
    uv[2 * i] = (v.x - o.x) / tile;
    uv[2 * i + 1] = -(v.z - o.z) / tile;
  }
  mesh.geometry.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  for (const m of (Array.isArray(mesh.material) ? mesh.material : [mesh.material]) as THREE.MeshStandardMaterial[]) {
    if (m.map) {
      m.map.wrapS = m.map.wrapT = THREE.RepeatWrapping;
      m.map.anisotropy = 16;
      m.map.needsUpdate = true;
    }
    m.roughness = 0.9;
    m.metalness = 0;
    m.side = THREE.FrontSide;
    m.needsUpdate = true;
  }
  mesh.receiveShadow = true;
}

/** The outdoor model's own ground that the road layer replaces: its asphalt, and flat concrete slabs at road level. */
const OLD_ROAD = /^Asphalt Texture$/;
const OLD_SLAB = /^Concrete$/;

/** Height (site metres) the old road surfaces are lowered to: under the road layer (about 0.49 m). */
const OLD_ROAD_LEVEL = 0.4;

/**
 * Put the outdoor model's old road surfaces under the road layer: upward faces of its asphalt (at
 * 0.625 m it would cover the new roads) and of its plain concrete ground below 0.6 m go down to
 * 0.40 m. Where the road layer has a surface it now shows; where it has none, the old one still
 * fills the gap. Kerbs, steps and markings stay where they are.
 */
export function hideOldRoads(mesh: THREE.Mesh) {
  const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
  if (!mats.some((m) => OLD_ROAD.test(m.name) || OLD_SLAB.test(m.name))) return;
  const geo = mesh.geometry;
  const pos = geo.getAttribute("position") as THREE.BufferAttribute;
  const index = geo.getIndex();
  const count = index ? index.count : pos.count;
  const groups = geo.groups.length ? geo.groups : [{ start: 0, count, materialIndex: 0 }];
  const at = (i: number) => (index ? index.getX(i) : i);
  mesh.updateWorldMatrix(true, false);
  const toLocal = mesh.matrixWorld.clone().invert();
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3();
  const lower = new Set<number>();
  for (const g of groups) {
    const name = mats[g.materialIndex ?? 0]?.name ?? "";
    const road = OLD_ROAD.test(name), slab = OLD_SLAB.test(name);
    if (!road && !slab) continue;
    for (let i = g.start; i < g.start + g.count; i += 3) {
      a.fromBufferAttribute(pos, at(i)).applyMatrix4(mesh.matrixWorld);
      b.fromBufferAttribute(pos, at(i + 1)).applyMatrix4(mesh.matrixWorld);
      c.fromBufferAttribute(pos, at(i + 2)).applyMatrix4(mesh.matrixWorld);
      n.subVectors(b, a).cross(c.clone().sub(a)).normalize();
      if (n.y < 0.9) continue;
      if (slab && Math.max(a.y, b.y, c.y) > 0.6) continue;
      lower.add(at(i)).add(at(i + 1)).add(at(i + 2));
    }
  }
  if (!lower.size) return;
  const v = new THREE.Vector3();
  for (const k of lower) {
    v.fromBufferAttribute(pos, k).applyMatrix4(mesh.matrixWorld);
    if (v.y <= OLD_ROAD_LEVEL) continue;
    v.y = OLD_ROAD_LEVEL;
    v.applyMatrix4(toLocal);
    pos.setXYZ(k, v.x, v.y, v.z);
  }
  pos.needsUpdate = true;
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
}

/**
 * Re-map a flat ground mesh straight from above (world X/Z), so its texture keeps the same scale
 * everywhere instead of following the model's broken UVs. Only for meshes that carry nothing else.
 */
export function projectAsphalt(mesh: THREE.Mesh) {
  const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
  if (!mats.every((m) => ASPHALT_MATERIAL.test(m.name))) return;
  const pos = mesh.geometry.getAttribute("position");
  const uv = new Float32Array(pos.count * 2);
  const v = new THREE.Vector3();
  mesh.updateWorldMatrix(true, false);
  // measured from the mesh's own corner: site coordinates are in the thousands, and UVs that large
  // lose precision on the GPU (the texture would swim)
  mesh.geometry.computeBoundingBox();
  const o = mesh.geometry.boundingBox!.min.clone().applyMatrix4(mesh.matrixWorld);
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld);
    uv[2 * i] = (v.x - o.x) / ASPHALT_TILE;
    uv[2 * i + 1] = -(v.z - o.z) / ASPHALT_TILE;
  }
  mesh.geometry.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  const { map, bump } = asphaltTextures();
  for (const m of mats as THREE.MeshStandardMaterial[]) {
    m.map = map;
    m.normalMap = null;
    m.bumpMap = bump;
    m.bumpScale = 0.6;
    m.color.setHex(0xffffff);
    m.roughness = 0.92; // weathered asphalt is matte
    m.metalness = 0;
    m.needsUpdate = true;
  }
}

/** Swap a venue material's flat slab texture for the paving. */
export function applyPaving(m: THREE.MeshStandardMaterial) {
  const { map, bump } = pavingTextures();
  m.map = map;
  m.bumpMap = bump;
  m.bumpScale = 1.5;
  m.color.setHex(0xffffff);
  m.roughness = 0.88;
  m.metalness = 0;
  m.needsUpdate = true;
}
