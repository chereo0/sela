"""List every ad face (pink / blue ad-material polygons, split into connected pieces) of a hall.

  blender -b "Hall 1.blend" --python scripts/blender/adfaces.py -- out.json
  blender -b --factory-startup --python scripts/blender/adfaces.py -- out.json public/venue/hall1.glb

Uses the site's ad-material rule (src/components/venue/VenueModel.tsx isAdMaterial). Each piece:
object name + its ancestors, material, world centre (Blender axes, Z up), normal, area, size.
Comparing the pieces of two versions of a hall shows spots that were added, removed, moved,
split or merged.
"""
import json
import re
import sys

import bpy
from mathutils import Vector

args = sys.argv[sys.argv.index("--") + 1 :]
out_path = args[0]
if len(args) > 1:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=args[1])

AD_NAMES = {"[0003_DeepPink]", "[0004_HotPink]", "[0098_DodgerBlue]"}
AD_RE = re.compile(r"poster|posteer|screen|blue", re.I)


def is_ad(name):
    return bool(name) and (name in AD_NAMES or AD_RE.search(name) is not None)


def find(parent, i):
    while parent[i] != i:
        parent[i] = parent[parent[i]]
        i = parent[i]
    return i


pieces = []
for ob in bpy.data.objects:
    if ob.type != "MESH":
        continue
    slots = [s.material.name if s.material else None for s in ob.material_slots]
    ad_idx = {i for i, n in enumerate(slots) if is_ad(n)}
    if not ad_idx:
        continue
    me = ob.data
    polys = [p for p in me.polygons if p.material_index in ad_idx]
    if not polys:
        continue
    mw = ob.matrix_world
    nm = mw.to_3x3().inverted_safe().transposed()
    # connected pieces: polygons sharing a vertex (and the same material) belong together
    parent = list(range(len(polys)))
    owner = {}
    for k, p in enumerate(polys):
        for v in p.vertices:
            key = (p.material_index, v)
            if key in owner:
                a, b = find(parent, k), find(parent, owner[key])
                if a != b:
                    parent[a] = b
            else:
                owner[key] = k
    groups = {}
    for k in range(len(polys)):
        groups.setdefault(find(parent, k), []).append(polys[k])
    ancestors = []
    a = ob.parent
    while a:
        ancestors.append(a.name)
        a = a.parent
    for g in groups.values():
        area = 0.0
        centre = Vector()
        normal = Vector()
        mn = Vector((1e18, 1e18, 1e18))
        mx = -mn
        for p in g:
            c = mw @ p.center
            n = (nm @ p.normal).normalized()
            # world area: scale the local area by how much the matrix stretches the face
            ar = p.area * (mw.to_3x3() @ p.normal).length if p.normal.length else p.area
            area += ar
            centre += c * ar
            normal += n * ar
            for v in p.vertices:
                w = mw @ me.vertices[v].co
                mn = Vector(map(min, mn, w))
                mx = Vector(map(max, mx, w))
        if area <= 1e-6:
            continue
        centre /= area
        pieces.append(
            {
                "object": ob.name,
                "ancestors": ancestors,
                "material": slots[g[0].material_index],
                "centre": [round(v, 3) for v in centre],
                "normal": [round(v, 3) for v in normal.normalized()] if normal.length else [0, 0, 0],
                "area": round(area, 3),
                "min": [round(v, 3) for v in mn],
                "max": [round(v, 3) for v in mx],
                "polys": len(g),
            }
        )

with open(out_path, "w", encoding="utf-8") as f:
    json.dump({"file": bpy.data.filepath or args[1], "pieces": pieces}, f, indent=1)
print(f"ad pieces: {len(pieces)} -> {out_path}")
