"""
Find cinematic camera routes in an optimized hall GLB (website coordinates out).

  blender -b --factory-startup --python routes.py -- <hall.glb> <spots.json> <out.json>

glide: a long clear eye-level line through the main hall, starting from the walk start.
"""
import bpy, json, math, sys
from mathutils import Vector
from mathutils.bvhtree import BVHTree

argv = sys.argv[sys.argv.index("--") + 1:]
GLB, SPOTS, OUT = argv
spots = json.load(open(SPOTS))

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=GLB)
deps = bpy.context.evaluated_depsgraph_get()
verts, polys = [], []
for o in bpy.context.scene.objects:
    if o.type != "MESH":
        continue
    me = o.evaluated_get(deps).to_mesh()
    b = len(verts)
    verts.extend(o.matrix_world @ v.co for v in me.vertices)
    polys.extend([b + i for i in p.vertices] for p in me.polygons)
TREE = BVHTree.FromPolygons(verts, polys)


def cast(o, d, far):
    loc, _n, _i, dist = TREE.ray_cast(o, d, far)
    return dist if loc is not None else None


def web(v):
    return [round(v.x, 2), round(v.z, 2), round(-v.y, 2)]


# walk start (web x, z) → blender (x, -z)
wx, wz, _yaw = spots["walkStart"]
# real floor height under the start (halls can have raised / sunken floors)
floor = 0.0
for top in (3.0, 6.0, 10.0):
    dd = cast(Vector((wx, -wz, top)), Vector((0, 0, -1)), top + 5)
    if dd is not None:
        floor = top - dd
        break
print("[routes] floor at", round(floor, 2))
best = None
for i in range(72):
    a = i / 72 * math.tau
    d = Vector((math.cos(a), math.sin(a), 0))
    # clearance of a 2 m wide corridor at three heights
    lens = []
    for side in (-0.6, 0.0, 0.6):
        for h in (1.0, 1.8, 2.4):
            o = Vector((wx, -wz, floor + h)) + Vector((-d.y, d.x, 0)) * side
            hit = cast(o, d, 400)
            lens.append(hit if hit is not None else 0.0)  # escaping rays = outside, not useful
    length = min(lens)
    if best is None or length > best[0]:
        best = (length, d)
length, d = best
travel = max(12.0, min(length - 10.0, 70.0))
start = Vector((wx, -wz, floor + 1.8))
end = start + d * travel
result = {
    "glide": {"from": web(start), "to": web(end + Vector((0, 0, 0.6))), "clear_m": round(length, 1)},
}
json.dump(result, open(OUT, "w"), indent=1)
print("[routes]", result)
