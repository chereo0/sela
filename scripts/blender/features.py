"""
Pull columns and façade panels out of the *source* hall (needs component info),
in the website's coordinates.  No ray casts — fast.

  blender -b Hall.blend --python features.py -- <stats.json> <out.json>
"""
import bpy, json, math, sys
from mathutils import Vector

argv = sys.argv[sys.argv.index("--") + 1:]
STATS, OUT = argv
stats = json.load(open(STATS))
OX, OY, OZ = stats["source_offset"]
SX, SY, _SZ = stats["size_m"]
deps = bpy.context.evaluated_depsgraph_get()


def web(p):
    return [round(p.x - OX, 3), round(p.z - OZ, 3), round(-(p.y - OY), 3)]


cols, facade = [], []
for inst in deps.object_instances:
    ob = inst.object
    if ob.type != "MESH":
        continue
    mw = inst.matrix_world
    cs = [mw @ Vector(c) for c in ob.bound_box]
    mn = Vector((min(c.x for c in cs), min(c.y for c in cs), min(c.z for c in cs)))
    mx = Vector((max(c.x for c in cs), max(c.y for c in cs), max(c.z for c in cs)))
    c = (mn + mx) / 2
    d = mx - mn
    if abs(c.x - OX) > SX / 2 + 5 or abs(c.y - OY) > SY / 2 + 5:
        continue
    orig = ob.original
    mats = [m.name for m in orig.data.materials if m] + [s.material.name for s in orig.material_slots if s.link == "OBJECT" and s.material]
    on_floor = abs(mn.z - OZ) < 1.5
    tall_column = 0.3 < max(d.x, d.y) < 1.8 and d.z >= 5
    # coloured cladding around column bases — exactly what a column wrap replaces
    clad_base = any("DeepPink" in m for m in mats) and 0.4 < max(d.x, d.y) < 2.0 and 1.5 <= d.z <= 5
    if on_floor and (tall_column or clad_base):
        cols.append({"base": web(Vector((c.x, c.y, mn.z))), "width": round(min(max(d.x, d.y) / 1.3, 1.4), 2),
                     "height": round(min(d.z, 3.2), 2)})
    if any("DodgerBlue" in m for m in mats):
        ld = orig.dimensions
        sc = mw.to_scale()
        lx, ly, lz = ld.x * sc.x, ld.y * sc.y, ld.z * sc.z
        thick, w, h = min(lx, ly), max(lx, ly), lz
        if thick > 0.8 or h < 2.5 or w < 4 or w * h < 15:
            continue
        thin = Vector((1, 0, 0)) if lx < ly else Vector((0, 1, 0))
        thin = mw.to_3x3() @ thin
        thin.z = 0
        thin.normalize()
        facade.append({"centre": web(c), "width": round(min(w, 14), 1), "height": round(min(h, 6), 1),
                       "thick": round(thick, 3), "normal": [round(thin.x, 4), 0, round(-thin.y, 4)]})
json.dump({"columns": cols, "facade": facade}, open(OUT, "w"))
print("[features] columns", len(cols), "facade panels", len(facade))
