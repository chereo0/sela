"""
What in the user's Blender hall is NOT in the Venue Hive model?
Samples our full export of the Blender hall (site coordinates) and measures the distance to the
nearest Venue Hive surface. Reports missing area by material, with locations.

  blender -b --factory-startup --python compare.py -- <our hall.glb> <our stats.json> <vh hall.glb> <out.json>
"""
import bpy, json, sys
from mathutils import Vector
from mathutils.bvhtree import BVHTree

OURS, STATS, VH, OUT = sys.argv[sys.argv.index("--") + 1:]
off = Vector(json.load(open(STATS))["source_offset"])
bpy.ops.wm.read_factory_settings(use_empty=True)


def load(path):
    before = set(bpy.context.scene.objects)
    bpy.ops.import_scene.gltf(filepath=path)
    return [o for o in bpy.context.scene.objects if o not in before and o.type == "MESH"]


vh = load(VH)
deps = bpy.context.evaluated_depsgraph_get()
verts, polys = [], []
for o in vh:
    me = o.evaluated_get(deps).to_mesh()
    b = len(verts)
    verts.extend(o.matrix_world @ v.co for v in me.vertices)
    polys.extend([b + i for i in p.vertices] for p in me.polygons)
T = BVHTree.FromPolygons(verts, polys)
print("[cmp] vh faces", len(polys))

ours = load(OURS)
deps = bpy.context.evaluated_depsgraph_get()
TOL = 0.6
total = 0.0
missing = {}
cells = {}
for o in ours:
    me = o.evaluated_get(deps).to_mesh()
    mw = o.matrix_world
    for p in me.polygons:
        a = p.area
        if a < 0.02:
            continue
        c = mw @ p.center + off
        total += a
        loc, _n, _i, dist = T.find_nearest(c, TOL * 4)
        if loc is None or dist > TOL:
            mat = o.material_slots[p.material_index].material.name if p.material_index < len(o.material_slots) and o.material_slots[p.material_index].material else "-"
            m = missing.setdefault(mat, {"area": 0.0, "zmin": 1e9, "zmax": -1e9})
            m["area"] += a
            m["zmin"] = min(m["zmin"], c.z - off.z)
            m["zmax"] = max(m["zmax"], c.z - off.z)
            k = (int(c.x // 20), int(c.y // 20))
            cells[k] = cells.get(k, 0.0) + a
miss_total = sum(m["area"] for m in missing.values())
rows = sorted(({"material": k, "area_m2": round(v["area"]), "z": [round(v["zmin"], 1), round(v["zmax"], 1)]} for k, v in missing.items()), key=lambda r: -r["area_m2"])
hot = sorted(((v, k) for k, v in cells.items()), reverse=True)[:12]
json.dump({"total_m2": round(total), "missing_m2": round(miss_total), "by_material": rows,
           "hotspots": [{"x": k[0] * 20 + 10, "y": k[1] * 20 + 10, "area": round(v)} for v, k in hot]}, open(OUT, "w"), indent=1)
print(f"[cmp] surface {total:.0f} m2, not in Venue Hive {miss_total:.0f} m2 ({100 * miss_total / max(total, 1):.1f}%)")
for r in rows[:18]:
    print("[miss]", r["area_m2"], "m2", r["z"], r["material"])
