"""
Place sellable ad spots in an optimized hall GLB (fast BVH ray casts) + columns/façade from features.py.

  blender -b --factory-startup --python spots.py -- <hall.glb> <stats.json> <features.json> <hallId> <prefix> <out.json>

Works in Blender's Z-up space of the imported GLB; output is website space (x, y=up, z) = (bx, bz, -by).
"""
import bpy, json, math, random, sys
from mathutils import Vector
from mathutils.bvhtree import BVHTree

argv = sys.argv[sys.argv.index("--") + 1:]
GLB, STATS, FEATURES, HALL_ID, PREFIX, OUT = argv
stats = json.load(open(STATS))
features = json.load(open(FEATURES))
SX, SY, SZ = stats["size_m"]
random.seed(7)

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=GLB)
deps = bpy.context.evaluated_depsgraph_get()
verts, polys = [], []
for o in bpy.context.scene.objects:
    if o.type != "MESH":
        continue
    me = o.evaluated_get(deps).to_mesh()
    base = len(verts)
    mw = o.matrix_world
    verts.extend(mw @ v.co for v in me.vertices)
    polys.extend([base + i for i in p.vertices] for p in me.polygons)
    o.evaluated_get(deps).to_mesh_clear()
TREE = BVHTree.FromPolygons(verts, polys, epsilon=0.0)
print("[spots] bvh", len(polys), "faces")

UP, DOWN = Vector((0, 0, 1)), Vector((0, 0, -1))


def cast(o, d, dist=400.0):
    loc, nrm, _i, _d = TREE.ray_cast(o, d, dist)
    return (loc, nrm) if loc is not None else None


def from_web(w):
    return Vector((w[0], -w[2], w[1]))


def to_web(p):
    return [round(p.x, 2), round(p.z, 2), round(-p.y, 2)]


def yaw_of(n):
    return round(math.atan2(n.x, -n.y), 4)


# ---------- 1. interior floor samples ----------
STEP = 5.0
interior = []
x = -SX / 2 + STEP / 2
while x < SX / 2:
    y = -SY / 2 + STEP / 2
    while y < SY / 2:
        f = cast(Vector((x, y, 3.0)), DOWN, 6)
        if f and f[1].z > 0.8 and abs(f[0].z) < 1.5:
            c = cast(f[0] + Vector((0, 0, 0.05)), UP, 40)
            if c and c[0].z - f[0].z > 4.0:
                interior.append((f[0].copy(), c[0].z - f[0].z))
        y += STEP
    x += STEP
print("[spots] interior samples", len(interior))

cx = sum(p.x for p, _ in interior) / len(interior)
cy = sum(p.y for p, _ in interior) / len(interior)
sxx = sum((p.x - cx) ** 2 for p, _ in interior)
syy = sum((p.y - cy) ** 2 for p, _ in interior)
sxy = sum((p.x - cx) * (p.y - cy) for p, _ in interior)
ang = 0.5 * math.atan2(2 * sxy, sxx - syy)
AXIS = Vector((math.cos(ang), math.sin(ang), 0))
SPAN = max(abs((q - Vector((cx, cy, q.z))).dot(AXIS)) for q, _ in interior) or 1
DIRS = [Vector((math.cos(a), math.sin(a), 0)) for a in [i * math.pi / 8 for i in range(16)]]


def clearance(p, h=2.0):
    o = p + Vector((0, 0, h))
    best = 120.0
    for d in DIRS:
        hit = cast(o, d, 120)
        if hit:
            best = min(best, (hit[0] - o).length)
    return best


def zone_of(p):
    r = (p - Vector((cx, cy, p.z))).dot(AXIS) / SPAN
    return "Hall end A" if r < -0.4 else "Hall end B" if r > 0.4 else "Hall centre"


spots, used = [], []


def far_from_used(p, dmin):
    return all((p - q).length >= dmin for q in used)


CODES = {"led": "LED", "banner": "BANNER", "poster": "POSTER", "hanging": "HANG", "floor": "FLOOR", "column": "COLUMN"}


def count(t):
    return sum(1 for s in spots if s["typeId"] == t)


def add(type_id, label, zone, placement, w, h, pos, yaw, footfall):
    n = count(type_id) + 1
    spots.append({
        "id": f"{PREFIX}_{CODES[type_id]}_{n:02d}", "hallId": HALL_ID, "typeId": type_id,
        "label": f"{label} {n}", "zone": zone, "placement": placement, "width": w, "height": h,
        "position": to_web(pos), "rotationY": yaw, "footfall": footfall, "status": "available",
    })
    used.append(pos.copy())


# ---------- 2. walls with long sightlines → LED + wall banners ----------
wall_hits = []
for p, _ch in random.sample(interior, min(500, len(interior))):
    for d in DIRS:
        o = p + Vector((0, 0, 4.5))
        hit = cast(o, d, 160)
        if not hit:
            continue
        loc, nrm = hit
        dist = (loc - o).length
        if dist < 18 or abs(nrm.z) > 0.2:
            continue
        side = Vector((-nrm.y, nrm.x, 0)).normalized()
        ok = True
        for off in [Vector((0, 0, 2.5)), Vector((0, 0, -2.5)), side * 4, -side * 4]:
            h2 = cast(o + off, d, dist + 1.5)
            if not h2 or abs((h2[0] - o - off).length - dist) > 0.6:
                ok = False
                break
        if ok:
            n = Vector((nrm.x, nrm.y, 0)).normalized()
            if n.dot(d) > 0:
                n = -n
            # anything (bracing, rails) between the viewer and the screen area?
            side = Vector((-n.y, n.x, 0))
            nearest = dist
            for sx in (-4, 0, 4):
                for sz in (-2, 0, 2):
                    tgt = Vector((loc.x, loc.y, p.z + 4.8 + sz)) + side * sx
                    dv = tgt - o
                    h3 = cast(o, dv.normalized(), dv.length + 0.5)
                    if h3:
                        nearest = min(nearest, (h3[0] - o).dot(d))
            gap = dist - nearest
            if gap > 1.5:
                continue  # something big in front of the wall — not a clean ad surface
            front = loc + n * (gap + 0.08)
            wall_hits.append((dist, front, n, p.z))
wall_hits.sort(key=lambda w: -w[0])
print("[spots] wall candidates", len(wall_hits))

for dist, loc, n, fz in wall_hits:
    if count("led") >= 3:
        break
    centre = Vector((loc.x, loc.y, fz + 4.8))
    if far_from_used(centre, 35):
        add("led", "LED Wall", zone_of(centre), "wall", 9, 5, centre, yaw_of(n), "Very high")
for dist, loc, n, fz in wall_hits:
    if count("banner") >= 4:
        break
    centre = Vector((loc.x, loc.y, fz + 4.2))
    if far_from_used(centre, 22):
        add("banner", "Wall Banner", zone_of(centre), "wall", 6, 3, centre, yaw_of(n), "High")

# ---------- 3. hanging banners over open floor ----------
open_pts = sorted(((clearance(p), p, ch) for p, ch in random.sample(interior, min(300, len(interior)))), key=lambda t: -t[0])
for clr, p, ch in open_pts:
    if count("hanging") >= 4:
        break
    if ch < 7.5 or clr < 6:
        continue
    centre = Vector((p.x, p.y, p.z + min(ch - 2.8, 9.5)))
    if far_from_used(centre, 28):
        add("hanging", "Hanging Banner", zone_of(centre), "hanging", 4, 5, centre, yaw_of(AXIS), "Very high")

# ---------- 4. column wraps ----------
cols = features["columns"][:]
random.shuffle(cols)
for col in cols:
    if count("column") >= 5:
        break
    base = from_web(col["base"])
    w = max(col["width"], 0.8)
    face = Vector((cx - base.x, cy - base.y, 0))
    if face.length < 1e-3:
        continue
    face.normalize()
    h = max(min(col["height"], 3.2), 1.8)
    mid_z = base.z + h / 2 + 0.05
    # find the column's real surface: shoot back at it from 3 m out on the open-floor side
    outside = Vector((base.x, base.y, mid_z)) + face * 3.0
    hit = cast(outside, -face, 3.5)
    if not hit or (hit[0] - outside).length < 1.0:
        continue  # nothing there, or something else is right in front of it
    # lie flat on the face we actually hit (columns are often rotated vs. the hall)
    n = Vector((hit[1].x, hit[1].y, 0))
    if n.length < 0.5:
        continue
    n.normalize()
    if n.dot(face) < 0.3:
        continue
    # needs open floor in front (visible to visitors, and room for the camera)
    if any(cast(hit[0] + n * 0.1 + Vector((0, 0, dz)), n, 7.0) for dz in (-0.8, 0.0, 0.8)):
        continue
    # centre the wrap on that face: probe sideways to find the face's edges
    side = Vector((-n.y, n.x, 0))
    probe_from = hit[0] + n * 0.5
    edges = []
    for sgn in (1, -1):
        e = 0.0
        while e < 1.5:
            p2 = cast(probe_from + side * sgn * (e + 0.05), -n, 0.8)
            if not p2 or abs((p2[0] - hit[0]).dot(n)) > 0.05:
                break
            e += 0.05
        edges.append(e)
    face_w = edges[0] + edges[1]
    if face_w < 0.4:
        continue
    centre = hit[0] + side * (edges[0] - edges[1]) / 2
    pos = centre + n * 0.04
    if far_from_used(pos, 18):
        add("column", "Column Wrap", zone_of(pos), "wall", round(face_w, 2), round(h, 2), pos, yaw_of(n), "High")

# ---------- 5. floor graphics + poster stands ----------
central = sorted(interior, key=lambda t: (t[0] - Vector((cx, cy, t[0].z))).length)
for p, _ch in central:
    if count("floor") >= 2:
        break
    if clearance(p, 0.5) > 5 and far_from_used(p, 25):
        add("floor", "Floor Graphic", zone_of(p), "floor", 4, 4, p + Vector((0, 0, 0.03)), 0.0, "Very high")
for clr, p, _ch in open_pts[len(open_pts) // 3:]:
    if count("poster") >= 3:
        break
    if clr > 3 and far_from_used(p, 20):
        add("poster", "Poster Stand", zone_of(p), "stand", 1.2, 1.8, p, yaw_of(-AXIS), "High")

# ---------- 6. façade panels ----------
for fp in features["facade"]:
    if sum(1 for s in spots if s["zone"] == "Façade") >= 4:
        break
    c = from_web(fp["centre"])
    nrm = Vector((fp["normal"][0], -fp["normal"][2], 0)).normalized()
    if nrm.dot(Vector((c.x - cx, c.y - cy, 0))) < 0:
        nrm = -nrm
    pos = c + nrm * (fp["thick"] / 2 + 0.05)
    if far_from_used(pos, 12):
        add("banner", "Façade Banner", "Façade", "wall", fp["width"], fp["height"], pos, yaw_of(nrm), "Very high")

# ---------- walk start + explore view ----------
def depth_score(p):
    """Sum of how far you can see in every direction at eye height (rays that escape count 0)."""
    o = p + Vector((0, 0, 1.7))
    total = 0.0
    for d in DIRS:
        h = cast(o, d, 300)
        if not h:
            return 0.0  # a view escapes the building → this point is outside / in a doorway
        total += (h[0] - o).length
    # must also have a roof above (not an open-air courtyard)
    return total if cast(o, UP, 40) else 0.0


# start where the views are deepest (the main hall floor, not a lobby or a corner)
cands = random.sample(interior, min(220, len(interior)))
start_p = max(cands, key=lambda t: depth_score(t[0]))[0]
look = AXIS if (start_p - Vector((cx, cy, start_p.z))).dot(AXIS) < 0 else -AXIS
centre = Vector((cx, cy, 0))
diag = math.hypot(SX, SY)
cam = centre - look * diag * 0.35 + Vector((0, 0, max(SZ * 3, diag * 0.33)))
result = {
    "hallId": HALL_ID,
    "spots": spots,
    "walkStart": [round(start_p.x, 2), round(-start_p.y, 2), round(math.atan2(-look.x, look.y), 4)],
    "explore": {"camera": to_web(cam), "target": to_web(centre)},
    "size": [SX, SZ, SY],
}
json.dump(result, open(OUT, "w"), indent=1)
print("[spots] wrote", len(spots), {t: count(t) for t in CODES})
