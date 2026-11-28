"""
Swap a Venue Hive hall's OUTSIDE for a newer Venue Hive model, keeping the current inside.

Used for Hall 1: Venue Hive re-cut the outdoor signage (Hall_1_signage_v2.glb: H1-OUT-* spots,
new gates, facade screen frames, glass bays) while Sela keeps the earlier interior and its spots.

  blender -b --factory-startup --python merge_exterior.py -- <current.glb> <newer.glb> <out.glb>

From the current model: everything except its exterior shell and its old outdoor ad surfaces.
From the newer model: its exterior shell, facade parts (H1_*, except the indoor hanging frames)
and every outdoor spot surface (H1-OUT-*). Both models use the same absolute site frame.
"""
import bpy, re, sys

CUR, NEW, OUT = sys.argv[sys.argv.index("--") + 1:]
EXTERIOR = re.compile(r"^exterior[ _]", re.I)
OLD_OUTDOOR_ADS = re.compile(r"^outdoor\b", re.I)
NEW_FACADE = re.compile(r"^H1_(?!hanging_)", re.I)
NEW_OUTDOOR_SPOT = re.compile(r"^H\d[A-Z]*-OUT-", re.I)
# a few indoor surfaces Venue Hive re-cut too (docs/research/venuehive/spots-hall1-indoor-v2.json):
# the Majlis box by the left entrance — one old L-shaped poster became two wall-branding spots
SWAP_OUT_CURRENT = {"indoor left_enterance_Poster_6"}
SWAP_IN_NEW = {"H1AMJ-IN-H1A-WB-01", "H1AMJ-IN-H1C-WB-02"}

bpy.ops.wm.read_factory_settings(use_empty=True)


def load(path):
    before = set(bpy.context.scene.objects)
    bpy.ops.import_scene.gltf(filepath=path)
    return [o for o in bpy.context.scene.objects if o not in before]


def top(o):
    while o.parent:
        o = o.parent
    return o


def box(objs):
    import mathutils
    pts = [o.matrix_world @ mathutils.Vector(c) for o in objs if o.type == "MESH" for c in o.bound_box]
    if not pts:
        return None
    return [round(min(p[i] for p in pts), 1) for i in range(3)] + [round(max(p[i] for p in pts), 1) for i in range(3)]


cur = load(CUR)
new = load(NEW)

# sanity: the two models must sit in the same place (compare their exterior walls)
cw = [o for o in cur if o.name.lower().startswith("exterior_wall") or (o.parent and o.parent.name.lower().startswith("exterior_wall"))]
nw = [o for o in new if o.name.lower().startswith("exterior_wall") or (o.parent and o.parent.name.lower().startswith("exterior_wall"))]
print("[merge] current Exterior_Wall box", box(cw))
print("[merge] newer   Exterior_Wall box", box(nw))

drop = []
for o in cur:
    t = top(o).name
    if EXTERIOR.match(t) or OLD_OUTDOOR_ADS.match(t) or t in SWAP_OUT_CURRENT:
        drop.append(o)
kept_new = 0
for o in new:
    t = top(o).name
    if EXTERIOR.match(t) or NEW_FACADE.match(t) or NEW_OUTDOOR_SPOT.match(t) or t in SWAP_IN_NEW:
        kept_new += 1
        continue
    drop.append(o)
names_dropped_cur = sorted({top(o).name for o in drop if o in cur})
bpy.data.batch_remove(drop)
print(f"[merge] dropped from current: {names_dropped_cur}")
print(f"[merge] kept {kept_new} objects from the newer model;",
      "outdoor spots:", sorted(o.name for o in bpy.context.scene.objects if NEW_OUTDOOR_SPOT.match(o.name)))

bpy.ops.export_scene.gltf(
    filepath=OUT, export_format="GLB", export_yup=True, export_apply=True,
    export_draco_mesh_compression_enable=True, export_draco_mesh_compression_level=6,
    export_draco_position_quantization=16, export_image_format="JPEG", export_jpeg_quality=85,
    export_cameras=False, export_lights=False,
)
import os
print("[merge] wrote", OUT, round(os.path.getsize(OUT) / 1e6, 1), "MB")
