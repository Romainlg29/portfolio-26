"""Levels 3 and 4, made from level 2.

The jet is taken as it flies: gear up, every door shut. What cannot be seen
from outside goes, what is left is reduced, and its paint is baked into one
small atlas so that it draws with one material.
"""

import re

import bpy

from .. import rig
from . import bake, hull, merge, simplify, visibility

# What level 3 still moves
MOVING = re.compile(
    r"^CTRL_(Elevon|LEFlap|DragRudder|Airbrake)_|^CTRL_Nozzle_[LR]_(Pitch|Yaw)$"
)
KEPT_ANCHORS = re.compile(r"^FX_|^LIGHT_(Nav|Strobe)_\w*Anchor$")

# Stowed, or indoors: gone before anything is looked at
UNSEEN = re.compile(r"^(GEAR|BAY|CKPT|GUN|LINK|PYLON|VR|HP|MOUNT|STORE)_")
UNSEEN_MATERIALS = {"Hit_Invisible", "Afterburner_Emissive"}

SMALLEST_PART_METERS = 0.25
TRIANGLES = {3: 5900, 4: 590}
PANEL_TRIANGLES = 72
NOZZLE_TRIANGLES = 260
ATLAS_PIXELS = {3: 512, 4: 256}
# How far a reduced skin may be off the one its paint comes from
OFF_SKIN_METERS = {3: 0.03, 4: 0.15}
BODY = "ROOT_Jet"


def _ancestors(node):
    while node:
        yield node
        node = node.parent


def _is_seen(node):
    return not any(
        UNSEEN.match(each.name) or each.get("visible_default", True) is False
        for each in _ancestors(node)
    ) and not any(
        slot.material and slot.material.name in UNSEEN_MATERIALS
        for slot in node.material_slots
    )


def _owner(node, level):
    """The node a mesh moves with once reduced."""
    if level == 3:
        for each in _ancestors(node):
            if MOVING.match(each.name):
                return each.name
    return BODY


def _target(owner, spent):
    """How many triangles an owner's mesh may have; the body, all that is left."""
    if owner == BODY:
        return TRIANGLES[3] - spent
    return NOZZLE_TRIANGLES if "Nozzle" in owner else PANEL_TRIANGLES


def _keep_nodes(root, level):
    """Take every node out but the ones that still move or mark a place."""
    kept = {root}
    if level == 3:
        for node in root.children_recursive:
            if MOVING.match(node.name) or KEPT_ANCHORS.match(node.name):
                kept.add(node)
            if MOVING.match(node.name):
                kept.add(node.parent)
    for node in kept - {root}:
        above = next(each for each in _ancestors(node.parent) if each in kept)
        if above is not node.parent:
            rig.adopt(node, above)
        # Its lens is gone, and the extras must not name it
        if "anchor" in node:
            del node["anchor"]
    # The pilot's eye goes with the cockpit
    del root["vr_eye_anchor"]
    root["vr_ready"] = False
    for node in root.children_recursive:
        if node not in kept:
            bpy.data.objects.remove(node, do_unlink=True)


def to_level(root, level, report):
    """Reduce the level 2 jet in the scene to level 3 or 4."""
    meshes = [node for node in root.children_recursive if node.type == "MESH" and _is_seen(node)]
    groups = {}
    for node in meshes:
        groups.setdefault(_owner(node, level), []).append(node)
    if not groups:
        report["problems"].append(f"level {level}: no outside to reduce")
        return
    sources = {name: merge.joined(f"SOURCE_{name}", nodes) for name, nodes in groups.items()}
    _keep_nodes(root, level)
    # What is indoors would be painted on the skin wherever a ray slips through
    tree = visibility.occluders(sources.values())
    report["turned_faces"] = visibility.strip_hidden(sources[BODY], tree)

    lows = _reduced(sources) if level == 3 else _hull(sources)
    atlas = bake.atlas(lows, sources, ATLAS_PIXELS[level], OFF_SKIN_METERS[level])
    # Level 3 is left open where a gap shows its inside; level 4 is closed
    atlas.use_backface_culling = level == 4
    for name, low in lows.items():
        low.data.materials.clear()
        low.data.materials.append(atlas)
        low.name = low.data.name = _mesh_name(name, level)
        rig.adopt(low, bpy.data.objects[name])
    for source in sources.values():
        bpy.data.objects.remove(source, do_unlink=True)
    report["reduced"] = {low.name: len(low.data.polygons) for low in lows.values()}


def _mesh_name(owner, level):
    if owner == BODY:
        return "AIRFRAME_Body_C" if level == 3 else "AIRFRAME_Jet_C"
    if "Nozzle" in owner:
        return owner.replace("CTRL_Nozzle", "NOZ_Body").rsplit("_", 1)[0]
    return owner.replace("CTRL_", "CS_")


def _hull(sources):
    """The one mesh of level 4."""
    source = sources[BODY]
    corners = [corner for corner in source.bound_box]
    low = [min(corner[axis] for corner in corners) for axis in range(3)]
    high = [max(corner[axis] for corner in corners) for axis in range(3)]
    made = hull.build(visibility.occluders([source]), low, high, "LOW_Hull", TRIANGLES[4])
    simplify.copy_normals(made, source)
    return {BODY: made}


def _reduced(sources):
    """Each source's outside, with fewer triangles and the source's normals."""
    lows, spent = {}, 0
    for name in sorted(sources, key=lambda each: each == BODY):
        source = sources[name]
        low = merge.copy(source, f"LOW_{name}")
        simplify.clean(low, SMALLEST_PART_METERS)
        simplify.to_count(low, _target(name, spent))
        simplify.copy_normals(low, source)
        spent += len(low.data.polygons)
        lows[name] = low
    return lows
