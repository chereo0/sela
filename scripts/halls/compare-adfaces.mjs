// Compare a hall's ad faces between the current site model and a new Blender version.
//   node scripts/halls/compare-adfaces.mjs hall1
// Reads docs/research/blender-update/ad-{cur,new}-<hall>.json (scripts/blender/adfaces.py) and the
// spot surfaces of the current catalog; writes docs/research/blender-update/compare-<hall>.json.
//
// Face to face: two ad faces are "the same" when they lie on the same plane (normals parallel,
// either side), their centres are within 30 cm and their sizes within 10 %. Venue Hive's models
// add backs and edges to panels, so totals of area are not compared, only matching faces.
import { readFileSync, writeFileSync } from "node:fs";

const hall = process.argv[2];
const dir = "docs/research/blender-update";
// "Screenshot …" is a picture texture, not an ad colour: the /screen/ rule picks it up by accident
const real = (p) => !/screenshot/i.test(p.material ?? "");
const cur = JSON.parse(readFileSync(`${dir}/ad-cur-${hall}.json`, "utf8")).pieces.filter(real);
const neu = JSON.parse(readFileSync(`${dir}/ad-new-${hall}.json`, "utf8")).pieces.filter(real);
const surfaces = JSON.parse(readFileSync(`${dir}/catalog-surfaces.json`, "utf8"))[hall];

const san = (s) => s.trim().replace(/\s/g, "_").replace(/[[\].:/]/g, "").replace(/_+$/, "");
const base = (s) => san(s.replace(/\.\d{3}$/, "")); // Blender's glTF import adds .001 to duplicates
const surfaceSet = new Set(surfaces.map(san));
const MIN_AREA = 0.5;

const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const dims = (p) => p.max.map((v, i) => v - p.min[i]).sort((a, b) => b - a);
const close = (a, b, tol) => Math.abs(a - b) <= Math.max(tol * Math.max(a, b), 0.05);
function same(p, q) {
  const d = Math.abs(p.normal[0] * q.normal[0] + p.normal[1] * q.normal[1] + p.normal[2] * q.normal[2]);
  if (d < 0.95 || dist(p.centre, q.centre) > 0.3) return false;
  const [a, b] = [dims(p), dims(q)];
  return close(a[0], b[0], 0.1) && close(a[1], b[1], 0.1);
}
const spotOf = (p) => [p.object, ...p.ancestors].map(base).find((n) => surfaceSet.has(n)) ?? null;
const r1 = (v) => Math.round(v * 10) / 10;
const box = (p) => dims(p).slice(0, 2).map(r1).join(" × ") + " m";

// ---- current spots: their faces (largest first) ----
const spots = new Map();
for (const p of cur) {
  const id = spotOf(p);
  if (!id || p.area < MIN_AREA) continue;
  (spots.get(id) ?? spots.set(id, []).get(id)).push(p);
}
for (const faces of spots.values()) faces.sort((a, b) => b.area - a.area);

const report = { hall, spots: [], newFaces: [], goneFaces: [], summary: {} };
for (const [id, faces] of spots) {
  const main = faces[0];
  const match = neu.find((q) => same(main, q));
  let verdict = "same";
  let detail = null;
  if (!match) {
    // the same plane nearby, but another size or place → resized / moved / split / merged
    const near = neu
      .filter((q) => Math.abs(main.normal[0] * q.normal[0] + main.normal[1] * q.normal[1] + main.normal[2] * q.normal[2]) > 0.95 && dist(main.centre, q.centre) < Math.max(...dims(main)) + 1)
      .sort((a, b) => dist(main.centre, a.centre) - dist(main.centre, b.centre));
    if (!near.length) verdict = "gone";
    else {
      const total = near.filter((q) => dist(main.centre, q.centre) < Math.max(...dims(main)) / 2 + 0.3);
      const big = near[0];
      if (big.area > main.area * 1.5 && dims(big)[0] > dims(main)[0] * 1.2) verdict = "merged/larger";
      else if (total.length > 1 && total.every((q) => q.area < main.area * 0.8)) verdict = "split";
      else verdict = "resized/moved";
      detail = { was: box(main), now: near.slice(0, 4).map((q) => ({ object: q.object, size: box(q), offset: r1(dist(main.centre, q.centre)) })) };
    }
  }
  report.spots.push({ id, verdict, size: box(main), centre: main.centre, ...(detail ? { detail } : {}) });
}

// ---- faces that exist on one side only ----
const curBig = cur.filter((p) => p.area >= MIN_AREA);
const newBig = neu.filter((p) => p.area >= MIN_AREA);
const spotBoxes = [...spots].map(([id, faces]) => ({
  id,
  min: [0, 1, 2].map((i) => Math.min(...faces.map((f) => f.min[i])) - 0.3),
  max: [0, 1, 2].map((i) => Math.max(...faces.map((f) => f.max[i])) + 0.3),
}));
const onSpot = (q) => spotBoxes.find((b) => q.centre.every((v, i) => v >= b.min[i] && v <= b.max[i]))?.id ?? null;
for (const q of newBig)
  if (!curBig.some((p) => same(p, q)))
    report.newFaces.push({ object: q.object, material: q.material, size: box(q), area: q.area, centre: q.centre, onSpot: onSpot(q) });
for (const p of curBig)
  if (!newBig.some((q) => same(p, q))) report.goneFaces.push({ object: p.object, size: box(p), area: p.area, centre: p.centre, spot: spotOf(p) });
report.newFaces.sort((a, b) => b.area - a.area);
report.goneFaces.sort((a, b) => b.area - a.area);

for (const s of report.spots) report.summary[s.verdict] = (report.summary[s.verdict] ?? 0) + 1;
Object.assign(report.summary, {
  spotsInCatalog: surfaces.length,
  spotsWithFacesInModel: spots.size,
  newFacesNotInSite: report.newFaces.length,
  newFacesOnNoSpot: report.newFaces.filter((f) => !f.onSpot).length,
  siteFacesNotInNew: report.goneFaces.length,
});
writeFileSync(`${dir}/compare-${hall}.json`, JSON.stringify(report, null, 1));
console.log(hall, JSON.stringify(report.summary));
