"""Top-down SVG plan of the ground surfaces in a window of a .blend, coloured by material.

  blender -b file.blend --python scripts/blender/ground_plan.py -- <out.svg> <legend.json> cx cy half [maxPolysPerObject]
"""
import colorsys
import json
import sys
from collections import Counter

import bpy
from mathutils import Vector

a = sys.argv[sys.argv.index("--") + 1:]
OUT, LEG = a[0], a[1]
cx, cy, half = map(float, a[2:5])
MAXP = int(a[5]) if len(a) > 5 else 200000
layer = bpy.context.view_layer.objects
x0, y0, x1, y1 = cx - half, cy - half, cx + half, cy + half
S = 1600 / (2 * half)
polys_by_mat = {}
area = Counter()
for o in bpy.data.objects:
    if o.type != "MESH" or (len(layer) and o.name not in layer) or not o.data.polygons or len(o.data.polygons) > MAXP:
        continue
    mw = o.matrix_world
    bb = [mw @ Vector(c) for c in o.bound_box]
    if max(v.x for v in bb) < x0 or min(v.x for v in bb) > x1 or max(v.y for v in bb) < y0 or min(v.y for v in bb) > y1:
        continue
    if min(v.z for v in bb) > 3:  # roofs, canopies
        continue
    nm = mw.to_3x3().inverted_safe().transposed()
    slots = [s.material.name if s.material else "-" for s in o.material_slots] or ["-"]
    for p in o.data.polygons:
        n = (nm @ p.normal).normalized()
        if n.z < 0.8:
            continue
        pts = [mw @ o.data.vertices[i].co for i in p.vertices]
        if max(v.z for v in pts) > 3:
            continue
        m = slots[p.material_index] if p.material_index < len(slots) else "-"
        area[m] += p.area
        polys_by_mat.setdefault(m, []).append(" ".join(f"{(v.x - x0) * S:.1f},{(y1 - v.y) * S:.1f}" for v in pts))
top = [m for m, _ in area.most_common(18)]
cols = {}
for i, m in enumerate(top):
    r, g, b = colorsys.hsv_to_rgb(i / len(top), 0.65, 0.9)
    cols[m] = f"#{int(r * 255):02x}{int(g * 255):02x}{int(b * 255):02x}"
with open(OUT, "w", encoding="utf-8") as f:
    f.write(f'<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="1600" style="background:#111">')
    for m in reversed(top):
        f.write(f'<g fill="{cols[m]}" stroke="none">')
        for d in polys_by_mat[m]:
            f.write(f'<polygon points="{d}"/>')
        f.write("</g>")
    f.write("</svg>")
json.dump([[m, cols[m], round(area[m])] for m in top], open(LEG, "w"), indent=1)
print("plan", len(top))
