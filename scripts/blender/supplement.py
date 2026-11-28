"""
Export the parts of the user's Blender hall that the Venue Hive model does NOT have, in the same
absolute site frame as the Venue Hive GLBs (so both load with one shared anchor).

Placeholder colours mark branding walls. Where Venue Hive put its own branding / wall there, ours is
left out. Where Venue Hive has only glass (or nothing), the wall is kept as plain white cladding,
so the façade stays closed like the design instead of showing straight into the hall. Each big
wall of it is exported as its own mesh (<HALL>_SUPP_BRANDING_NN) and listed in
scripts/halls/<hall>-supplement-spots.json, which build-venue.mjs turns into branding ad spots.

  blender -b --factory-startup --python supplement.py -- <our hall.glb> <our stats.json> <vh hall.glb> <out.glb>
"""
import bmesh, bpy, json, os, re, sys
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

OURS, STATS, VH, OUT = sys.argv[sys.argv.index("--") + 1:]
st = json.load(open(STATS))
off = Vector(st["source_offset"])
TOL = 0.6
PINK, BLUE = "0003_DeepPink", "0098_DodgerBlue"
# how far either side of a placeholder panel to look for Venue Hive's own surface
PROBE = 0.7
bpy.ops.wm.read_factory_settings(use_empty=True)


def load(path):
    before = set(bpy.context.scene.objects)
    bpy.ops.import_scene.gltf(filepath=path)
    return [o for o in bpy.context.scene.objects if o not in before]


def is_glass(obj, mat):
    n = f"{obj.name} {mat.name if mat else ''}".lower()
    if "glass" in n and not any(k in n for k in ("poster", "screen", "banner")):
        return True
    if mat and mat.node_tree:
        b = mat.node_tree.nodes.get("Principled BSDF")
        if b and (b.inputs["Alpha"].default_value < 0.9 or b.inputs["Transmission Weight"].default_value > 0.5):
            return True
    return False


vh = load(VH)
deps = bpy.context.evaluated_depsgraph_get()
# Venue Hive objects that can stand in for one of our branding walls (not columns, fittings or gates)
BRANDED = ("wall", "poster", "screen", "banner", "brand")
verts, polys, branded, gate = [], [], [], []
for o in vh:
    if o.type != "MESH":
        continue
    me = o.evaluated_get(deps).to_mesh()
    b = len(verts)
    verts.extend(o.matrix_world @ v.co for v in me.vertices)
    names, p = [], o
    while p:
        names.append(p.name)
        p = p.parent
    names = " ".join(names).lower()
    for p in me.polygons:
        polys.append([b + i for i in p.vertices])
        m = me.materials[p.material_index] if p.material_index < len(me.materials) else None
        # a Venue Hive spot surface (H1-OUT-CRP-GB-01, H3A-IN-…) always counts, glass branding included
        spot = re.search(r"(^|\s)h\d[a-z]*-(out|in)-", names) is not None
        branded.append(spot or (not is_glass(o, m) and any(k in names for k in BRANDED)))
        gate.append("gate" in names)
T = BVHTree.FromPolygons(verts, polys)
SOLID = BVHTree.FromPolygons(verts, [p for p, k in zip(polys, branded) if k])
# entrance gates (the "A" frames): an empty gate standing in front of one of our branding walls
# gets a poster panel in its opening, like Venue Hive's own gates
GATES = BVHTree.FromPolygons(verts, [p for p, g in zip(polys, gate) if g])
bpy.data.batch_remove(vh)


def vh_solid_at(c, n):
    """Does Venue Hive have an opaque wall right at this panel (in front, behind or coplanar)?
    Only surfaces parallel to the panel count, so fins, frames and slanted sun louvres don't."""
    for d in (n, -n):
        hit, hn, _i, _d = SOLID.ray_cast(c - d * PROBE, d, 2 * PROBE)
        if hit is not None and abs(hn.dot(n)) > 0.97:
            return True
    return False


cladding = bpy.data.materials.new("SUPP_Cladding")
cladding.use_nodes = True
bsdf = cladding.node_tree.nodes["Principled BSDF"]
bsdf.inputs["Base Color"].default_value = (0.86, 0.87, 0.88, 1)
bsdf.inputs["Roughness"].default_value = 0.6
# one-sided, like the source panels (thin boxes: pink on one face only) — exported as doubleSided=false
cladding.use_backface_culling = True

ours = [o for o in load(OURS) if o.type == "MESH"]
kept_area = clad_area = 0.0
keep_objs = []
# cladding goes into its own clean mesh: the source panels are thin boxes whose smooth / custom
# normals would shade each flat panel with a diagonal light-dark split
clad_verts, clad_faces = [], []
for o in ours:
    me = o.data
    mw = Matrix.Translation(off) @ o.matrix_world
    rot = mw.to_3x3()
    bm = bmesh.new()
    bm.from_mesh(me)
    drop = []
    for f in bm.faces:
        mat = me.materials[f.material_index].name if f.material_index < len(me.materials) and me.materials[f.material_index] else ""
        c = mw @ f.calc_center_median()
        if BLUE in mat:
            drop.append(f)  # blue marks screens / arch panels: Venue Hive has its own
            continue
        if PINK in mat:
            if vh_solid_at(c, (rot @ f.normal).normalized()):
                drop.append(f)  # Venue Hive branded this wall
                continue
            b = len(clad_verts)
            ring = list(f.verts) if mw.determinant() > 0 else list(reversed(f.verts))  # keep the facing
            clad_verts.extend(mw @ v.co for v in ring)
            clad_faces.append(list(range(b, b + len(f.verts))))
            clad_area += f.calc_area()
            drop.append(f)
            continue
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

# ---- branding walls: each big flat run of cladding becomes its own sellable ad spot ----
faces = []
seen_faces = set()
for idx in clad_faces:
    pts = [clad_verts[i] for i in idx]
    # the source sometimes has the same panel twice, millimetres apart (they would z-fight): keep one
    cen = sum(pts, Vector()) / len(pts)
    key = (round(cen.x / 0.05), round(cen.y / 0.05), round(cen.z / 0.05), len(pts))
    if key in seen_faces:
        continue
    seen_faces.add(key)
    n = Vector()
    for a, b in zip(pts, pts[1:] + pts[:1]):  # Newell normal (area-weighted)
        n += a.cross(b)
    area = n.length / 2
    if area < 1e-6:
        continue
    faces.append({"idx": idx, "pts": pts, "n": n.normalized(), "c": sum(pts, Vector()) / len(pts), "a": area})
parent = list(range(len(faces)))


def find(i):
    while parent[i] != i:
        parent[i] = parent[parent[i]]
        i = parent[i]
    return i


def coplanar(fi, fj):
    return fi["n"].dot(fj["n"]) > 0.98 and abs(fi["n"].dot(fj["c"] - fi["c"])) < 0.5


# one wall = coplanar pieces that touch (shared corners) or sit side by side (panels split by mullions)
corner = {}
for i, f in enumerate(faces):
    for p in f["pts"]:
        corner.setdefault((round(p.x / 0.05), round(p.y / 0.05), round(p.z / 0.05)), []).append(i)
for ids in corner.values():
    for j in ids[1:]:
        if coplanar(faces[ids[0]], faces[j]):
            parent[find(ids[0])] = find(j)
for i, fi in enumerate(faces):
    for j in range(i + 1, len(faces)):
        fj = faces[j]
        if coplanar(fi, fj) and (fj["c"] - fi["c"]).length < 3.5:
            parent[find(i)] = find(j)
groups = {}
for i in range(len(faces)):
    groups.setdefault(find(i), []).append(faces[i])

HALL = os.path.basename(OUT).split("-")[0]
MIN_WALL, MIN_HEIGHT = 40.0, 3.0  # m², m: smaller pieces and low strips (plinths) stay plain cladding


def is_wall(g):
    zs = [p.z for f in g for p in f["pts"]]
    return sum(f["a"] for f in g) >= MIN_WALL and max(zs) - min(zs) >= MIN_HEIGHT


walls = sorted((g for g in groups.values() if is_wall(g)), key=lambda g: min(f["c"].x for f in g))
plain = [f for g in groups.values() if not is_wall(g) for f in g]


def make_obj(name, fs):
    vs, ps = [], []
    for f in fs:
        b = len(vs)
        vs.extend(f["pts"])
        ps.append(list(range(b, b + len(f["pts"]))))
    me = bpy.data.meshes.new(name)
    me.from_pydata(vs, [], ps)
    me.materials.append(cladding)
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    keep_objs.append(ob)


# a branding wall is shown as ONE solid board over the whole wall, a little in front of the glass and
# frames, so it reads like Venue Hive's own branded walls (smooth white, one big logo) instead of a grid
BOARD_OFFSET = 0.15  # m
Z = Vector((0, 0, 1))
spots = []


def add_spot(name, label, c, n, w, h, top):
    # indoor when Venue Hive has a roof / ceiling over the space the surface faces
    probe = Vector((c.x, c.y, top + 0.5)) + n * 1.5
    indoor = T.ray_cast(probe, Z, 80)[0] is not None
    spots.append({
        "surface": name,
        "label": label,
        "environment": "indoor" if indoor else "outdoor",
        # three.js axes in Venue Hive's absolute site frame (same as its own spots' posX/Y/Z)
        "position": [round(c.x, 3), round(c.z, 3), round(-c.y, 3)],
        "normal": [round(n.x, 3), round(n.z, 3), round(-n.y, 3)],
        "width": round(w, 1), "height": round(h, 1), "sqm": round(w * h, 1),
    })


GATE_STEP = 0.1  # m, sampling grid over the board


def gate_openings(n, t, d, u0, u1, z0, z1):
    """Openings of the gates standing in front of a board (in the board's u/z coordinates)."""
    nu, nz = int((u1 - u0) / GATE_STEP) + 1, int((z1 - z0) / GATE_STEP) + 1
    occ = [[False] * nu for _ in range(nz)]
    for iz in range(nz):
        for iu in range(nu):
            o = n * (d + 3) + t * (u0 + iu * GATE_STEP) + Z * (z0 + iz * GATE_STEP)
            occ[iz][iu] = GATES.ray_cast(o, -n, 3.0)[0] is not None
    reach_u, reach_z = int(8 / GATE_STEP), int(8 / GATE_STEP)

    def enclosed(iz, iu):  # gate on the left, on the right and above (the top bar)
        row = occ[iz]
        left = any(row[max(0, iu - reach_u):iu])
        right = any(row[iu + 1:iu + 1 + reach_u])
        up = any(occ[j][iu] for j in range(iz + 1, min(nz, iz + 1 + reach_z)))
        return left and right and up

    inside = [[not occ[iz][iu] and enclosed(iz, iu) for iu in range(nu)] for iz in range(nz)]
    seen, out = set(), []
    for iz in range(nz):
        for iu in range(nu):
            if not inside[iz][iu] or (iz, iu) in seen:
                continue
            stack, cells = [(iz, iu)], []
            seen.add((iz, iu))
            while stack:
                a, b = stack.pop()
                cells.append((a, b))
                for a2, b2 in ((a + 1, b), (a - 1, b), (a, b + 1), (a, b - 1)):
                    if 0 <= a2 < nz and 0 <= b2 < nu and inside[a2][b2] and (a2, b2) not in seen:
                        seen.add((a2, b2))
                        stack.append((a2, b2))
            if len(cells) * GATE_STEP ** 2 < 3:
                continue
            rows = {}
            for a, b in cells:
                rows.setdefault(a, []).append(b)
            bot, top = min(rows), max(rows)
            us = lambda r: (u0 + min(rows[r]) * GATE_STEP, u0 + (max(rows[r]) + 1) * GATE_STEP)  # noqa: E731
            (bl, br), (tl, tr) = us(bot), us(top)
            out.append({"bl": bl, "br": br, "tl": tl, "tr": tr, "zb": z0 + bot * GATE_STEP, "zt": z0 + (top + 1) * GATE_STEP})
    return out


for k, g in enumerate(walls, 1):
    name = f"{HALL.upper()}_SUPP_BRANDING_{k:02d}"
    n = sum((f["n"] * f["a"] for f in g), Vector()).normalized()
    pts = [p for f in g for p in f["pts"]]
    zs = [p.z for p in pts]
    if abs(n.z) > 0.3:  # not an upright wall: keep its panels as they are
        make_obj(name, g)
        t = Z.cross(n).normalized() if abs(n.z) < 0.99 else Vector((1, 0, 0))
        us = [p.dot(t) for p in pts]
        c = sum(pts, Vector()) / len(pts)
    else:
        n = Vector((n.x, n.y, 0)).normalized()
        t = Z.cross(n).normalized()  # along the wall, horizontal
        us = [p.dot(t) for p in pts]
        d = max(p.dot(n) for p in pts) + BOARD_OFFSET
        u0, u1, z0, z1 = min(us), max(us), min(zs), max(zs)
        corner = lambda u, z: n * d + t * u + Z * z  # noqa: E731
        quad = [corner(u0, z0), corner(u1, z0), corner(u1, z1), corner(u0, z1)]  # faces +n
        make_obj(name, [{"pts": quad}])
        c = sum(quad, Vector()) / 4
        # empty entrance gates in front of this board: a poster panel in each opening
        for op in gate_openings(n, t, d, u0, u1, z0, z1):
            cu, cz = (op["bl"] + op["br"] + op["tl"] + op["tr"]) / 4, (op["zb"] + op["zt"]) / 2
            probe = n * (d + 3) + t * cu + Z * cz
            # skip a gate that already holds a Venue Hive poster
            if SOLID.ray_cast(probe, -n, 3.0 - 0.05)[0] is not None:
                continue
            # the gate's depth: front faces seen from outside, back faces seen from the board
            fronts, backs = [], []
            for side, col in (("l", op["bl"]), ("r", op["br"])):  # just outside the opening: the legs
                p = n * (d + 3) + t * (col + (-0.3 if side == "l" else 0.3)) + Z * (op["zb"] + 0.5)
                hit = GATES.ray_cast(p, -n, 3.0)
                if hit[0] is not None:
                    fronts.append(hit[0].dot(n))
                hit = GATES.ray_cast(p - n * 2.99, n, 3.0)
                if hit[0] is not None:
                    backs.append(hit[0].dot(n))
            gd = (sum(fronts) / len(fronts) + sum(backs) / len(backs)) / 2 if fronts and backs else d + 0.3
            pc = lambda u, z: n * gd + t * u + Z * z  # noqa: E731
            panel = [pc(op["bl"], op["zb"]), pc(op["br"], op["zb"]), pc(op["tr"], op["zt"]), pc(op["tl"], op["zt"])]
            gname = f"{HALL.upper()}_SUPP_GATE_{sum(s['label'] == 'Gate Poster' for s in spots) + 1:02d}"
            make_obj(gname, [{"pts": panel}])
            mid = sum(panel, Vector()) / 4
            add_spot(gname, "Gate Poster", mid, n, max(op["br"] - op["bl"], op["tr"] - op["tl"]), op["zt"] - op["zb"], op["zt"])
    first_gate = next((i for i, s in enumerate(spots) if s["label"] == "Gate Poster" and s.get("wall") is None), len(spots))
    w, h = max(us) - min(us), max(zs) - min(zs)
    add_spot(name, "Branding Wall", c, n, w, h, max(zs))
    # a gate poster is inside or outside like the wall behind it (its own roof probe would hit the gate's top bar)
    for s in spots[first_gate:-1]:
        s["environment"] = spots[-1]["environment"]
        s["wall"] = name
if plain:
    make_obj("SUPP_Cladding", plain)
clad_area = sum(f["a"] for f in faces)
kept_area += clad_area
spots_path = os.path.join(os.path.dirname(STATS), f"{HALL}-supplement-spots.json")
json.dump(spots, open(spots_path, "w"), indent=1)
print(f"[supp] {len(spots)} spot(s) -> {spots_path}: " + ", ".join(f"{s['surface']} {s['width']}x{s['height']} m" for s in spots))

bpy.data.batch_remove([o for o in bpy.context.scene.objects if o not in keep_objs])
print(f"[supp] kept {len(keep_objs)} parts, {kept_area:.0f} m2 ({clad_area:.0f} m2 of it cladding)")
bpy.ops.export_scene.gltf(
    filepath=OUT, export_format="GLB", export_yup=True, export_apply=True,
    export_draco_mesh_compression_enable=True, export_draco_mesh_compression_level=6,
    export_draco_position_quantization=16, export_image_format="JPEG", export_jpeg_quality=85,
    export_cameras=False, export_lights=False,
)
import os
print("[supp] wrote", OUT, round(os.path.getsize(OUT) / 1e6, 1), "MB")
