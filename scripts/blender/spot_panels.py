"""Ad panels of a hall .blend, split the way the file splits them, for Sela's spot layer.

  scan:    blender -b "Hall 3.blend" --python scripts/blender/spot_panels.py -- scan <out.json>
  export:  blender -b "Hall 3.blend" --python scripts/blender/spot_panels.py -- export <mapping.json> <out.glb> [flips.json]

A panel = connected, flat run of ad-material polygons of one object: SketchUp's pink / blue (also
their numbered copies, e.g. "[0003_DeepPink]1"), or a material named poster / screen. Not ads:
"Screenshot…" picture textures, and other blues such as "Translucent_Glass_Blue" glass. A panel
stops where the surface turns a corner, so one SketchUp mesh holding many signs gives many panels.
scan lists every panel with a stable key (object name + panel number) and its world box, normal and
area. export takes {key: spotSurfaceName} and writes a GLB holding only those panels, one mesh per
spot surface name, pushed 1.5 cm off their wall so they sit just in front of the hall model's own
face. Panels listed in flips.json (scripts/halls/assign-panels.mjs) are turned round first: the file
has the pink on the wall side of some signs, which would show the logo mirrored. Same absolute site
frame as the Venue Hive hall models (glTF +Y up).
"""
import json
import re
import sys

import bmesh
import bpy
from mathutils import Vector

args = sys.argv[sys.argv.index("--") + 1 :]
mode = args[0]

AD_PREFIXES = ("[0003_DeepPink]", "[0004_HotPink]", "[0098_DodgerBlue]")
AD_RE = re.compile(r"poster|posteer|screen", re.I)
OFFSET = 0.015


def is_ad(name):
    if not name or re.search(r"screenshot", name, re.I):
        return False
    return name.startswith(AD_PREFIXES) or AD_RE.search(name) is not None


def find(parent, i):
    while parent[i] != i:
        parent[i] = parent[parent[i]]
        i = parent[i]
    return i


def panels_of(ob):
    """[(key, material name, [polygon indices])] for one mesh object, in a fixed order."""
    slots = [s.material.name if s.material else None for s in ob.material_slots]
    ad_idx = {i for i, n in enumerate(slots) if is_ad(n)}
    if not ad_idx:
        return []
    polys = [p for p in ob.data.polygons if p.material_index in ad_idx]
    parent = list(range(len(polys)))
    # polygons sharing an edge, same material and (nearly) the same facing belong to one panel
    owner = {}
    for k, p in enumerate(polys):
        for e in p.edge_keys:
            key = (p.material_index, e)
            if key in owner:
                j = owner[key]
                if p.normal.dot(polys[j].normal) > 0.95:
                    a, b = find(parent, k), find(parent, j)
                    if a != b:
                        parent[a] = b
            else:
                owner[key] = k
    groups = {}
    for k in range(len(polys)):
        groups.setdefault(find(parent, k), []).append(polys[k].index)
    ordered = sorted(groups.values(), key=lambda g: min(g))
    return [(f"{ob.name}#{i}", slots[ob.data.polygons[g[0]].material_index], g) for i, g in enumerate(ordered)]


def describe(ob, key, material, idx):
    me = ob.data
    mw = ob.matrix_world
    m3 = mw.to_3x3()
    nm = m3.inverted_safe().transposed()
    area = 0.0
    centre = Vector()
    normal = Vector()
    mn = Vector((1e18, 1e18, 1e18))
    mx = -mn
    for i in idx:
        p = me.polygons[i]
        ar = p.area * (m3 @ p.normal).length if p.normal.length else p.area
        area += ar
        centre += (mw @ p.center) * ar
        normal += (nm @ p.normal).normalized() * ar
        for v in p.vertices:
            w = mw @ me.vertices[v].co
            mn = Vector(map(min, mn, w))
            mx = Vector(map(max, mx, w))
    if area <= 1e-6:
        return None
    centre /= area
    # a column wrap's faces cancel out; its normal is then meaningless (0, 0, 0)
    n = normal.normalized() if normal.length > 0.2 * area else Vector((0, 0, 0))
    return {
        "key": key,
        "object": ob.name,
        "material": material,
        "centre": [round(v, 3) for v in centre],
        "normal": [round(v, 3) for v in n],
        "area": round(area, 3),
        "min": [round(v, 3) for v in mn],
        "max": [round(v, 3) for v in mx],
        "polys": len(idx),
    }


if mode == "scan":
    out = []
    for ob in bpy.data.objects:
        if ob.type != "MESH":
            continue
        for key, material, idx in panels_of(ob):
            d = describe(ob, key, material, idx)
            if d:
                out.append(d)
    with open(args[1], "w", encoding="utf-8") as f:
        json.dump({"file": bpy.data.filepath, "pieces": out}, f, indent=1)
    print(f"panels: {len(out)} -> {args[1]}")

elif mode == "export":
    mapping = json.load(open(args[1], encoding="utf-8"))
    flips = set(json.load(open(args[3], encoding="utf-8"))) if len(args) > 3 else set()
    by_object = {}
    for key, name in mapping.items():
        obj, _, _ = key.rpartition("#")
        by_object.setdefault(obj, {})[key] = name
    # one mesh per spot surface name, built straight from the panels' world-space polygons
    built = {}
    for obj_name, keys in by_object.items():
        ob = bpy.data.objects.get(obj_name)
        if ob is None:
            print("missing object", obj_name)
            continue
        mw = ob.matrix_world
        m3 = mw.to_3x3()
        nm = m3.inverted_safe().transposed()
        for key, material, idx in panels_of(ob):
            name = keys.get(key)
            if not name:
                continue
            bm = built.setdefault(name, (bmesh.new(), material))[0]
            flip = key in flips
            # each vertex moves off the wall along its panel faces' normals (outwards on every side)
            shift = {}
            for i in idx:
                p = ob.data.polygons[i]
                n = (nm @ p.normal).normalized() * (-1 if flip else 1)
                for v in p.vertices:
                    shift[v] = shift.get(v, Vector()) + n
            verts = {}
            for v, s in shift.items():
                co = mw @ ob.data.vertices[v].co
                verts[v] = bm.verts.new(co + (s.normalized() * OFFSET if s.length else s))
            for i in idx:
                p = ob.data.polygons[i]
                try:
                    ring = [verts[v] for v in p.vertices]
                    # a mirrored SketchUp object (negative scale) reverses its faces' winding once its
                    # points are in world space: reverse back, so the face points where the scan says
                    reverse = flip != (mw.determinant() < 0)
                    bm.faces.new(ring[::-1] if reverse else ring)
                except ValueError:
                    pass  # duplicate face (both sides share vertices): keep one

    # export only the new meshes (deleting the hall's ~20 000 objects one by one takes most of an hour)
    for ob in bpy.context.scene.objects:
        ob.select_set(False)
    mat = bpy.data.materials.get("[0003_DeepPink]") or bpy.data.materials.new("[0003_DeepPink]")
    for name, (bm, _material) in sorted(built.items()):
        me = bpy.data.meshes.new(name)
        bm.to_mesh(me)
        bm.free()
        me.materials.append(mat)
        ob = bpy.data.objects.new(name, me)
        bpy.context.scene.collection.objects.link(ob)
        ob.select_set(True)
        if ob.name != name:  # a hall object already has the name: take it (the site matches by name)
            ob.rename(name, mode="ALWAYS")
    bpy.ops.export_scene.gltf(
        filepath=args[2],
        export_format="GLB",
        use_selection=True,
        export_yup=True,
        export_apply=True,
        export_draco_mesh_compression_enable=True,
        export_materials="EXPORT",
        export_cameras=False,
        export_lights=False,
    )
    print(f"exported {len(built)} spot surfaces -> {args[2]}")
