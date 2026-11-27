"""
Audit a hall .blend: every material actually used by visible geometry, whether it carries an image
texture, its colour, and how much area it covers; plus image list. Output JSON for comparison.

  blender -b Hall.blend --python audit.py -- <out.json>
"""
import bpy, json, sys
from mathutils import Vector

OUT = sys.argv[sys.argv.index("--") + 1:][0]
deps = bpy.context.evaluated_depsgraph_get()


def mat_info(m):
    info = {"name": m.name, "image": None, "color": None, "alpha": None, "nodes": m.use_nodes}
    if m.use_nodes and m.node_tree:
        for n in m.node_tree.nodes:
            if n.type == "TEX_IMAGE" and n.image:
                info["image"] = {"name": n.image.name, "size": list(n.image.size), "packed": n.image.packed_file is not None,
                                 "file": n.image.filepath[-80:]}
            if n.type == "BSDF_PRINCIPLED":
                c = n.inputs["Base Color"].default_value
                info["color"] = [round(c[0], 3), round(c[1], 3), round(c[2], 3)]
                info["alpha"] = round(n.inputs["Alpha"].default_value, 3)
                if n.inputs["Base Color"].is_linked:
                    src = n.inputs["Base Color"].links[0].from_node
                    info["color_from"] = src.type
    else:
        c = m.diffuse_color
        info["color"] = [round(c[0], 3), round(c[1], 3), round(c[2], 3)]
    return info


usage = {}
for inst in deps.object_instances:
    ob = inst.object
    if ob.type != "MESH":
        continue
    orig = ob.original
    me = orig.data
    sx, sy, sz = inst.matrix_world.to_scale()
    slots = []
    for i, slot in enumerate(orig.material_slots):
        m = slot.material if slot.link == "OBJECT" else (me.materials[i] if i < len(me.materials) else None)
        slots.append(m)
    for p in me.polygons:
        m = slots[p.material_index] if p.material_index < len(slots) else None
        key = m.name if m else "(none)"
        u = usage.setdefault(key, {"area": 0.0, "faces": 0})
        u["area"] += p.area * abs(sx * sy)
        u["faces"] += 1

mats = []
for name, u in sorted(usage.items(), key=lambda kv: -kv[1]["area"]):
    m = bpy.data.materials.get(name)
    info = mat_info(m) if m else {"name": name}
    info["area_m2"] = round(u["area"])
    info["faces"] = u["faces"]
    mats.append(info)

images = [{"name": im.name, "size": list(im.size), "packed": im.packed_file is not None, "users": im.users}
          for im in bpy.data.images if im.users]
json.dump({"materials": mats, "images": images}, open(OUT, "w"), indent=1)
print("[audit] materials used", len(mats), "with texture", sum(1 for m in mats if m.get("image")), "images", len(images))
