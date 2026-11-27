"""
Export the parts of the user's Blender hall that the Venue Hive model does NOT have, in the same
absolute site frame as the Venue Hive GLBs (so both load with one shared anchor).
Placeholder colours that Venue Hive replaced with real branding are left out.

  blender -b --factory-startup --python supplement.py -- <our hall.glb> <our stats.json> <vh hall.glb> <out.glb>
"""
import bmesh, bpy, json, sys
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

OURS, STATS, VH, OUT = sys.argv[sys.argv.index("--") + 1:]
st = json.load(open(STATS))
off = Vector(st["source_offset"])
TOL = 0.6
PLACEHOLDER = ("0098_DodgerBlue", "0003_DeepPink")
bpy.ops.wm.read_factory_settings(use_empty=True)


def load(path):
    before = set(bpy.context.scene.objects)
    bpy.ops.import_scene.gltf(filepath=path)
    return [o for o in bpy.context.scene.objects if o not in before]


vh = load(VH)
deps = bpy.context.evaluated_depsgraph_get()
verts, polys = [], []
for o in vh:
    if o.type != "MESH":
        continue
    me = o.evaluated_get(deps).to_mesh()
    b = len(verts)
    verts.extend(o.matrix_world @ v.co for v in me.vertices)
    polys.extend([b + i for i in p.vertices] for p in me.polygons)
T = BVHTree.FromPolygons(verts, polys)
bpy.data.batch_remove(vh)

ours = [o for o in load(OURS) if o.type == "MESH"]
kept_area = 0.0
keep_objs = []
for o in ours:
    me = o.data
    mw = Matrix.Translation(off) @ o.matrix_world
    bm = bmesh.new()
    bm.from_mesh(me)
    drop = []
    for f in bm.faces:
        mat = me.materials[f.material_index].name if f.material_index < len(me.materials) and me.materials[f.material_index] else ""
        if any(p in mat for p in PLACEHOLDER):
            drop.append(f)
            continue
        c = mw @ f.calc_center_median()
        loc, _n, _i, dist = T.find_nearest(c, TOL * 4)
        if loc is not None and dist <= TOL:
            drop.append(f)  # Venue Hive already has this surface
    bmesh.ops.delete(bm, geom=drop, context="FACES")
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context="VERTS")
    if not bm.faces:
        bm.free()
        continue
    kept_area += sum(f.calc_area() for f in bm.faces)
    bm.to_mesh(me)
    bm.free()
    me.transform(mw)
    o.matrix_world = Matrix.Identity(4)
    o.parent = None
    # roof/ceiling layers stay hideable in the cutaway view (same rule as the website)
    o.name = ("ROOF_supp_" if o.name.startswith("ROOF") else "SUPP_") + o.name
    keep_objs.append(o)
bpy.data.batch_remove([o for o in bpy.context.scene.objects if o not in keep_objs])
print(f"[supp] kept {len(keep_objs)} parts, {kept_area:.0f} m2")
bpy.ops.export_scene.gltf(
    filepath=OUT, export_format="GLB", export_yup=True, export_apply=True,
    export_draco_mesh_compression_enable=True, export_draco_mesh_compression_level=6,
    export_draco_position_quantization=16, export_image_format="JPEG", export_jpeg_quality=85,
    export_cameras=False, export_lights=False,
)
import os
print("[supp] wrote", OUT, round(os.path.getsize(OUT) / 1e6, 1), "MB")
