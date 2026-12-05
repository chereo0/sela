"""The venue's roads and hard ground from the master site model (road.blend), for the site.

  blender -b road.blend --python scripts/blender/roads.py -- <out.glb> cx cy half

Takes every face of the road materials whose centre lies within `half` metres of (cx, cy) (the file's
own coordinates: the same absolute site frame as the Venue Hive models) and builds one mesh per
material. Texture coordinates come from the face's real position (metres / TILE), so the texture
keeps its true size everywhere instead of being dragged across kilometre-long faces.
"""
import sys

import bmesh
import bpy
from mathutils import Vector

a = sys.argv[sys.argv.index("--") + 1:]
OUT = a[0]
cx, cy, half = map(float, a[1:4])
x0, y0, x1, y1 = cx - half, cy - half, cx + half, cy + half

# material in road.blend -> (mesh name on the site, metres one texture repeat covers)
ROADS = {
    "Exposed Aggregate (92ITYU)": ("ROAD_Exposed_Aggregate", 2.5),
    "Polished Concrete (6GLVX8)": ("ROAD_Polished_Concrete", 4.0),
}

layer = bpy.context.view_layer.objects
built = {m: bmesh.new() for m in ROADS}
uv_layers = {m: built[m].loops.layers.uv.new("UVMap") for m in ROADS}
count = {m: 0 for m in ROADS}
for o in bpy.data.objects:
    if o.type != "MESH" or o.name not in layer or not o.data.polygons:
        continue
    slots = [s.material.name if s.material else None for s in o.material_slots]
    use = {i: n for i, n in enumerate(slots) if n in ROADS}
    if not use:
        continue
    mw = o.matrix_world
    bb = [mw @ Vector(c) for c in o.bound_box]
    if max(v.x for v in bb) < x0 or min(v.x for v in bb) > x1 or max(v.y for v in bb) < y0 or min(v.y for v in bb) > y1:
        continue
    flip = mw.determinant() < 0
    me = o.data
    for p in me.polygons:
        name = use.get(p.material_index)
        if not name:
            continue
        c = mw @ p.center
        if not (x0 <= c.x <= x1 and y0 <= c.y <= y1):
            continue
        bm = built[name]
        tile = ROADS[name][1]
        vs = [bm.verts.new(mw @ me.vertices[i].co) for i in p.vertices]
        if flip:
            vs.reverse()
        try:
            f = bm.faces.new(vs)
        except ValueError:
            continue
        for loop in f.loops:
            co = loop.vert.co
            loop[uv_layers[name]].uv = (co.x / tile, co.y / tile)
        count[name] += 1

for ob in bpy.context.scene.objects:
    ob.select_set(False)
for mat_name, bm in built.items():
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=0.001)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    # ground faces point up
    for f in bm.faces:
        if f.normal.z < 0:
            f.normal_flip()
    me = bpy.data.meshes.new(ROADS[mat_name][0])
    bm.to_mesh(me)
    bm.free()
    mat = bpy.data.materials[mat_name]
    mat.use_backface_culling = False
    me.materials.append(mat)
    ob = bpy.data.objects.new(ROADS[mat_name][0], me)
    bpy.context.scene.collection.objects.link(ob)
    ob.select_set(True)
    print(ROADS[mat_name][0], count[mat_name], "faces")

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
print("exported", OUT)
