// Match a hall's ad panels from the venue team's Blender file to the current spots.
//   node scripts/halls/assign-panels.mjs hall3
//
// Inputs (docs/research/blender-update/): panels-<hall>.json (scripts/blender/spot_panels.py scan),
// ad-cur-<hall>.json (scripts/blender/adfaces.py on public/venue/<hall>.glb), and the current catalog
// (src/lib/venue-catalog.ts). Outputs:
//   docs/research/blender-update/mapping-<hall>.json   panel key → spot surface name (for the export)
//   scripts/halls/<hall>-layout.json                    the hall's spots after the update (build-venue.mjs)
//
// A panel belongs to the current spot whose ad faces it overlaps most. Panels of one spot that
// touch (two sides of a sign, a column wrap, glass panes between frames) stay one spot; panels with
// a clear gap between them become separate spots (the file splits that sign). Panels on no spot become new spots;
// spots with no panel left are dropped. Panels on hand-excluded spots (excluded-spots.json) stay out.
import { readFileSync, writeFileSync } from "node:fs";

const hall = process.argv[2];
const dir = "docs/research/blender-update";
const PAD = 0.15;
const MIN_AREA = 0.3;

const src = readFileSync("src/lib/venue-catalog.ts", "utf8");
const grab = (name) => {
  const at = src.indexOf(`export const ${name}`);
  const start = src.indexOf("= ", at) + 2;
  return JSON.parse(src.slice(start, src.indexOf(";\n", start)));
};
const catalog = grab("VENUE_SPOTS").filter((s) => s.hallId === hall);
const plainSurfaces = grab("PLAIN_SURFACES");

const san = (s) => s.trim().replace(/\s/g, "_").replace(/[[\].:/]/g, "").replace(/_+$/, "");
// Venue Hive's own names end in ".015" etc. (16 pillar posters); the site keeps that, so do we
const base = san;
const dims = (b) => b.max.map((v, i) => v - b.min[i]);
const volume = (b) => dims(b).reduce((a, d) => a * Math.max(d + 2 * PAD, 1e-3), 1);
function overlap(a, b, pad = PAD) {
  let v = 1;
  for (let i = 0; i < 3; i++) {
    const lo = Math.max(a.min[i] - pad, b.min[i] - pad);
    const hi = Math.min(a.max[i] + pad, b.max[i] + pad);
    if (hi <= lo) return 0;
    v *= hi - lo;
  }
  return v;
}
const union = (list) => ({
  min: [0, 1, 2].map((i) => Math.min(...list.map((b) => b.min[i]))),
  max: [0, 1, 2].map((i) => Math.max(...list.map((b) => b.max[i]))),
});

// ---- current spots: boxes of their ad faces in the site model ----
const cur = JSON.parse(readFileSync(`${dir}/ad-cur-${hall}.json`, "utf8")).pieces;
const surfaceOwner = new Map();
for (const s of catalog) for (const sf of s.surfaces) surfaceOwner.set(san(sf), { type: "spot", spot: s });
for (const sf of plainSurfaces) surfaceOwner.set(san(sf), { type: "excluded", surface: sf });
const targets = new Map(); // key → { owner, boxes }
for (const p of cur) {
  const name = [p.object, ...p.ancestors].map(base).find((n) => surfaceOwner.has(n));
  if (!name) continue;
  const owner = surfaceOwner.get(name);
  const key = owner.type === "spot" ? owner.spot.id : `excluded:${name}`;
  (targets.get(key) ?? targets.set(key, { owner, boxes: [] }).get(key)).boxes.push(p);
}
for (const t of targets.values()) t.box = union(t.boxes);
// pink in the site model that is on no spot: Venue Hive chose not to sell it, so neither do we
const unsold = cur.filter((p) => p.area >= MIN_AREA && ![p.object, ...p.ancestors].map(base).some((n) => surfaceOwner.has(n)));

// ---- new panels (real ads on site, not stray bits or whole painted structures) ----
const panels = JSON.parse(readFileSync(`${dir}/panels-${hall}.json`, "utf8")).pieces.filter((p) => {
  if (p.area < MIN_AREA || p.centre[0] < 1000) return false;
  return !isBlob(p);
});
// panels are flat (split at corners), so their box is thin along their normal even when the wall
// runs diagonally; only a piece without one facing and big in every direction is a painted structure
function isBlob(p) {
  const flat = p.normal.some((v) => v !== 0);
  return !flat && dims(p).every((d) => d > 3);
}
const rejected = JSON.parse(readFileSync(`${dir}/panels-${hall}.json`, "utf8")).pieces.filter((p) => p.area >= 5 && p.centre[0] > 1000 && isBlob(p));

// each panel → the target it overlaps most (share of the panel's own box, padded 5 cm). Tight on
// purpose: Venue Hive sells the two sides of some hanging banners as two spots, 23 cm apart.
// Equal scores go to the target whose faces are closest.
const centre = (b) => b.min.map((v, i) => (v + b.max[i]) / 2);
const gap = (a, b) => Math.hypot(...centre(a).map((v, i) => v - centre(b)[i]));
const claims = new Map();
const loose = [];
let unsoldPanels = 0;
for (const p of panels) {
  let best = null;
  let score = 0;
  for (const [key, t] of targets) {
    const s = overlap(p, t.box, 0.05) / volume(p);
    if (s > score + 0.05 || (s > score - 0.05 && best && gap(p, t.box) < gap(p, targets.get(best).box))) [best, score] = [key, Math.max(s, score)];
  }
  if (best && score >= 0.25) (claims.get(best) ?? claims.set(best, []).get(best)).push(p);
  else if (unsold.some((u) => overlap(p, u, 0.05) / volume(p) >= 0.25)) unsoldPanels++;
  else loose.push(p);
}

// a sign's thin pink edges sit just outside its face: a loose panel that touches a claimed one
// joins that spot (repeat, so a chain of edge pieces follows along)
for (let changed = true; changed; ) {
  changed = false;
  for (let i = loose.length - 1; i >= 0; i--) {
    const p = loose[i];
    for (const list of claims.values()) {
      // only small pieces (edges, trims): a big face next to a sign is a sign of its own
      const total = list.reduce((a, q) => a + q.area, 0);
      if (p.area > Math.max(2, total * 0.25)) continue;
      if (list.some((q) => overlap(p, q) > 0)) {
        list.push(p);
        loose.splice(i, 1);
        changed = true;
        break;
      }
    }
  }
}

// one face = panels that touch or nearly touch (gaps under ~30 cm): both sides of a sign, the
// faces of a column wrap, the panes of a glass wall between its frames. Signs with a real gap
// between them stay separate spots.
function faces(list) {
  const groups = [];
  for (const p of list) {
    const hit = groups.filter((g) => g.some((q) => overlap(p, q) > 0));
    const merged = [p, ...hit.flat()];
    for (const h of hit) groups.splice(groups.indexOf(h), 1);
    groups.push(merged);
  }
  return groups;
}

// size of a face as people would quote it: width along the wall × height
function measure(group) {
  const b = union(group);
  const [dx, dy, dz] = dims(b);
  const area = group.reduce((a, p) => a + p.area, 0);
  const flat = group.every((p) => Math.abs(p.normal[2]) > 0.7);
  if (flat) return { width: +Math.max(dx, dy).toFixed(2), height: +Math.min(dx, dy).toFixed(2), box: b };
  const wrap = group.some((p) => p.normal.every((v) => v === 0)) || (dx > 0.3 && dy > 0.3 && Math.hypot(dx, dy) < 3);
  const height = +dz.toFixed(2);
  // a column wrap: its width is the way round; a sign: its length along the wall
  const sides = wrap ? 1 : Math.max(1, Math.round(area / Math.max(Math.hypot(dx, dy) * dz, 1e-3)));
  const width = +(wrap ? area / Math.max(dz, 1e-3) : Math.hypot(dx, dy)).toFixed(2);
  return { width, height, box: b, sides };
}
const centreOf = (b) => b.min.map((v, i) => +((v + b.max[i]) / 2).toFixed(3));
const along = (b) => (b.min[0] + b.max[0]) / 2 + (b.min[1] + b.max[1]) / 2;

// which way a sign faces people: indoor spots face into the hall, outdoor ones out of it. The file
// sometimes has the pink on a sign's wall side, which would show the logo mirrored; a single-sided
// sign facing the wrong way is turned round (spot_panels.py export flips those panels).
const hallCentre = [0, 1].map((i) => panels.reduce((a, p) => a + p.centre[i], 0) / Math.max(panels.length, 1));
const flips = [];
function orient(group, indoor) {
  const n0 = group[0].normal;
  if (n0.every((v) => v === 0) || Math.abs(n0[2]) > 0.7) return; // column wrap, or lying flat
  if (!group.every((p) => p.normal[0] * n0[0] + p.normal[1] * n0[1] + p.normal[2] * n0[2] > 0.9)) return; // both sides, or a wrap
  const c = centreOf(union(group));
  const toCentre = [hallCentre[0] - c[0], hallCentre[1] - c[1]];
  const facing = n0[0] * toCentre[0] + n0[1] * toCentre[1];
  if ((indoor && facing < 0) || (!indoor && facing > 0)) flips.push(...group.map((p) => p.key));
}
// new spots whose side the nearest current spot gets wrong, checked against the venue files
// (Hall 1's east wall: the big pink faces and the posters beside them are on the outside)
const SIDE = {
  "H1-NEW-05": "outdoor",
  "H1-NEW-06": "outdoor",
  "H1-NEW-07": "outdoor",
  "H1-NEW-08": "outdoor",
};
// the side of the venue a new spot is on: that of the nearest current spot
const nearestSpot = (b) => {
  let best = null;
  let d = Infinity;
  for (const t of targets.values()) {
    if (t.owner.type !== "spot") continue;
    const x = gap(b, t.box);
    if (x < d) [best, d] = [t.owner.spot, x];
  }
  return best;
};
// old faces to hide in the hall model: spots that are gone, or whose sign moved off its old place
const hideOld = [];

const mapping = {};
const layout = { hall, spots: [], dropped: [], excludedPanels: 0, unsoldPanels, rejectedBlobs: rejected.map((p) => ({ key: p.key, area: p.area, size: dims(p).map((v) => +v.toFixed(1)) })) };
const letters = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";

for (const s of catalog) {
  const list = claims.get(s.id) ?? [];
  if (!list.length) {
    layout.dropped.push({ id: s.id, name: s.name, surfaces: s.surfaces });
    hideOld.push(...s.surfaces);
    continue;
  }
  const groups = faces(list).sort((a, b) => along(union(a)) - along(union(b)));
  const old = targets.get(s.id)?.box;
  if (old && Math.max(...groups.map((g) => overlap(union(g), old, 0.05) / volume(old))) < 0.3) hideOld.push(...s.surfaces);
  for (const g of groups) orient(g, s.environment === "indoor");
  groups.forEach((g, i) => {
    const surface = groups.length === 1 ? s.surfaces[0] : `${s.surfaces[0]}-${letters[i]}`;
    for (const p of g) mapping[p.key] = surface;
    const m = measure(g);
    layout.spots.push({
      surface,
      baseId: s.id,
      change: groups.length === 1 ? "kept" : "split",
      part: groups.length === 1 ? null : letters[i],
      width: m.width,
      height: m.height,
      sqm: +(m.width * m.height).toFixed(2),
      centre: centreOf(m.box),
      panels: g.length,
    });
  });
}
for (const [key, list] of claims) if (key.startsWith("excluded:")) layout.excludedPanels += list.length;

// panels on no current spot: new spots, named after the hall
const prefix = { hall1: "H1", hall2: "H2", hall3: "H3" }[hall] ?? hall.toUpperCase();
const fresh = faces(loose).sort((a, b) => along(union(a)) - along(union(b)));
fresh.forEach((g, i) => {
  const surface = `${prefix}-NEW-${String(i + 1).padStart(2, "0")}`;
  for (const p of g) mapping[p.key] = surface;
  const environment = SIDE[surface] ?? nearestSpot(union(g))?.environment ?? "indoor";
  orient(g, environment === "indoor");
  const m = measure(g);
  layout.spots.push({
    surface,
    baseId: null,
    change: "new",
    part: null,
    environment,
    width: m.width,
    height: m.height,
    sqm: +(m.width * m.height).toFixed(2),
    centre: centreOf(m.box),
    digital: g.some((p) => /blue/i.test(p.material)),
    panels: g.length,
  });
});

layout.hideOld = [...new Set(hideOld)];
writeFileSync(`${dir}/mapping-${hall}.json`, JSON.stringify(mapping, null, 1));
writeFileSync(`${dir}/flips-${hall}.json`, JSON.stringify(flips));
writeFileSync(`scripts/halls/${hall}-layout.json`, JSON.stringify(layout, null, 1));
const count = (c) => layout.spots.filter((s) => s.change === c).length;
console.log(
  `${hall}: ${catalog.length} spots before → ${layout.spots.length} after · kept ${count("kept")} · split into ${count("split")} (from ${new Set(layout.spots.filter((s) => s.change === "split").map((s) => s.baseId)).size}) · new ${count("new")} · dropped ${layout.dropped.length} · panels on excluded spots ${layout.excludedPanels} · on unsold pink ${unsoldPanels} · blobs left out ${layout.rejectedBlobs.length} · old faces hidden ${layout.hideOld.length} · panels turned ${flips.length}`,
);
