// Make the site's 3D models smaller to download and lighter to draw.
//   node scripts/optimize-models.mjs            (all models in public/venue)
//   node scripts/optimize-models.mjs env.glb    (just some)
//
// Always starts from the untouched originals in docs/research/models-original/ (copied there the
// first time), so it can be re-run safely. Per model:
//   - textures at most 2048 px, stored as WebP (EXT_texture_webp: three.js reads it)
//   - supplements and the outdoor model: welded and gently simplified (meshopt, error 0.05% of a
//     mesh's size: solid detail such as rooftop units stays, hidden extra triangles go)
//   - geometry Draco-compressed (the site decodes Draco from /draco/)
// Node, mesh and material names are kept: the site finds ad spots, roofs and plain surfaces by name.
import { execFileSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, readdirSync, renameSync, rmSync, statSync } from "node:fs";
import { join } from "node:path";

const DIR = "public/venue";
const ORIG = "docs/research/models-original";
const TMP = "docs/research/models-tmp";
mkdirSync(ORIG, { recursive: true });
mkdirSync(TMP, { recursive: true });

// small, texture-free layers that are already as small as they get
const SKIP = /-spots\.glb$|^map-/;
const SIMPLIFY = /-supplement\.glb$|^env\.glb$/;

const want = process.argv.slice(2);
const files = readdirSync(DIR).filter((f) => f.endsWith(".glb") && !SKIP.test(f) && (!want.length || want.includes(f)));
const run = (...args) => execFileSync(process.platform === "win32" ? "npx.cmd" : "npx", ["gltf-transform", ...args], { stdio: ["ignore", "ignore", "inherit"], shell: process.platform === "win32" });
const mb = (f) => (statSync(f).size / 1e6).toFixed(1);

for (const f of files) {
  const live = join(DIR, f);
  const orig = join(ORIG, f);
  if (!existsSync(orig)) copyFileSync(live, orig);
  let cur = orig;
  const step = (name, ...args) => {
    const out = join(TMP, `${f}.${name}.glb`);
    run(args[0], cur, out, ...args.slice(1));
    if (cur.startsWith(TMP)) rmSync(cur);
    cur = out;
  };
  step("resize", "resize", "--width", "2048", "--height", "2048");
  step("webp", "webp", "--quality", "82");
  if (SIMPLIFY.test(f)) {
    step("weld", "weld");
    step("simplify", "simplify", "--ratio", "0", "--error", "0.0005");
  }
  step("draco", "draco");
  renameSync(cur, live);
  console.log(`${f}: ${mb(orig)} MB -> ${mb(live)} MB`);
}
rmSync(TMP, { recursive: true, force: true });
