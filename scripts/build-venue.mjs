// Builds src/lib/venue-catalog.ts from the Venue Hive inventory (docs/research/venuehive/spots.json)
// and camera views (camera-presets.json).  Run: node scripts/build-venue.mjs
import { readdirSync, readFileSync, writeFileSync } from "node:fs";

// Venue Hive models use absolute site coordinates; Sela's shared frame has Hall 1's centre at 0.
// (= minus Hall 1's source offset, in three.js axes) — see scripts/halls/hall1-stats.json
const HALL1 = JSON.parse(readFileSync("scripts/halls/hall1-stats.json", "utf8")).source_offset;
const SHIFT = [-HALL1[0], -HALL1[2], HALL1[1]];
const toSite = (p) => p.map((v, i) => +(v + SHIFT[i]).toFixed(3));

const HALL_IDS = { "Hall 1": "hall1", "Hall 2": "hall2", "Hall 3": "hall3" };
// mesh names in a GLB (to drop spots whose surface the model doesn't have)
function glbNodeNames(path) {
  const b = readFileSync(path);
  const json = JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12)).toString());
  return new Set(json.nodes.map((n) => n.name));
}
const surfaceOf = (s) => s.sceneSurfaceId || s.code || s.name;

// Hall 1 was re-cut by Venue Hive (Hall_1_signage_v2.glb = public/venue/hall1.glb, inside and out):
// its spots come from Venue Hive's current list (docs/research/venuehive/spots-hall1.json, captured
// 2026-11-30). That list still names some old surfaces the model no longer has; like Venue Hive's
// own viewer, only spots with a surface in the model (and active) are shown.
const HALL1_NODES = glbNodeNames("public/venue/hall1.glb");
const hall1All = JSON.parse(readFileSync("docs/research/venuehive/spots-hall1.json", "utf8"));
const HALL1_SPOTS = hall1All.filter((s) => s.isActive !== false && HALL1_NODES.has(surfaceOf(s)));
console.log(`hall1: ${HALL1_SPOTS.length} of ${hall1All.length} Venue Hive spots have a surface in the model`);
const raw = [
  ...JSON.parse(readFileSync("docs/research/venuehive/spots.json", "utf8")).filter((s) => s.hall !== "Hall 1"),
  ...HALL1_SPOTS,
];
const presets = JSON.parse(readFileSync("docs/research/venuehive/camera-presets.json", "utf8"));

// ---- display names (same rules as the reference app, written fresh) ----
const FIXES = [
  [/enter[ae]nce|entrence/gi, "entrance"], [/tring[ae]l/gi, "triangle"], [/coulmn/gi, "column"],
  [/\bleftt\b/gi, "left"], [/\brightt\b/gi, "right"], [/\bpillers?\b/gi, "pillar"], [/\bcenterr?e?\b/gi, "center"],
  [/posteer/gi, "poster"], [/doorposter/gi, "door poster"], [/wallposter/gi, "wall poster"],
  [/glassposter/gi, "glass poster"], [/\bentry\b/gi, "entrance"],
];
const COLOURS = /\b(?:pink|blue|green|red|yellow|orange|purple|cyan|magenta|violet|grey|gray)\b/gi;
const REORDER = [
  [/^Pillar (.+? Entrance)$/i, "$1 Pillar"], [/^Side Column (\d+) (.+)$/i, "$2 Side Column $1"],
  [/^((?:First|Second) (?:Left|Right) Door) (.+)$/i, "$2 $1"], [/^(Center Door) (.+)$/i, "$2 $1"],
  [/^(Left|Right) Side (\d+(?:st|nd|rd|th) Entrance)$/i, "$2 $1 Side"],
];
const isCode = (s) => /^H\d[A-Z]*-/i.test(s || "");
const word = (w) => (w.toLowerCase() === "vip" ? "VIP" : /^\d+(st|nd|rd|th)$/i.test(w) ? w.toLowerCase() : w[0].toUpperCase() + w.slice(1).toLowerCase());
function phrase(name) {
  let t = (name || "").replace(/[_.]+/g, " ");
  for (const [re, to] of FIXES) t = t.replace(re, to);
  t = t.replace(/^(?:\s*(?:indoor|outdoor|interior|exterior)\b)+/gi, "")
    .replace(/\b(?:posters?|screens?)\b/gi, " ").replace(COLOURS, " ").replace(/\s+\d+\s*$/, "")
    .replace(/\s*&\s*/g, " & ").replace(/\s{2,}/g, " ").trim();
  if (!t) return "";
  let r = t.split(/\s+/).map(word).join(" ");
  for (const [re, to] of REORDER) if (re.test(r)) { r = r.replace(re, to); break; }
  return r;
}

// one entry per physical spot: double-sided ceiling screens share a pairKey
const units = [];
const seen = new Set();
for (const s of raw) {
  if (seen.has(s.id)) continue;
  const faces = s.spotKind === "ceiling_screen" && s.pairKey ? raw.filter((x) => x.pairKey === s.pairKey) : [s];
  faces.forEach((f) => seen.add(f.id));
  units.push({ primary: faces.find((f) => f.pairKey === f.id) ?? faces[0], faces });
}
const groups = new Map();
const names = new Map();
for (const u of units) {
  const p = u.primary;
  if (isCode(p.code)) { names.set(p.id, p.code); continue; }
  const type = p.spotKind === "ceiling_screen" ? "Screen" : "Poster";
  const ph = phrase(p.name);
  const key = `${p.hall}||${type}||${ph.toLowerCase()}`;
  if (!groups.has(key)) groups.set(key, { ph, type, list: [] });
  groups.get(key).list.push(u);
}
for (const { ph, type, list } of groups.values()) {
  list.sort((a, b) => (a.primary.sortOrder ?? 0) - (b.primary.sortOrder ?? 0) || String(a.primary.code).localeCompare(String(b.primary.code)));
  const w = Math.max(2, String(list.length).length);
  list.forEach((u, i) => names.set(u.primary.id, `${ph ? `${ph} ${type}` : type} ${String(i + 1).padStart(w, "0")}`));
}

const spots = units.map(({ primary: p, faces }) => {
  const anchor = p.anchorPosX != null && p.anchorTargetX != null
    ? { position: toSite([p.anchorPosX, p.anchorPosY, p.anchorPosZ]), target: toSite([p.anchorTargetX, p.anchorTargetY, p.anchorTargetZ]) }
    : null;
  return {
    id: p.id,
    hallId: HALL_IDS[p.hall] ?? "hall1",
    name: names.get(p.id),
    // mesh names in the 3D models that belong to this spot (both faces of a double-sided screen)
    surfaces: [...new Set(faces.map((f) => f.sceneSurfaceId || f.code || f.name).filter(Boolean))],
    environment: p.environment === "outdoor" ? "outdoor" : "indoor",
    format: p.displayType === "digital" ? "digital" : "branding",
    kind: p.spotKind,
    doubleSided: faces.length > 1,
    zone: p.zone ?? null,
    signageType: p.signageType ?? null,
    material: p.material ?? null,
    orientation: p.orientation ?? null,
    width: p.width ?? null,
    height: p.height ?? null,
    sqm: p.sqm ?? null,
    price: p.price ?? 0,
    operationsFee: p.operationsFee ?? null,
    status: p.status === "booked" ? "booked" : "available",
    position: toSite([p.posX ?? 0, p.posY ?? 0, p.posZ ?? 0]),
    anchor,
    sortOrder: p.sortOrder ?? 0,
  };
});

// ---- Venue Hive spots with no real ad behind them (hand-kept list): left out entirely ----
const EXCLUDED = JSON.parse(readFileSync("scripts/halls/excluded-spots.json", "utf8"));
// their model surfaces are shown as plain fascia (no picture that looks like an ad)
const plainSurfaces = [];
for (let i = spots.length - 1; i >= 0; i--) {
  if (!EXCLUDED[spots[i].id]) continue;
  plainSurfaces.push(...spots[i].surfaces);
  spots.splice(i, 1);
}

// ---- Sela's own branding walls: placeholder walls from the Blender halls that Venue Hive left as
// glass or empty (scripts/blender/supplement.py → scripts/halls/<hall>-supplement-spots.json) ----
const ZONE_NAMES = { left_wing: "Left Wing", center: "Center", right_wing: "Right Wing" };
const zoneName = (z) => ZONE_NAMES[z] ?? z.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
const dist2 = (a, b) => (a[0] - b[0]) ** 2 + (a[2] - b[2]) ** 2;
const wallCount = new Map();
// official sizes etc. for those spots, kept by hand (the measured ones are only the model's)
const SPECS = JSON.parse(readFileSync("scripts/halls/supplement-spot-specs.json", "utf8"));
for (const file of readdirSync("scripts/halls").filter((f) => f.endsWith("-supplement-spots.json")).sort()) {
  const hallId = file.split("-")[0];
  for (const w of JSON.parse(readFileSync(`scripts/halls/${file}`, "utf8"))) {
    const position = toSite(w.position);
    // zone and price follow the nearest Venue Hive spot in the same hall (same indoor/outdoor side if any)
    const inHall = spots.filter((s) => s.hallId === hallId && s.zone);
    const pool = inHall.filter((s) => s.environment === w.environment).length ? inHall.filter((s) => s.environment === w.environment) : inHall;
    const near = pool.reduce((best, s) => (!best || dist2(s.position, position) < dist2(best.position, position) ? s : best), null);
    const zone = near?.zone ?? null;
    const label = w.label ?? "Branding Wall"; // "Branding Wall" or "Gate Poster"
    const key = `${hallId}|${zone}|${label}`;
    wallCount.set(key, (wallCount.get(key) ?? 0) + 1);
    spots.push({
      id: `sela-${w.surface.toLowerCase().replace(/_/g, "-")}`,
      hallId,
      name: `${zone ? `${zoneName(zone)} ` : ""}${label} ${String(wallCount.get(key)).padStart(2, "0")}`,
      surfaces: [w.surface],
      environment: w.environment,
      format: "branding",
      kind: "poster",
      doubleSided: false,
      zone,
      signageType: null,
      material: null,
      orientation: null,
      width: SPECS[w.surface]?.width ?? w.width,
      height: SPECS[w.surface]?.height ?? w.height,
      sqm: SPECS[w.surface] ? +((SPECS[w.surface].width ?? w.width) * (SPECS[w.surface].height ?? w.height)).toFixed(2) : w.sqm,
      price: near?.price ?? 0,
      operationsFee: null,
      status: "available",
      position,
      anchor: null,
      sortOrder: 0,
    });
  }
}

// ---- the venue team's latest Blender files (2026-12-04): spots as those files split them ----
// scripts/halls/<hall>-layout.json (scripts/halls/assign-panels.mjs) says, per current spot, whether
// it is kept, split into separate signs, or gone, and lists ad panels that are on no spot yet.
// Their meshes are in public/venue/<hall>-spots.glb, named by the surfaces given here.
const blenderToSite = (c) => toSite([c[0], c[2], -c[1]]); // Blender Z-up → three.js Y-up, then Sela's frame
const round100 = (n) => Math.max(100, Math.round(n / 100) * 100);
// the hall models' own faces of spots that are gone or whose sign moved: hidden in the 3D view
const hiddenSurfaces = [];
for (const file of readdirSync("scripts/halls").filter((f) => f.endsWith("-layout.json")).sort()) {
  const layout = JSON.parse(readFileSync(`scripts/halls/${file}`, "utf8"));
  const hallId = layout.hall;
  hiddenSurfaces.push(...(layout.hideOld ?? []));
  const before = spots.filter((s) => s.hallId === hallId);
  const byId = new Map(before.map((s) => [s.id, s]));
  const next = [];
  // the parts of a split spot share its price by area
  const partArea = new Map();
  for (const l of layout.spots) if (l.change === "split") partArea.set(l.baseId, (partArea.get(l.baseId) ?? 0) + l.sqm);
  for (const l of layout.spots) {
    if (l.change === "kept") {
      // same spot, same official size and price; only its surface is the new file's panel
      next.push({ ...byId.get(l.baseId), surfaces: [l.surface] });
    } else if (l.change === "split") {
      const b = byId.get(l.baseId);
      const share = partArea.get(l.baseId) ? l.sqm / partArea.get(l.baseId) : 0.5;
      next.push({
        ...b,
        id: `${b.id}-${l.part.toLowerCase()}`,
        name: `${b.name} ${l.part}`,
        surfaces: [l.surface],
        doubleSided: false,
        width: l.width,
        height: l.height,
        sqm: l.sqm,
        price: round100(b.price * share),
        operationsFee: b.operationsFee != null ? Math.round(b.operationsFee * share) : null,
        position: blenderToSite(l.centre),
        anchor: null,
      });
    }
  }
  // panels on no spot: new spots, priced like the nearest spot on the same side (per m²)
  for (const l of layout.spots.filter((x) => x.change === "new")) {
    const position = blenderToSite(l.centre);
    const indoor = before.filter((s) => s.environment === "indoor");
    const nearAll = before.reduce((best, s) => (!best || dist2(s.position, position) < dist2(best.position, position) ? s : best), null);
    const side = l.environment ?? nearAll?.environment ?? "indoor";
    const pool = (side === "indoor" ? indoor : before.filter((s) => s.environment === "outdoor")).filter((s) => s.sqm && s.price);
    const near = pool.reduce((best, s) => (!best || dist2(s.position, position) < dist2(best.position, position) ? s : best), null) ?? nearAll;
    const perSqm = near?.sqm ? near.price / near.sqm : 0;
    next.push({
      id: `sela-${l.surface.toLowerCase()}`,
      hallId,
      name: l.surface,
      surfaces: [l.surface],
      environment: side,
      format: l.digital ? "digital" : "branding",
      kind: l.digital ? "screen" : "poster",
      doubleSided: false,
      zone: nearAll?.zone ?? null,
      signageType: null,
      material: null,
      orientation: null,
      width: l.width,
      height: l.height,
      sqm: l.sqm,
      price: round100(perSqm * l.sqm),
      operationsFee: null,
      status: "available",
      position,
      anchor: null,
      sortOrder: 0,
    });
  }
  spots.splice(0, spots.length, ...spots.filter((s) => s.hallId !== hallId), ...next);
  console.log(
    `${hallId}: ${before.length} → ${next.length} spots (from the Blender files: ${layout.spots.filter((x) => x.change === "split").length} split parts, ${layout.spots.filter((x) => x.change === "new").length} new, ${layout.dropped.length} gone)`,
  );
}

const views = {};
for (const [hall, v] of Object.entries(presets)) {
  if (!hall.startsWith("hall")) continue;
  const conv = (x) => x && { position: toSite(x.position), target: toSite(x.target) };
  views[hall] = {
    start: conv(v.start), indoor: conv(v.indoor), outdoor: conv(v.outdoor),
    zones: Object.fromEntries(Object.entries(v.zones).map(([z, zv]) => [z, { indoor: conv(zv.indoor), outdoor: conv(zv.outdoor) }])),
  };
}

writeFileSync(
  "src/lib/venue-catalog.ts",
  `// Generated by scripts/build-venue.mjs from the Venue Hive inventory — do not edit by hand.
import type { VenueSpot, HallViews } from "./venue";

/** Venue Hive models (absolute site coordinates) → Sela's shared frame (Hall 1 centre = origin). */
export const MODEL_SHIFT: [number, number, number] = ${JSON.stringify(SHIFT)};

export const ENVIRONMENT = ${JSON.stringify(presets.environment, null, 2)} as const;

export const HALL_VIEWS: Record<string, HallViews> = ${JSON.stringify(views, null, 1)};

/** Model surfaces of Venue Hive spots that are not sold (scripts/halls/excluded-spots.json): shown plain. */
export const PLAIN_SURFACES: string[] = ${JSON.stringify(plainSurfaces)};

/** Hall-model faces of spots the venue team's latest files removed or moved (scripts/halls/<hall>-layout.json): hidden. */
export const HIDDEN_SURFACES: string[] = ${JSON.stringify(hiddenSurfaces)};

export const VENUE_SPOTS: VenueSpot[] = ${JSON.stringify(spots)};
`,
);
const c = (k) => spots.reduce((o, s) => ((o[s[k]] = (o[s[k]] || 0) + 1), o), {});
console.log("spots", spots.length, "(from", raw.length, "faces)", JSON.stringify(c("hallId")), JSON.stringify(c("environment")), JSON.stringify(c("format")));
console.log("examples:", spots.slice(0, 3).map((s) => s.name).join(" | "), "|", spots.filter((s) => s.hallId === "hall1").slice(0, 6).map((s) => s.name).join(" | "));
