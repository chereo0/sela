"""Which materials use the big images in road.blend, how much surface they cover near the venue, and where.

  blender -b road.blend --python scripts/blender/road_textures.py -- <out.json> cx cy half
"""
import json
import sys

import bpy
from mathutils import Vector

a = sys.argv[sys.argv.index("--") + 1:]
OUT = a[0]
cx, cy, half = map(float, a[1:4])
x0, y0, x1, y1 = cx - half, cy - half, cx + half, cy + half
layer = bpy.context.view_layer.objects

mat_imgs = {}
for m in bpy.data.materials:
    if not m.node_tree:
        continue
    ims = [n.image for n in m.node_tree.nodes if n.type == "TEX_IMAGE" and n.image]
    if ims:
        mat_imgs[m.name] = [(i.name, list(i.size)) for i in ims]
want = {m for m, ims in mat_imgs.items() if any(max(s) >= 1500 for _, s in ims)} | {"*9", "Exposed Aggregate (92ITYU)", "Polished Concrete (6GLVX8)"}
stats = {m: {"area": 0.0, "polys": 0, "objects": set(), "min": [1e18, 1e18, 1e18], "max": [-1e18] * 3, "zs": []} for m in want}
for o in bpy.data.objects:
    if o.type != "MESH" or o.name not in layer or not o.data.polygons:
        continue
    slots = [s.material.name if s.material else None for s in o.material_slots]
    hit = {i for i, n in enumerate(slots) if n in want}
    if not hit:
        continue
    mw = o.matrix_world
    bb = [mw @ Vector(c) for c in o.bound_box]
    if max(v.x for v in bb) < x0 or min(v.x for v in bb) > x1 or max(v.y for v in bb) < y0 or min(v.y for v in bb) > y1:
        continue
    k = abs(mw.to_3x3().determinant()) ** (2 / 3)
    for p in o.data.polygons:
        if p.material_index not in hit:
            continue
        s = stats[slots[p.material_index]]
        c = mw @ p.center
        if not (x0 <= c.x <= x1 and y0 <= c.y <= y1):
            continue
        s["area"] += p.area * k
        s["polys"] += 1
        s["objects"].add(o.name)
        for i in range(3):
            s["min"][i] = min(s["min"][i], c[i])
            s["max"][i] = max(s["max"][i], c[i])
        if len(s["zs"]) < 2000:
            s["zs"].append(round(c.z, 2))
out = []
for m, s in stats.items():
    if s["polys"]:
        zs = sorted(s["zs"])
        out.append({"material": m, "images": mat_imgs.get(m), "area": round(s["area"]), "polys": s["polys"], "objects": len(s["objects"]),
                    "examples": sorted(s["objects"])[:4], "min": [round(v, 1) for v in s["min"]], "max": [round(v, 1) for v in s["max"]],
                    "z_median": zs[len(zs) // 2]})
out.sort(key=lambda r: -r["area"])
json.dump(out, open(OUT, "w"), indent=1)
print("materials", len(out))
