"""Parts of a hall that Venue Hive's model draws wrong, taken from the venue team's latest .blend.

  blender -b "Hall 1.blend" --python scripts/blender/details.py -- <out.glb>

Today: the loading gates. Venue Hive closes some of them as a plain box; the venue files have the real
gate (open canopy, roller door, louvres). Each gate is one group (an empty named DETAIL_GATE_NN with
its parts under it), in the same absolute site frame as the Venue Hive models. The site removes
whatever of the hall model lies inside a group's box and draws the group instead (VenueModel.tsx).
"""
import sys

import bpy
from mathutils import Vector

OUT = sys.argv[sys.argv.index("--") + 1]
CANOPY = "Smooth, 001 Natural White (9O4LAH)"
ROLLER = "[Metal_Rough]"
# what a gate is made of: canopy, roller door, louvres, their trims, and its plaster side walls
PARTS = {CANOPY, ROLLER, "Aluminium (646XJY)", "DefaultMaterial", "Spatulata, 007 Taj Mahal (QKJQ0K)"}
RADIUS = 6.0


def box(o):
    bb = [o.matrix_world @ Vector(c) for c in o.bound_box]
    return Vector([min(v[i] for v in bb) for i in range(3)]), Vector([max(v[i] for v in bb) for i in range(3)])


# only what is in the scene (SketchUp component definitions sit unplaced at the origin)
layer = bpy.context.view_layer.objects
meshes = [o for o in bpy.data.objects if o.type == "MESH" and o.data.polygons and o.name in layer and abs(o.matrix_world.translation.x) + abs(box(o)[0].x) > 1000]
info = {o: box(o) for o in meshes}
mats = {o: {s.material.name for s in o.material_slots if s.material} for o in meshes}

# a gate = a canopy and a roller door close together, low down
centres = []
for o in meshes:
    if CANOPY not in mats[o]:
        continue
    mn, mx = info[o]
    c = (mn + mx) / 2
    if c.z > 8:
        continue
    near = [p for p in meshes if ROLLER in mats[p] and ((info[p][0] + info[p][1]) / 2 - c).length < 8]
    if near and not any((c - k).length < 8 for k in centres):
        centres.append(c)

groups = []
taken = set()
for i, c in enumerate(sorted(centres, key=lambda v: (v.x, v.y))):
    parts = []
    for o in meshes:
        if o in taken or not mats[o] or not mats[o] <= PARTS:
            continue
        mn, mx = info[o]
        oc = (mn + mx) / 2
        if (Vector((oc.x - c.x, oc.y - c.y))).length < RADIUS and mn.z > -0.5 and mx.z < 6.5 and max(mx - mn) < 10:
            parts.append(o)
    if not parts:
        continue
    taken.update(parts)
    root = bpy.data.objects.new(f"DETAIL_GATE_{i + 1:02d}", None)
    bpy.context.scene.collection.objects.link(root)
    for o in parts:
        mw = o.matrix_world.copy()
        o.parent = root
        o.matrix_world = mw
        for s in o.material_slots:
            if s.material:
                s.material.use_backface_culling = False
    groups.append((root, parts))
    print(root.name, len(parts), "parts at", [round(v, 1) for v in c])

for ob in bpy.context.scene.objects:
    ob.select_set(False)
for root, parts in groups:
    root.select_set(True)
    for o in parts:
        o.select_set(True)
bpy.ops.export_scene.gltf(
    filepath=OUT,
    export_format="GLB",
    use_selection=True,
    export_yup=True,
    export_apply=True,
    export_draco_mesh_compression_enable=True,
    export_materials="EXPORT",
    export_cameras=False,
    export_lights=False,
)
print(f"exported {len(groups)} gates -> {OUT}")
