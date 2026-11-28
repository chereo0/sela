"""
Make a SketchUp-imported hall web-ready and export it as a Draco-compressed GLB.

  blender -b Hall.blend --python optimize.py -- <out.glb> <stats.json>

1. Count how often each source mesh is instanced (true world boxes via the depsgraph).
2. Drop small hardware that's repeated many times; add instance-aware Decimate modifiers.
3. Re-evaluate, then merge every kept instance into 40 m chunks with numpy (fast),
   roof/ceiling kept separate as ROOF_*; recentered so the floor centre is the origin.
4. Downscale textures, export GLB (+Y up, Draco).
"""
import bmesh, bpy, json, math, os, sys, time
import numpy as np
from mathutils import Matrix, Vector

argv = sys.argv[sys.argv.index("--") + 1:]
OUT, STATS = argv[0], argv[1]
CHUNK = 40.0
TEX_MAX = 1024
t0 = time.time()
stats = {}
scene = bpy.context.scene
log = lambda *a: print("[opt]", f"{time.time() - t0:6.1f}s", *a, flush=True)


def tri_count(me):
    return sum(len(p.vertices) - 2 for p in me.polygons)


def world_box(ob, mw):
    cs = [mw @ Vector(c) for c in ob.bound_box]
    mn = Vector((min(c.x for c in cs), min(c.y for c in cs), min(c.z for c in cs)))
    mx = Vector((max(c.x for c in cs), max(c.y for c in cs), max(c.z for c in cs)))
    return mn, mx


# ---------- 1. survey instances ----------
deps = bpy.context.evaluated_depsgraph_get()
survey = []
uses = {}
for inst in deps.object_instances:
    ob = inst.object
    if ob.type != "MESH":
        continue
    mw = inst.matrix_world.copy()
    mn, mx = world_box(ob, mw)
    orig = ob.original
    survey.append((orig, mw, mn, mx))
    uses[orig.data.name] = uses.get(orig.data.name, 0) + 1
log("instances", len(survey))

cells = {}
for orig, _mw, mn, mx in survey:
    c = (mn + mx) / 2
    k = (int(c.x // 50), int(c.y // 50))
    cells[k] = cells.get(k, 0) + len(orig.data.polygons)
hk = max(cells, key=cells.get)
hx, hy = hk[0] * 50 + 25, hk[1] * 50 + 25


# ---------- 2. keep / drop, and decide a triangle cap per source mesh ----------
def cap_for(n_uses, size, thin):
    if thin < 0.1 and size < 6:
        cap = 40          # rods, rails, cables
    elif size < 1.0:
        cap = 100         # small fittings
    elif size < 6:
        cap = 1200
    else:
        cap = 6000        # big walls / slabs
    if n_uses >= 100:
        cap = min(cap, 250)
    elif n_uses >= 20:
        cap = min(cap, 800)
    return cap


keep, far, small, hardware = [], 0, 0, 0
caps = {}
big = {}  # source mesh -> is it a big piece (6 m or more)?
for orig, mw, mn, mx in survey:
    c = (mn + mx) / 2
    d = mx - mn
    size = max(d)
    if abs(c.x - hx) > 320 or abs(c.y - hy) > 320:
        far += 1
        continue
    n_uses = uses[orig.data.name]
    if size < 0.25:
        small += 1
        continue
    if size < 0.45 and n_uses >= 150:
        hardware += 1
        continue
    keep.append((orig, mw, mn, mx))
    dims = sorted(orig.dimensions)
    thin = dims[1] if dims[0] < 0.005 else dims[0]
    caps[orig.data.name] = cap_for(n_uses, size, thin)
    big[orig.data.name] = big.get(orig.data.name, False) or size >= 6
stats.update(instances=len(survey), removed_far=far, removed_small=small, removed_hardware=hardware, kept=len(keep))
log("kept", len(keep), "far", far, "small", small, "repeated hardware", hardware)

mesh_users = {}
for o in bpy.data.objects:
    if o.type == "MESH":
        mesh_users.setdefault(o.data.name, []).append(o)
# Collapsing a big piece below this ratio wrecks it where people look at it closely (the long
# round ducts under the ceiling turned into spiky stars), so big pieces never go below it.
MIN_BIG_RATIO = 0.3
decimated = protected = 0
for name, cap in caps.items():
    me = bpy.data.meshes[name]
    tris = tri_count(me)
    if tris > cap:
        ratio = max(0.004, cap / tris)
        if big[name] and ratio < MIN_BIG_RATIO:
            ratio = MIN_BIG_RATIO
            protected += 1
        for o in mesh_users.get(name, []):
            if not any(m.type == "DECIMATE" for m in o.modifiers):
                m = o.modifiers.new("dec", "DECIMATE")
                m.ratio = ratio
                m.use_collapse_triangulate = True
        decimated += 1
stats["protected_big_meshes"] = protected
stats["decimated_meshes"] = decimated
bpy.context.view_layer.update()
deps = bpy.context.evaluated_depsgraph_get()
log("decimate modifiers", decimated)

# ---------- 3. bounds / recentre ----------
bmin = Vector((1e9, 1e9, 1e9)); bmax = -bmin
for _o, _mw, mn, mx in keep:
    bmin = Vector(map(min, bmin, mn)); bmax = Vector(map(max, bmax, mx))
offset = Vector(((bmin.x + bmax.x) / 2, (bmin.y + bmax.y) / 2, bmin.z))
height = bmax.z - bmin.z
roof_line = max(5.5, height * 0.45)
stats["size_m"] = [round(bmax.x - bmin.x, 1), round(bmax.y - bmin.y, 1), round(height, 1)]
stats["source_offset"] = [round(v, 3) for v in offset]
stats["roof_line_m"] = round(roof_line, 2)
recenter = Matrix.Translation(-offset)

# ---------- 4. numpy merge ----------
cache = {}


def arrays(orig):
    key = orig.name
    a = cache.get(key)
    if a is not None:
        return a
    me = bpy.data.meshes.new_from_object(orig.evaluated_get(deps), preserve_all_data_layers=False, depsgraph=deps)
    V, L, P = len(me.vertices), len(me.loops), len(me.polygons)
    co = np.empty(V * 3, np.float32); me.vertices.foreach_get("co", co)
    lv = np.empty(L, np.int32); me.loops.foreach_get("vertex_index", lv)
    ps = np.empty(P, np.int32); me.polygons.foreach_get("loop_start", ps)
    pt = np.empty(P, np.int32); me.polygons.foreach_get("loop_total", pt)
    pm = np.empty(P, np.int32); me.polygons.foreach_get("material_index", pm)
    uv = np.zeros(L * 2, np.float32)
    if me.uv_layers:
        me.uv_layers[0].data.foreach_get("uv", uv)
    mats = []
    for si in range(max(len(me.materials), 1)):
        m = me.materials[si] if si < len(me.materials) else None
        if si < len(orig.material_slots) and orig.material_slots[si].link == "OBJECT" and orig.material_slots[si].material:
            m = orig.material_slots[si].material
        mats.append(m)
    order = np.argsort(ps, kind="stable")
    ps, pt, pm = ps[order], pt[order], pm[order]
    if P:
        rep = np.repeat(ps - np.concatenate(([0], np.cumsum(pt)[:-1])), pt)
        idx = np.arange(int(pt.sum()), dtype=np.int64) + rep
    else:
        idx = np.zeros(0, np.int64)
    a = (co.reshape(-1, 3), lv[idx], pt, np.clip(pm, 0, len(mats) - 1), uv.reshape(-1, 2)[idx], mats)
    bpy.data.meshes.remove(me)
    cache[key] = a
    return a


def reversed_loops(pt):
    starts = np.concatenate(([0], np.cumsum(pt)[:-1]))
    ends = starts + pt - 1
    k = np.arange(int(pt.sum())) - np.repeat(starts, pt)
    return np.repeat(ends, pt) - k


chunks = {}
tris_total = 0
for i, (orig, mw, mn, mx) in enumerate(keep):
    co, lv, pt, pm, uv, mats = arrays(orig)
    if not len(pt):
        continue
    c = (mn + mx) / 2 - offset
    kind = "ROOF" if (mn.z - offset.z) > roof_line else "HALL"
    key = (kind, int(math.floor(c.x / CHUNK)), int(math.floor(c.y / CHUNK)))
    ch = chunks.setdefault(key, {"co": [], "lv": [], "pt": [], "pm": [], "uv": [], "mats": [], "midx": {}, "nv": 0})
    M = np.array(recenter @ mw, dtype=np.float64)
    wco = (co @ M[:3, :3].T + M[:3, 3]).astype(np.float32)
    loops, luv = lv, uv
    if np.linalg.det(M[:3, :3]) < 0:
        rev = reversed_loops(pt)
        loops, luv = lv[rev], uv[rev]
    remap = []
    for m in mats:
        if m not in ch["midx"]:
            ch["midx"][m] = len(ch["mats"])
            ch["mats"].append(m)
        remap.append(ch["midx"][m])
    ch["co"].append(wco)
    ch["lv"].append(loops + ch["nv"])
    ch["pt"].append(pt)
    ch["pm"].append(np.asarray(remap, np.int32)[pm])
    ch["uv"].append(luv)
    ch["nv"] += len(wco)
    tris_total += int((pt - 2).sum())
    if i % 10000 == 0:
        log("merged", i, "/", len(keep))
stats["tris_merged"] = tris_total
log("merged all into", len(chunks), "chunks,", tris_total, "tris")

bpy.data.batch_remove(list(bpy.data.objects))
log("originals removed")

out_objs = []
for (kind, gx, gy), ch in chunks.items():
    co = np.concatenate(ch["co"]); lv = np.concatenate(ch["lv"]).astype(np.int32); pt = np.concatenate(ch["pt"]).astype(np.int32)
    pm = np.concatenate(ch["pm"]).astype(np.int32); uv = np.concatenate(ch["uv"])
    name = f"{kind}_{gx}_{gy}"
    me = bpy.data.meshes.new(name)
    me.vertices.add(len(co)); me.vertices.foreach_set("co", co.ravel())
    me.loops.add(len(lv)); me.loops.foreach_set("vertex_index", lv)
    me.polygons.add(len(pt))
    me.polygons.foreach_set("loop_start", np.concatenate(([0], np.cumsum(pt)[:-1])).astype(np.int32))
    me.polygons.foreach_set("loop_total", pt)
    me.polygons.foreach_set("material_index", pm)
    uvl = me.uv_layers.new(name="UVMap")
    uvl.data.foreach_set("uv", uv.ravel())
    for m in ch["mats"]:
        me.materials.append(m)
    me.update(calc_edges=True)
    me.validate(clean_customdata=False)
    bm = bmesh.new()
    bm.from_mesh(me)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=0.002)
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new(name, me)
    scene.collection.objects.link(ob)
    out_objs.append(ob)
bpy.ops.outliner.orphans_purge(do_recursive=True)
stats["tris_after"] = sum(tri_count(o.data) for o in out_objs)
stats["chunks"] = len(out_objs)
stats["roof_chunks"] = len([o for o in out_objs if o.name.startswith("ROOF")])
log("chunks built", stats["tris_after"], "tris")

# ---------- 5. textures + export ----------
for im in bpy.data.images:
    if im.size[0] == 0:
        continue
    w, h = im.size
    s = TEX_MAX / max(w, h)
    if s < 1:
        im.scale(max(1, int(w * s)), max(1, int(h * s)))

bpy.ops.export_scene.gltf(
    filepath=OUT,
    export_format="GLB",
    export_yup=True,
    export_apply=True,
    export_draco_mesh_compression_enable=True,
    export_draco_mesh_compression_level=6,
    export_draco_position_quantization=14,
    export_draco_normal_quantization=10,
    export_draco_texcoord_quantization=12,
    export_image_format="JPEG",
    export_jpeg_quality=82,
    export_materials="EXPORT",
    export_cameras=False,
    export_lights=False,
)
stats["glb_mb"] = round(os.path.getsize(OUT) / 1e6, 1)
stats["seconds"] = round(time.time() - t0)
log("done", stats)
json.dump(stats, open(STATS, "w"), indent=1)
