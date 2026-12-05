import * as THREE from "three";

/**
 * Ad-surface dressing, ported from how Venue Hive (3d.impressiv.sa) shows its spots:
 * each ad panel gets the Sela logo fitted onto its largest clear flat area (UVs generated
 * at load time), panels too small for it get the neutral slate colour, and a highlight
 * overlay + outline sits on top for hover / selected / in-cart / filter-match states.
 */

export const LOGO_URL = "/venue/sela-logo.png";
const LOGO_ASPECT = 1024 / 391;
const GRID = 48;

/** Venue Hive's spot state colours and overlay / outline opacities */
export const SPOT_STATES = {
  neutral: { color: "#cbd5e1", fill: 0, edge: 0 },
  filter_match: { color: "#3b82f6", fill: 0.58, edge: 0.5 },
  in_cart: { color: "#34d399", fill: 0.82, edge: 0.8 },
  hovered: { color: "#7c3aed", fill: 0.82, edge: 0.9 },
  active: { color: "#7c3aed", fill: 0.9, edge: 1 },
  // live booking state (Sela): sold, held by a pending request, taken off sale
  booked: { color: "#ef4444", fill: 0.45, edge: 0.7 },
  reserved: { color: "#f59e0b", fill: 0.45, edge: 0.7 },
  unavailable: { color: "#64748b", fill: 0.5, edge: 0.5 },
} as const;
export type SpotState = keyof typeof SPOT_STATES;

let logo: THREE.Texture | null = null;
function logoTexture(): THREE.Texture {
  if (!logo) {
    logo = new THREE.TextureLoader().load(LOGO_URL);
    logo.colorSpace = THREE.SRGBColorSpace;
    logo.wrapS = logo.wrapT = THREE.ClampToEdgeWrapping;
    logo.anisotropy = 8;
  }
  return logo;
}

/** The logo as a lit screen shows it: light mark on black. Black at every edge, so the rest of the panel stays dark. */
let screen: THREE.CanvasTexture | null = null;
function screenTexture(): THREE.CanvasTexture {
  if (!screen) {
    const canvas = document.createElement("canvas");
    canvas.width = 1024;
    canvas.height = Math.round(1024 / LOGO_ASPECT);
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#000";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.anisotropy = 8;
    const img = new Image();
    img.onload = () => {
      // the logo file is black on white: inverted, and kept off the edges
      ctx.filter = "invert(1)";
      const pad = 0.04 * canvas.height;
      ctx.drawImage(img, pad, pad, canvas.width - 2 * pad, canvas.height - 2 * pad);
      ctx.filter = "none";
      tex.needsUpdate = true;
    };
    img.src = LOGO_URL;
    screen = tex;
  }
  return screen;
}

interface Tri {
  index: number;
  area: number;
  normal: THREE.Vector3;
  offset: number;
}
interface Plane {
  normal: THREE.Vector3;
  triangles: Tri[];
  area: number;
  pieces: number;
}
interface Basis {
  points: [number, number][];
  uMin: number;
  vMin: number;
  width: number;
  height: number;
}
interface LogoRect {
  u0: number;
  v0: number;
  width: number;
  height: number;
  capacity: number;
}

const Y = new THREE.Vector3(0, 1, 0);
const Z = new THREE.Vector3(0, 0, 1);

/** flat, connected pieces of the mesh, biggest first */
function planes(world: Float32Array, keys: string[]): Plane[] {
  const n = world.length / 9;
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), cr = new THREE.Vector3();
  const tris: Tri[] = [];
  for (let t = 0; t < n; t++) {
    a.fromArray(world, 9 * t);
    b.fromArray(world, 9 * t + 3);
    c.fromArray(world, 9 * t + 6);
    cr.crossVectors(b.clone().sub(a), c.clone().sub(a));
    const area = cr.length();
    if (area === 0) continue;
    const normal = cr.clone().divideScalar(area);
    tris.push({ index: t, area, normal, offset: normal.x * (a.x - world[0]) + normal.y * (a.y - world[1]) + normal.z * (a.z - world[2]) });
  }
  tris.sort((x, y) => y.area - x.area);
  const groups: { normal: THREE.Vector3; offset: number; triangles: Tri[] }[] = [];
  for (const t of tris) {
    const g = groups.find((g) => g.normal.dot(t.normal) > 0.985 && Math.abs(g.offset - t.offset) <= 0.02);
    if (g) g.triangles.push(t);
    else groups.push({ normal: t.normal.clone(), offset: t.offset, triangles: [t] });
  }
  const out: Plane[] = [];
  for (const g of groups) {
    // split each plane into connected pieces (shared vertices)
    const parent = g.triangles.map((_, i) => i);
    const find = (i: number): number => {
      while (parent[i] !== i) i = parent[i] = parent[parent[i]];
      return i;
    };
    const seen = new Map<string, number>();
    g.triangles.forEach((t, i) => {
      for (let k = 0; k < 3; k++) {
        const key = keys[3 * t.index + k];
        const j = seen.get(key);
        if (j === undefined) seen.set(key, i);
        else {
          const ri = find(i), rj = find(j);
          if (ri !== rj) parent[ri] = rj;
        }
      }
    });
    const pieces = new Map<number, Tri[]>();
    g.triangles.forEach((t, i) => {
      const r = find(i);
      const list = pieces.get(r);
      if (list) list.push(t);
      else pieces.set(r, [t]);
    });
    for (const p of pieces.values()) out.push({ normal: g.normal, triangles: p, area: p.reduce((s, t) => s + t.area, 0), pieces: 1 });
  }
  return out.sort((x, y) => y.area - x.area);
}

function centreOf(tris: Tri[], world: Float32Array): THREE.Vector3 {
  const c = new THREE.Vector3();
  let total = 0;
  for (const t of tris) {
    const i = 9 * t.index;
    c.x += (t.area * (world[i] + world[i + 3] + world[i + 6])) / 3;
    c.y += (t.area * (world[i + 1] + world[i + 4] + world[i + 7])) / 3;
    c.z += (t.area * (world[i + 2] + world[i + 5] + world[i + 8])) / 3;
    total += t.area;
  }
  return total > 0 ? c.divideScalar(total) : c;
}

/** merge coplanar pieces facing the same way (a panel split by mullions reads as one sign) */
function surfaces(pieces: Plane[], world: Float32Array): Plane[] {
  const centre = new THREE.Vector3();
  let total = 0;
  for (const p of pieces) {
    centre.addScaledVector(centreOf(p.triangles, world), p.area);
    total += p.area;
  }
  centre.divideScalar(total || 1);
  const out: (Plane & { offset: number })[] = [];
  for (const p of pieces) {
    const offset = p.normal.dot(centreOf(p.triangles, world).sub(centre));
    const b = basis(p, world);
    const into = b && Math.min(b.width, b.height) >= 0.2 && out.find((o) => o.normal.dot(p.normal) > 0.985 && Math.abs(o.offset - offset) <= 0.15);
    if (into) {
      for (const tri of p.triangles) into.triangles.push(tri);
      into.area += p.area;
      into.pieces += 1;
    } else out.push({ ...p, triangles: [...p.triangles], offset });
  }
  return out.sort((x, y) => y.area - x.area);
}

/** 2D coordinates of a plane's vertices: u to the right, v up, as seen from the front */
function basis(p: Plane, world: Float32Array): (Basis & { tangent: THREE.Vector3; bitangent: THREE.Vector3 }) | null {
  let tangent = new THREE.Vector3().crossVectors(Math.abs(p.normal.y) > 0.9 ? Z : Y, p.normal).normalize();
  let bitangent = new THREE.Vector3().crossVectors(p.normal, tangent).normalize();
  if (tangent.lengthSq() === 0 || bitangent.lengthSq() === 0) return null;
  const project = (): Basis => {
    const points: [number, number][] = [];
    let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
    for (const t of p.triangles)
      for (let k = 0; k < 3; k++) {
        const i = 9 * t.index + 3 * k;
        const u = world[i] * tangent.x + world[i + 1] * tangent.y + world[i + 2] * tangent.z;
        const v = world[i] * bitangent.x + world[i + 1] * bitangent.y + world[i + 2] * bitangent.z;
        points.push([u, v]);
        u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v);
      }
    return { points, uMin: u0, vMin: v0, width: u1 - u0, height: v1 - v0 };
  };
  let b = project();
  // floors / ceilings: align the logo with the panel's own long edge (minimum-area rectangle)
  if (Math.abs(p.normal.y) > 0.9) {
    const r = minAreaRect(b.points);
    if (r) {
      const t2 = tangent.clone().multiplyScalar(r.ux).addScaledVector(bitangent, r.uy);
      bitangent = tangent.clone().multiplyScalar(-r.uy).addScaledVector(bitangent, r.ux);
      tangent = t2;
      b = project();
    }
  }
  return b.width > 1e-6 && b.height > 1e-6 ? { ...b, tangent, bitangent } : null;
}

function hull(pts: [number, number][]): [number, number][] {
  const s = [...pts].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o: number[], a: number[], b: number[]) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const half = (list: [number, number][]) => {
    const h: [number, number][] = [];
    for (const p of list) {
      while (h.length >= 2 && cross(h[h.length - 2], h[h.length - 1], p) <= 0) h.pop();
      h.push(p);
    }
    return h;
  };
  const lower = half(s), upper = half([...s].reverse());
  return lower.slice(0, -1).concat(upper.slice(0, -1));
}

function minAreaRect(pts: [number, number][]): { ux: number; uy: number } | null {
  const h = hull(pts);
  if (h.length < 3) return null;
  let best: { area: number; ux: number; uy: number } | null = null;
  for (let i = 0; i < h.length; i++) {
    const [x0, y0] = h[i], [x1, y1] = h[(i + 1) % h.length];
    const len = Math.hypot(x1 - x0, y1 - y0);
    if (len === 0) continue;
    const ux = (x1 - x0) / len, uy = (y1 - y0) / len;
    let a0 = Infinity, a1 = -Infinity, b0 = Infinity, b1 = -Infinity;
    for (const [x, y] of h) {
      const a = x * ux + y * uy, b = -x * uy + y * ux;
      a0 = Math.min(a0, a); a1 = Math.max(a1, a); b0 = Math.min(b0, b); b1 = Math.max(b1, b);
    }
    const area = (a1 - a0) * (b1 - b0);
    if (!best || area < best.area) best = { area, ux, uy };
  }
  return best;
}

/** the biggest logo-shaped rectangle that sits on solid panel, as close to its middle as possible */
interface Hole {
  uMin: number;
  uMax: number;
  vMin: number;
  vMax: number;
}

function fitRect(points: [number, number][], uMin: number, vMin: number, width: number, height: number, gap: number, holes: Hole[] = []): LogoRect | null {
  const cw = width / GRID, ch = height / GRID;
  const corner = new Uint8Array((GRID + 1) * (GRID + 1));
  for (let i = 0; i < points.length; i += 3) {
    const [ax, ay] = points[i], [bx, by] = points[i + 1], [cx, cy] = points[i + 2];
    const det = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
    if (det === 0) continue;
    const x0 = Math.max(0, Math.floor((Math.min(ax, bx, cx) - uMin) / cw)), x1 = Math.min(GRID, Math.ceil((Math.max(ax, bx, cx) - uMin) / cw));
    const y0 = Math.max(0, Math.floor((Math.min(ay, by, cy) - vMin) / ch)), y1 = Math.min(GRID, Math.ceil((Math.max(ay, by, cy) - vMin) / ch));
    for (let y = y0; y <= y1; y++) {
      const py = vMin + y * ch;
      for (let x = x0; x <= x1; x++) {
        if (corner[y * (GRID + 1) + x]) continue;
        const px = uMin + x * cw;
        const l1 = ((bx - px) * (cy - py) - (by - py) * (cx - px)) / det;
        const l2 = ((cx - px) * (ay - py) - (cy - py) * (ax - px)) / det;
        if (l1 >= -1e-6 && l2 >= -1e-6 && 1 - l1 - l2 >= -1e-6) corner[y * (GRID + 1) + x] = 1;
      }
    }
  }
  const cell = new Uint8Array(GRID * GRID);
  for (let y = 0; y < GRID; y++)
    for (let x = 0; x < GRID; x++) {
      const k = y * (GRID + 1) + x;
      cell[y * GRID + x] = corner[k] && corner[k + 1] && corner[k + GRID + 1] && corner[k + GRID + 2] ? 1 : 0;
    }
  // close the thin gaps between pieces of one sign (mullions)
  if (gap > 0) {
    const close = (span: number, at: (row: number, col: number) => number) => {
      for (let r = 0; r < GRID; r++) {
        let last = -1;
        for (let c = 0; c < GRID; c++)
          if (cell[at(r, c)]) {
            if (last >= 0 && c - last > 1 && c - last - 1 <= span) for (let k = last + 1; k < c; k++) cell[at(r, k)] = 1;
            last = c;
          }
      }
    };
    close(Math.max(1, Math.ceil(gap / cw)), (r, c) => r * GRID + c);
    close(Math.max(1, Math.ceil(gap / ch)), (r, c) => c * GRID + r);
  }
  // keep the logo clear of things standing just in front of the panel (arches, frames, lamps)
  for (const h of holes) {
    const x0 = Math.max(0, Math.floor((h.uMin - uMin) / cw)), x1 = Math.min(GRID - 1, Math.ceil((h.uMax - uMin) / cw));
    const y0 = Math.max(0, Math.floor((h.vMin - vMin) / ch)), y1 = Math.min(GRID - 1, Math.ceil((h.vMax - vMin) / ch));
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) cell[y * GRID + x] = 0;
  }
  let filled = 0, mx = 0, my = 0;
  const sat = new Int32Array((GRID + 1) * (GRID + 1));
  for (let y = 0; y < GRID; y++)
    for (let x = 0; x < GRID; x++) {
      const v = cell[y * GRID + x];
      if (v) {
        filled++;
        mx += x + 0.5;
        my += y + 0.5;
      }
      sat[(y + 1) * (GRID + 1) + x + 1] = v + sat[y * (GRID + 1) + x + 1] + sat[(y + 1) * (GRID + 1) + x] - sat[y * (GRID + 1) + x];
    }
  if (filled === 0) return null;
  if (filled === GRID * GRID) {
    const h = Math.min(height, width / LOGO_ASPECT), w = h * LOGO_ASPECT;
    return { u0: uMin + (width - w) / 2, v0: vMin + (height - h) / 2, width: w, height: h, capacity: h };
  }
  mx /= filled;
  my /= filled;
  const sum = (x: number, y: number, w: number, h: number) =>
    sat[(y + h) * (GRID + 1) + x + w] - sat[y * (GRID + 1) + x + w] - sat[(y + h) * (GRID + 1) + x] + sat[y * (GRID + 1) + x];
  const place = (rows: number, cols: number) => {
    if (rows < 1 || cols < 1 || rows > GRID || cols > GRID) return null;
    let best: { x: number; y: number } | null = null, bestD = Infinity;
    for (let y = 0; y + rows <= GRID; y++)
      for (let x = 0; x + cols <= GRID; x++) {
        if (sum(x, y, cols, rows) !== rows * cols) continue;
        const dx = x + cols / 2 - mx, dy = y + rows / 2 - my, d = dx * dx + dy * dy;
        if (d < bestD) {
          bestD = d;
          best = { x, y };
        }
      }
    if (!best) return null;
    const h = Math.min(rows * ch, (cols * cw) / LOGO_ASPECT), w = h * LOGO_ASPECT;
    return { u0: uMin + best.x * cw + (cols * cw - w) / 2, v0: vMin + best.y * ch + (rows * ch - h) / 2, width: w, height: h };
  };
  // the biggest size that fits: a smaller logo fits wherever a bigger one does, so search by halving
  const largest = (at: (n: number) => ReturnType<typeof place>) => {
    let lo = 0, hi = GRID;
    while (lo < hi) {
      const mid = Math.ceil((lo + hi) / 2);
      if (at(mid)) lo = mid;
      else hi = mid - 1;
    }
    return lo > 0 ? at(lo) : null;
  };
  let best: Omit<LogoRect, "capacity"> | null = largest((rows) => place(rows, Math.ceil((rows * ch * LOGO_ASPECT) / cw)));
  const byCols = largest((cols) => place(Math.ceil((cols * cw) / LOGO_ASPECT / ch), cols));
  if (byCols && (!best || byCols.width * byCols.height > best.width * best.height)) best = byCols;
  return best ? { ...best, capacity: best.height } : null;
}

/** Bounding boxes of the other objects in the model, for working out which way a panel faces. */
export interface Occluder {
  mesh: THREE.Object3D;
  box: THREE.Box3;
}

/**
 * Which way a flat open panel should show its logo: away from the wall / twin panel it's
 * mounted against (an object of about the same size within 2 m along its normal).
 * Returns +1 when that object is in front (flip), -1 when behind, 0 when there is none.
 */
function mountedSide(s: Plane, world: Float32Array, self: THREE.Mesh, occluders: Occluder[]): number {
  const b = basis(s, world);
  if (!b) return 0;
  const origin = centreOf(s.triangles, world);
  const n = s.normal;
  const area = b.width * b.height;
  const c = new THREE.Vector3();
  let side = 0, nearest = Infinity;
  for (const o of occluders) {
    if (o.mesh === self || o.mesh.parent === self) continue;
    o.box.getCenter(c);
    const d = n.dot(c.clone().sub(origin));
    if (Math.abs(d) < 0.01 || Math.abs(d) > 2 || Math.abs(d) >= nearest) continue;
    let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
    for (let k = 0; k < 8; k++) {
      const x = k & 1 ? o.box.max.x : o.box.min.x, y = k & 2 ? o.box.max.y : o.box.min.y, z = k & 4 ? o.box.max.z : o.box.min.z;
      const u = x * b.tangent.x + y * b.tangent.y + z * b.tangent.z, v = x * b.bitangent.x + y * b.bitangent.y + z * b.bitangent.z;
      u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v);
    }
    const ou = Math.min(u1, b.uMin + b.width) - Math.max(u0, b.uMin);
    const ov = Math.min(v1, b.vMin + b.height) - Math.max(v0, b.vMin);
    const oArea = (u1 - u0) * (v1 - v0);
    if (ou <= 0 || ov <= 0 || oArea < 0.5 * area || oArea > 2 * area || ou * ov < 0.5 * Math.min(area, oArea)) continue;
    nearest = Math.abs(d);
    side = Math.sign(d);
  }
  return side;
}

const ray = new THREE.Raycaster();

/**
 * Fallback when nothing panel-sized backs the surface: short rays (1 m) both ways from its
 * biggest triangles. The side that hits a solid first is the wall it hangs on.
 */
function wallSide(s: Plane, world: Float32Array, self: THREE.Mesh, occluders: Occluder[]): number {
  const box = new THREE.Box3();
  for (const t of s.triangles) for (let k = 0; k < 3; k++) box.expandByPoint(new THREE.Vector3().fromArray(world, 9 * t.index + 3 * k));
  box.expandByScalar(1.05);
  const solids = occluders.filter((o) => o.mesh !== self && o.mesh.parent !== self && o.box.intersectsBox(box)).map((o) => o.mesh);
  if (!solids.length) return 0;
  for (const m of solids as THREE.Mesh[]) if (m.isMesh && !m.geometry.boundsTree) m.geometry.computeBoundsTree();
  const n = s.normal, back = n.clone().negate(), p = new THREE.Vector3();
  const cast = (dir: THREE.Vector3) => {
    ray.set(p.clone().addScaledVector(dir, 0.004), dir);
    ray.near = 0;
    ray.far = 1;
    const hit = ray.intersectObjects(solids, false)[0];
    return hit ? hit.distance : Infinity;
  };
  let front = 0, behind = 0;
  for (const t of [...s.triangles].sort((a, b) => b.area - a.area).slice(0, 5)) {
    const i = 9 * t.index;
    p.set((world[i] + world[i + 3] + world[i + 6]) / 3, (world[i + 1] + world[i + 4] + world[i + 7]) / 3, (world[i + 2] + world[i + 5] + world[i + 8]) / 3);
    const f = cast(n), b = cast(back);
    if (Math.abs(f - b) < 0.05) continue;
    if (f < b) front++;
    else behind++;
  }
  return front > behind ? 1 : behind > front ? -1 : 0;
}

/** objects up to 1 m in front of the surface that cover part (not most) of it */
function holesFor(s: Plane, world: Float32Array, b: Basis & { tangent: THREE.Vector3; bitangent: THREE.Vector3 }, self: THREE.Mesh, occluders: Occluder[]): Hole[] {
  const n = s.normal;
  const i0 = 9 * s.triangles[0].index;
  const origin = new THREE.Vector3(world[i0], world[i0 + 1], world[i0 + 2]);
  const c = new THREE.Vector3();
  const out: Hole[] = [];
  for (const o of occluders) {
    if (o.mesh === self || o.mesh.parent === self) continue;
    const d = n.dot(o.box.getCenter(c).sub(origin));
    if (d <= 0 || d > 1) continue;
    let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
    for (let k = 0; k < 8; k++) {
      const x = k & 1 ? o.box.max.x : o.box.min.x, y = k & 2 ? o.box.max.y : o.box.min.y, z = k & 4 ? o.box.max.z : o.box.min.z;
      const u = x * b.tangent.x + y * b.tangent.y + z * b.tangent.z, v = x * b.bitangent.x + y * b.bitangent.y + z * b.bitangent.z;
      u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v);
    }
    const ou = Math.min(u1, b.uMin + b.width) - Math.max(u0, b.uMin);
    const ov = Math.min(v1, b.vMin + b.height) - Math.max(v0, b.vMin);
    if (ou <= 0 || ov <= 0 || ou * ov > 0.6 * b.width * b.height) continue;
    out.push({ uMin: u0, uMax: u1, vMin: v0, vMax: v1 });
  }
  return out;
}

/** Turn each surface so the logo reads the right way round from the side people see. */
function orient(list: Plane[], world: Float32Array, self: THREE.Mesh, occluders: Occluder[]) {
  const centres = list.map((s) => centreOf(s.triangles, world));
  const centre = new THREE.Vector3();
  let total = 0;
  list.forEach((s, i) => {
    centre.addScaledVector(centres[i], s.area);
    total += s.area;
  });
  centre.divideScalar(total || 1);
  // a closed solid (column cover, box sign): every face points outwards
  const big = list.filter((s) => s.area >= 0.05 * list[0].area);
  const closed = big.some((a) =>
    big.some((b) => a.normal.dot(b.normal) < -0.985 && Math.abs(a.normal.dot(centres[list.indexOf(b)].clone().sub(centres[list.indexOf(a)]))) > 0.01),
  );
  list.forEach((s, i) => {
    if (closed) {
      if (s.normal.dot(centres[i].clone().sub(centre)) < 0) s.normal = s.normal.clone().negate();
    } else {
      const side = mountedSide(s, world, self, occluders) || wallSide(s, world, self, occluders);
      if (side > 0) s.normal = s.normal.clone().negate();
    }
  });
}

/** Give an ad mesh logo UVs. Returns false when no part of it can carry the logo. */
function fitLogoUVs(mesh: THREE.Mesh, occluders: Occluder[]): boolean {
  const src = mesh.geometry;
  const geo = src.index ? src.toNonIndexed() : src.clone();
  const pos = geo.getAttribute("position");
  if (!pos || pos.count < 3) return false;
  const world = new Float32Array(pos.count * 3);
  const keys: string[] = new Array(pos.count);
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    keys[i] = `${v.x},${v.y},${v.z}`;
    v.applyMatrix4(mesh.matrixWorld);
    world[3 * i] = v.x;
    world[3 * i + 1] = v.y;
    world[3 * i + 2] = v.z;
  }
  const pieces = planes(world, keys);
  if (!pieces.length) return false;
  // everything that can matter is within 2 m of the panel
  const reach = new THREE.Box3().setFromArray(world).expandByScalar(2.1);
  const near = occluders.filter((o) => o.box.intersectsBox(reach));
  const list = surfaces(pieces, world);
  orient(list, world, mesh, near);
  const fitted = list
    .map((s) => {
      const b = basis(s, world);
      if (!b) return null;
      const r = fitRect(b.points, b.uMin, b.vMin, b.width, b.height, s.pieces > 1 ? 0.45 : 0, holesFor(s, world, b, mesh, near));
      return r ? { surface: s, points: b.points, rect: r } : null;
    })
    .filter((x): x is NonNullable<typeof x> => x !== null);
  const most = fitted.reduce((m, f) => Math.max(m, f.rect.capacity), 0);
  if (!(most > 0)) return false;
  const uv = new Float32Array(pos.count * 2).fill(-1);
  for (const { surface, points, rect } of fitted) {
    if (rect.capacity < 0.15 * most) continue;
    let k = 0;
    for (const t of surface.triangles)
      for (let c = 0; c < 3; c++, k++) {
        const i = 3 * t.index + c;
        uv[2 * i] = (points[k][0] - rect.u0) / rect.width;
        uv[2 * i + 1] = (points[k][1] - rect.v0) / rect.height;
      }
  }
  geo.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  mesh.geometry = geo;
  // the logo reads correctly from this side: camera flights look at the panel from here
  const front = fitted.reduce((a, b) => (b.rect.capacity > a.rect.capacity ? b : a));
  mesh.userData.logoNormal = front.surface.normal.clone();
  return true;
}

export interface AdOverlay {
  fill: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  edge: THREE.LineSegments<THREE.BufferGeometry, THREE.LineBasicMaterial>;
}

/**
 * Put the Sela logo (or the neutral colour) on an ad mesh and add its highlight overlay.
 * A banner is printed: black logo on white. A screen is lit: light logo glowing on a black glass panel.
 */
export function dressAdSurface(mesh: THREE.Mesh, occluders: Occluder[] = [], isScreen = false): AdOverlay {
  const withLogo = fitLogoUVs(mesh, occluders);
  const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
  for (const m of mats) {
    const std = m as THREE.MeshPhysicalMaterial;
    if (isScreen) {
      std.map = withLogo ? screenTexture() : null;
      std.color?.setHex(withLogo ? 0xffffff : 0x0b0d12);
      if ("roughness" in std) std.roughness = 0.3;
      if ("metalness" in std) std.metalness = 0;
      if ("transmission" in std && std.transmission > 0) {
        std.transmission = 0;
        std.transparent = false;
        std.opacity = 1;
        std.depthWrite = true;
      }
      // lit materials glow with the logo; unlit ones (no emissive channel) already show it at full brightness
      if (std.emissive) {
        std.emissive.setHex(0xffffff);
        std.emissiveMap = withLogo ? screenTexture() : null;
        std.emissiveIntensity = withLogo ? 0.9 : 0;
      }
      std.needsUpdate = true;
      continue;
    }
    if (withLogo) {
      std.map = logoTexture();
      std.color?.setHex(0xffffff);
      if ("roughness" in std) std.roughness = 0.85;
      if ("metalness" in std) std.metalness = 0;
      if ("transmission" in std && std.transmission > 0) {
        std.transmission = 0;
        std.transparent = false;
        std.opacity = 1;
        std.depthWrite = true;
      }
    } else std.color?.set(SPOT_STATES.neutral.color);
    std.emissive?.setHex(0);
    std.needsUpdate = true;
  }
  const fill = new THREE.Mesh(
    mesh.geometry,
    new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, side: THREE.DoubleSide }),
  );
  fill.renderOrder = 1;
  fill.raycast = () => {};
  fill.visible = false;
  const edge = new THREE.LineSegments(
    new THREE.EdgesGeometry(mesh.geometry),
    new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false, toneMapped: false }),
  );
  edge.renderOrder = 2;
  edge.raycast = () => {};
  edge.visible = false;
  mesh.add(fill, edge);
  return { fill, edge };
}

export function setOverlay(o: AdOverlay, state: SpotState, pulse = 1) {
  const s = SPOT_STATES[state];
  const on = s.fill > 0;
  o.fill.visible = o.edge.visible = on;
  if (!on) return;
  o.fill.material.color.set(s.color);
  o.edge.material.color.set(s.color);
  o.fill.material.opacity = s.fill * (state === "active" ? 0.75 + 0.25 * pulse : 1);
  o.edge.material.opacity = s.edge;
}
