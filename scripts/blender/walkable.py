"""
Can a visitor walk from Hall 1 to Hall 2 and Hall 3?  Grid flood-fill over the combined site.

  blender -b --factory-startup --python walkable.py -- <dir with hallN.glb + hallN-stats.json + hallN-spots.json> <out dir>
"""
import bpy, json, math, os, sys
from collections import deque
from mathutils import Vector
from mathutils.bvhtree import BVHTree

argv = sys.argv[sys.argv.index("--") + 1:]
SRC, OUT = argv
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene

offs = {h: json.load(open(os.path.join(SRC, f"{h}-stats.json")))["source_offset"] for h in ("hall1", "hall2", "hall3")}
base = offs["hall1"]
verts, polys = [], []
for h, off in offs.items():
    before = set(scene.objects)
    bpy.ops.import_scene.gltf(filepath=os.path.join(SRC, f"{h}.glb"))
    shift = Vector((off[0] - base[0], off[1] - base[1], off[2] - base[2]))
    deps = bpy.context.evaluated_depsgraph_get()
    for o in scene.objects:
        if o in before or o.type != "MESH" or o.name.startswith("ROOF"):
            continue
        me = o.evaluated_get(deps).to_mesh()
        b = len(verts)
        verts.extend(o.matrix_world @ v.co + shift for v in me.vertices)
        polys.extend([b + i for i in p.vertices] for p in me.polygons)
# outdoor ground at site level (what the website draws)
mnx = min(v.x for v in verts); mxx = max(v.x for v in verts)
mny = min(v.y for v in verts); mxy = max(v.y for v in verts)
b = len(verts)
verts += [Vector((mnx - 60, mny - 60, -0.03)), Vector((mxx + 60, mny - 60, -0.03)), Vector((mxx + 60, mxy + 60, -0.03)), Vector((mnx - 60, mxy + 60, -0.03))]
polys.append([b, b + 1, b + 2, b + 3])
T = BVHTree.FromPolygons(verts, polys)
print("[walk] faces", len(polys))

STEP = 2.0
DOWN = Vector((0, 0, -1))
DIRS8 = [Vector((math.cos(a), math.sin(a), 0)) for a in [i * math.pi / 4 for i in range(8)]]


def floor_at(x, y, top=4.0):
    loc, *_ = T.ray_cast(Vector((x, y, top)), DOWN, top + 3)
    return loc.z if loc is not None else None


def clear(p):
    for h in (0.5, 1.3):
        o = p + Vector((0, 0, h))
        for d in DIRS8:
            if T.ray_cast(o, d, 0.45)[0] is not None:
                return False
    # head room
    return T.ray_cast(p + Vector((0, 0, 0.3)), Vector((0, 0, 1)), 1.8)[0] is None


nx = int((mxx - mnx + 120) / STEP); ny = int((mxy - mny + 120) / STEP)
x0, y0 = mnx - 60, mny - 60
cells = {}
for i in range(nx):
    for j in range(ny):
        x, y = x0 + i * STEP, y0 + j * STEP
        z = floor_at(x, y)
        if z is None or z > 2.5:
            continue
        p = Vector((x, y, z))
        if clear(p):
            cells[(i, j)] = z
print("[walk] walkable cells", len(cells))


def link(a, b):
    za, zb = cells[a], cells[b]
    if abs(za - zb) > 0.6:
        return False
    pa = Vector((x0 + a[0] * STEP, y0 + a[1] * STEP, za))
    pb = Vector((x0 + b[0] * STEP, y0 + b[1] * STEP, zb))
    d = (pb - pa); d.z = 0
    for h in (0.5, 1.3):
        if T.ray_cast(pa + Vector((0, 0, h)), d.normalized(), d.length)[0] is not None:
            return False
    return True


def cell_of(wx, wz):
    # website coords (x, -north) → blender (x, y)
    x, y = wx, -wz
    return (round((x - x0) / STEP), round((y - y0) / STEP))


def nearest_cell(c):
    best = None
    for k in cells:
        d = (k[0] - c[0]) ** 2 + (k[1] - c[1]) ** 2
        if best is None or d < best[0]:
            best = (d, k)
    return best[1]


def site_web(h, p):
    o = offs[h]
    return (p[0] + (o[0] - base[0]), p[1] - (o[1] - base[1]))  # (x, z) in website coords, z = -north


starts = {}
for h in ("hall1", "hall2", "hall3"):
    ws = json.load(open(os.path.join(SRC, f"{h}-spots.json")))["walkStart"]
    wx, wz = site_web(h, (ws[0], ws[1]))
    starts[h] = nearest_cell(cell_of(wx, wz))

seen = {starts["hall1"]}
q = deque([starts["hall1"]])
while q:
    c = q.popleft()
    for di, dj in ((1, 0), (-1, 0), (0, 1), (0, -1)):
        n = (c[0] + di, c[1] + dj)
        if n in cells and n not in seen and link(c, n):
            seen.add(n)
            q.append(n)
res = {h: (starts[h] in seen) for h in starts}
print("[walk] reachable from Hall 1:", res, "region size", len(seen))

# ---------- door portals between halls ----------
def flood(start):
    reg = {start}
    dq = deque([start])
    while dq:
        c = dq.popleft()
        for di, dj in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            n = (c[0] + di, c[1] + dj)
            if n in cells and n not in reg and link(c, n):
                reg.add(n)
                dq.append(n)
    return reg


regions = {h: flood(starts[h]) for h in starts}
outside = flood(min(cells, key=lambda c: c[0] + c[1]))  # a far corner of the site
print("[walk] regions", {h: len(r) for h, r in regions.items()}, "outside", len(outside))


def to_web(c):
    x, y = x0 + c[0] * STEP, y0 + c[1] * STEP
    return [round(x, 2), round(cells[c], 2), round(-y, 2)]


def exits(region):
    """Inside cells within 4 m of an outside cell (through a wall), with that outside cell."""
    out_list = []
    for c in region:
        best = None
        for di in range(-2, 3):
            for dj in range(-2, 3):
                n = (c[0] + di, c[1] + dj)
                if n in outside:
                    d = di * di + dj * dj
                    if best is None or d < best[0]:
                        best = (d, n)
        if best:
            out_list.append((c, best[1]))
    return out_list


def clear_line(a, b):
    pa = Vector((x0 + a[0] * STEP, y0 + a[1] * STEP, 1.3))
    pb = Vector((x0 + b[0] * STEP, y0 + b[1] * STEP, 1.3))
    d = pb - pa
    return T.ray_cast(pa, d.normalized(), d.length)[0] is None


ex = {h: exits(r) for h, r in regions.items()}
doors = []
for a, b in (("hall1", "hall2"), ("hall1", "hall3"), ("hall2", "hall3")):
    best = None
    # sample to keep it fast
    A = ex[a][:: max(1, len(ex[a]) // 600)]
    B = ex[b][:: max(1, len(ex[b]) // 600)]
    for ia, oa in A:
        for ib, ob in B:
            d = (oa[0] - ob[0]) ** 2 + (oa[1] - ob[1]) ** 2
            if best is None or d < best[0]:
                if clear_line(oa, ob):
                    best = (d, ia, oa, ib, ob)
    if best:
        _, ia, oa, ib, ob = best
        doors.append({"from": a, "to": b, "inside_from": to_web(ia), "outside_from": to_web(oa),
                      "outside_to": to_web(ob), "inside_to": to_web(ib), "outdoor_m": round(math.sqrt(best[0]) * STEP, 1)})
print("[walk] doors", json.dumps(doors))
json.dump(doors, open(os.path.join(OUT, "doors.json"), "w"), indent=1)

# picture (PPM): dark = blocked, grey = walkable, cyan = reachable from Hall 1, red = hall start points
px = bytearray()
for j in reversed(range(ny)):
    for i in range(nx):
        c = (i, j)
        if c in (starts["hall1"], starts["hall2"], starts["hall3"]):
            px += bytes((255, 40, 40))
        elif c in seen:
            px += bytes((40, 210, 240))
        elif c in cells:
            px += bytes((150, 150, 150))
        else:
            px += bytes((25, 25, 30))
with open(os.path.join(OUT, "walkable.ppm"), "wb") as f:
    f.write(f"P6 {nx} {ny} 255\n".encode() + bytes(px))
json.dump({"reachable": res, "region": len(seen), "cells": len(cells)}, open(os.path.join(OUT, "walkable.json"), "w"))
