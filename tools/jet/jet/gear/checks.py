"""Counts, and whether anything pokes through as the clips run."""

import bpy
import numpy as np
from mathutils.bvhtree import BVHTree

from .. import shape
from . import clips, finish

STEPS = 49


def triangles():
    """Each mesh's count, by name."""
    return {
        node.name: sum(len(face.vertices) - 2 for face in node.data.polygons)
        for node in bpy.data.objects
        if node.type == "MESH" and finish.is_own(node) or node.name.startswith("STORE_") and node.type == "MESH"
    }


def _world(node):
    return finish._triangles(node)


def _tree(node):
    points, faces = _world(node)
    return BVHTree.FromPolygons(points.tolist(), faces.tolist(), all_triangles=True)


def _moves_with_leg(node):
    while node:
        if node.name.endswith("_Fold"):
            return True
        node = node.parent
    return False


def stowed_clearance():
    """How far inside the skin the least covered point of each leg part is, gear up."""
    clips.pose_at("ANIM_Gear_Retract", 4.0)
    out = {}
    for node in bpy.data.objects:
        if node.type == "MESH" and node.name.startswith("GEAR_") and (_moves_with_leg(node) or "Stay" in node.name or "Jack" in node.name or "DragBrace" in node.name):
            points, _ = _world(node)
            below = points[:, 2] - shape.lower_z(points[:, 0], points[:, 1])
            above = shape.upper_z(points[:, 0], points[:, 1]) - points[:, 2]
            out[node.name] = (round(float(below.min()), 3), round(float(above.min()), 3))
    clips.pose_at("ANIM_Gear_Retract", 0)
    return out


def collisions(clip, moving, fixed, steps=STEPS):
    """Pairs of parts that cross at each step of a clip: {(second, a, b): triangles}."""
    seconds = clips.CLIPS[clip][1]
    still = {node: _tree(node) for node in fixed if not _is_moved(node)}
    out = {}
    for step in range(steps):
        second = seconds * step / (steps - 1)
        clips.pose_at(clip, second)
        trees = {node: _tree(node) for node in moving}
        others = {**still, **{node: _tree(node) for node in fixed if node not in still}}
        for a, tree in trees.items():
            for b, other in others.items():
                if a is b:
                    continue
                pairs = tree.overlap(other)
                if pairs:
                    out[round(second, 2), a.name, b.name] = (len(pairs), _where(a, pairs))
    clips.pose_at(clip, 0)
    return out


def _where(node, pairs):
    points, faces = _world(node)
    hit = points[faces[[pair[0] for pair in pairs]]].mean((0, 1))
    return tuple(np.round(hit, 2).tolist())


def _is_moved(node):
    while node:
        if node.name.startswith(("CTRL_", "LINK_")):
            return True
        node = node.parent
    return False


IN_THE_WAY = ("GEAR_Bay", "DOOR_", "BAY_Actuator", "GEAR_Main_Jack", "GEAR_Main_Stay", "GEAR_Main_DragBrace",
              "GEAR_Nose_Stay", "AIRFRAME_Duct", "BAY_Interior", "AIRFRAME_Skin")
# Pinned to one another
JOINED = ({"Strut", "DragBrace"}, {"DragBrace", "DragBraceUpper"}, {"Trunnion", "Jack"}, {"Trunnion", "Stay"},
          {"Jack"}, {"Stay"}, {"Strut", "Stay"})
ELSEWHERE = ("Gun", "DOOR_Bay", "Actuator_Bay", "ActuatorRod_Bay", "Ladder")


def gear_report():
    """Both main legs and the nose leg against all that is round them, folding."""
    meshes = [node for node in bpy.data.objects if node.type == "MESH"]
    out = {}
    for legs, other in (("GEAR_Main", "_L"), ("GEAR_Main", "_R"), ("GEAR_Nose", None)):
        def is_near(node, other=other):
            return not (other and other in node.name[-5:]) and not any(word in node.name for word in ELSEWHERE)

        moving = [node for node in meshes if node.name.startswith(legs) and is_near(node)
                  and (_moves_with_leg(node) or "DragBrace" in node.name)]
        fixed = [node for node in meshes if node.name.startswith(IN_THE_WAY) and is_near(node)]
        out |= collisions("ANIM_Gear_Retract", moving, fixed)
    return out


def summary(report):
    """One line for each pair that crosses and is not pinned: when, how much, where."""
    pairs = {}
    for (second, moving, fixed), (triangles, where) in report.items():
        stems = {name.split("_")[2].removesuffix("Rod") for name in (moving, fixed)}
        # A main strut must clear its stay, a nose strut is pinned to it
        if stems in JOINED and not (moving.startswith("GEAR_Main_Strut") and "Stay" in fixed):
            continue
        seen = pairs.setdefault((moving, fixed), [second, second, 0, where])
        seen[1] = second
        if triangles > seen[2]:
            seen[2:] = [triangles, where]
    return [f"{a} / {b}: {first:.2f} to {last:.2f} s, {most} triangles at {where}"
            for (a, b), (first, last, most, where) in pairs.items()]
