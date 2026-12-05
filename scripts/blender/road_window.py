"""Cut the venue's area out of the master site model (road.blend) into a small working .blend,
and list what is in it by material.

  blender -b road.blend --python scripts/blender/road_window.py -- <out.blend> <out.json> xmin ymin xmax ymax

Coordinates are the file's own (the same absolute site frame as the Venue Hive models).
"""
import json
import sys
from collections import Counter

import bpy
from mathutils import Vector

a = sys.argv[sys.argv.index("--") + 1:]
OUT_BLEND, OUT_JSON = a[0], a[1]
x0, y0, x1, y1 = map(float, a[2:6])
layer = bpy.context.view_layer.objects
keep = set()
area = Counter()
polys = Counter()
for o in bpy.data.objects:
    if o.type != "MESH" or o.name not in layer or not o.data.polygons:
        continue
    bb = [o.matrix_world @ Vector(c) for c in o.bound_box]
    if max(v.x for v in bb) < x0 or min(v.x for v in bb) > x1 or max(v.y for v in bb) < y0 or min(v.y for v in bb) > y1:
        continue
    keep.add(o)
    slots = [s.material.name if s.material else "-" for s in o.material_slots] or ["-"]
    sx = o.matrix_world.to_scale()
    k = abs(sx.x * sx.y)
    for p in o.data.polygons:
        n = slots[p.material_index] if p.material_index < len(slots) else "-"
        area[n] += p.area * k
        polys[n] += 1
# write just these objects (with their meshes, materials and images) to a new file: no slow deleting
bpy.data.libraries.write(OUT_BLEND, keep, fake_user=True, compress=True)
json.dump({"objects": len(keep), "materials": [[m, round(area[m]), polys[m]] for m, _ in area.most_common()]}, open(OUT_JSON, "w"), indent=1)
print("kept", len(keep))
