// Floor plan of a hall's ad faces, current site model vs new Blender version, as an SVG.
//   node scripts/halls/plot-adfaces.mjs hall3 [indoor|outdoor|all]
// Each face is drawn as its footprint seen from above (a line for a wall panel, a box for a ceiling
// banner). Grey = current only, magenta = new only, green = in both (same face).
import { readFileSync, writeFileSync } from "node:fs";

const [hall, which = "all"] = process.argv.slice(2);
const dir = "docs/research/blender-update";
// (the new files also hold a few stray faces near the origin, away from the site)
const real = (p) => !/screenshot/i.test(p.material ?? "") && p.area >= 0.5 && p.centre[0] > 1000;
const cur = JSON.parse(readFileSync(`${dir}/ad-cur-${hall}.json`, "utf8")).pieces.filter(real);
const neu = JSON.parse(readFileSync(`${dir}/ad-new-${hall}.json`, "utf8")).pieces.filter(real);
const cmp = JSON.parse(readFileSync(`${dir}/compare-${hall}.json`, "utf8"));

const dims = (p) => p.max.map((v, i) => v - p.min[i]).sort((a, b) => b - a);
const close = (a, b) => Math.abs(a - b) <= Math.max(0.1 * Math.max(a, b), 0.05);
const same = (p, q) => {
  const d = Math.abs(p.normal[0] * q.normal[0] + p.normal[1] * q.normal[1] + p.normal[2] * q.normal[2]);
  const [a, b] = [dims(p), dims(q)];
  return d > 0.95 && Math.hypot(...p.centre.map((v, i) => v - q.centre[i])) <= 0.3 && close(a[0], b[0]) && close(a[1], b[1]);
};
// indoor / outdoor by the current spots' names: a face is indoor when the nearest named spot is
const named = cmp.spots.map((s) => ({ c: s.centre, indoor: /-IN-|^indoor|interior/i.test(s.id) && !/-OUT-|^outdoor|exterior/i.test(s.id) }));
const isIndoor = (p) => named.reduce((b, s) => { const d = Math.hypot(p.centre[0] - s.c[0], p.centre[1] - s.c[1]); return d < b.d ? { d, s } : b; }, { d: Infinity, s: null }).s?.indoor;
const keep = (p) => which === "all" || (which === "indoor") === Boolean(isIndoor(p));

const all = [...cur, ...neu].filter(keep);
const x0 = Math.min(...all.map((p) => p.min[0])) - 5, x1 = Math.max(...all.map((p) => p.max[0])) + 5;
const y0 = Math.min(...all.map((p) => p.min[1])) - 5, y1 = Math.max(...all.map((p) => p.max[1])) + 5;
const W = 1800, k = W / (x1 - x0), H = Math.round((y1 - y0) * k);
const X = (x) => ((x - x0) * k).toFixed(1), Y = (y) => ((y1 - y) * k).toFixed(1);

function shape(p, colour, width) {
  // vertical face: a line along its footprint; flat face: its rectangle
  if (Math.abs(p.normal[2]) < 0.7) {
    const n = [p.normal[0], p.normal[1]];
    const l = Math.hypot(...n) || 1;
    const t = [-n[1] / l, n[0] / l];
    const half = Math.hypot(p.max[0] - p.min[0], p.max[1] - p.min[1]) / 2;
    return `<line x1="${X(p.centre[0] - t[0] * half)}" y1="${Y(p.centre[1] - t[1] * half)}" x2="${X(p.centre[0] + t[0] * half)}" y2="${Y(p.centre[1] + t[1] * half)}" stroke="${colour}" stroke-width="${width}" stroke-linecap="round"/>`;
  }
  return `<rect x="${X(p.min[0])}" y="${Y(p.max[1])}" width="${((p.max[0] - p.min[0]) * k).toFixed(1)}" height="${((p.max[1] - p.min[1]) * k).toFixed(1)}" fill="${colour}" fill-opacity="0.35" stroke="${colour}"/>`;
}

const out = [];
for (const p of cur.filter(keep)) out.push(shape(p, neu.some((q) => same(p, q)) ? "#22c55e" : "#94a3b8", 5));
for (const q of neu.filter(keep)) if (!cur.some((p) => same(p, q))) out.push(shape(q, "#e11d74", 2.5));
const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H + 40}" width="100%" style="background:#0b0d14">
<text x="10" y="24" fill="#fff" font-family="sans-serif" font-size="18">${hall} ${which} ad faces — green: same in both · grey: current site only · magenta: new file only</text>
<g transform="translate(0,36)">${out.join("")}</g></svg>`;
const file = `${dir}/renders/plan-${hall}-${which}.svg`;
writeFileSync(file, svg);
console.log(file, `${W}x${H}`);
