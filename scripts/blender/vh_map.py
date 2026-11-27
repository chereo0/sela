"""
Map a Venue Hive GLB: every mesh object's name, world box and triangle count; ad-signage objects
(posters / screens / banners) with centre, size and facing normal. Website coordinates are reported
in the GLB's own frame (three.js: x, y=up, z) = blender (x, z, -y).

  blender -b --factory-startup --python vh_map.py -- <file.glb> <out.json>
"""
import bpy, json, re, sys
from mathutils import Vector

GLB, OUT = sys.argv[sys.argv.index("--") + 1:]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=GLB)
deps = bpy.context.evaluated_depsgraph_get()
SIGN = re.compile(r"poster|screen|banner|sign|led|panner|board|flag|totem|wrap|logo", re.I)


def web(v):
    return [round(v.x, 3), round(v.z, 3), round(-v.y, 3)]


objs, signs = [], []
for o in bpy.context.scene.objects:
    if o.type != "MESH":
        continue
    ev = o.evaluated_get(deps)
    me = ev.to_mesh()
    mw = o.matrix_world
    pts = [mw @ v.co for v in me.vertices]
    if not pts:
        ev.to_mesh_clear()
        continue
    mn = Vector((min(p.x for p in pts), min(p.y for p in pts), min(p.z for p in pts)))
    mx = Vector((max(p.x for p in pts), max(p.y for p in pts), max(p.z for p in pts)))
    tris = sum(len(p.vertices) - 2 for p in me.polygons)
    # top-level ancestor name (the GLB "group" this mesh belongs to)
    top = o
    while top.parent:
        top = top.parent
    rec = {"name": o.name, "group": top.name, "min": web(mn), "max": web(mx), "tris": tris,
           "mats": sorted({s.material.name for s in o.material_slots if s.material})[:4]}
    objs.append(rec)
    label = o.name if SIGN.search(o.name) else (top.name if SIGN.search(top.name) else None)
    if label:
        # facing normal = area-weighted normal of the biggest flat side
        nsum = Vector()
        biggest = None
        rot = mw.to_3x3()
        for p in me.polygons:
            n = (rot @ p.normal).normalized()
            a = p.area
            if biggest is None or a > biggest[0]:
                biggest = (a, n)
        n = biggest[1] if biggest else Vector((0, 1, 0))
        c = (mn + mx) / 2
        d = mx - mn
        horiz = sorted([d.x, d.y], reverse=True)
        signs.append({"name": o.name, "group": top.name, "label": label, "centre": web(c),
                      "size": [round(horiz[0], 2), round(d.z, 2), round(horiz[1], 2)],
                      "normal": [round(n.x, 3), round(n.z, 3), round(-n.y, 3)],
                      "mats": rec["mats"]})
    ev.to_mesh_clear()

json.dump({"objects": objs, "signs": signs}, open(OUT, "w"), indent=1)
print("[vh] meshes", len(objs), "signage", len(signs), "tris", sum(o["tris"] for o in objs))
groups = {}
for o in objs:
    g = groups.setdefault(o["group"], [0, 0])
    g[0] += 1
    g[1] += o["tris"]
for g, (n, t) in sorted(groups.items(), key=lambda kv: -kv[1][1])[:30]:
    print("[group]", g[:60], n, "meshes", t, "tris")
