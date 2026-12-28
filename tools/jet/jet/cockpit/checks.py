"""Checks the cockpit against its contract: which way every control moves,
which way up the screens are, and that nothing reaches the canopy.

`python -m jet.cockpit.checks [detail]`
"""

import sys

import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

from .. import openings, rig, shape
from . import build, layout

# positive: where a point on the part must go, given where it stands
AFT, FORWARD, RIGHT, UP = Vector((0, -1, 0)), Vector((0, 1, 0)), Vector((1, 0, 0)), Vector((0, 0, 1))
DIRECTIONS = {
    "aft": AFT,
    "aft_nose_up": AFT,
    "right": RIGHT,
    "forward_more_thrust": FORWARD,
    "forward": FORWARD,
    "up": UP,
    "open": UP,
    "pull": AFT,
}
# The canopy's glass and frame
CANOPY_DEPTH = 0.025
# The glass alone
GLASS_DEPTH = 0.021
TRIM = "CKPT_CanopyTrim_C"


def _points(node):
    matrix = rig.world_matrix(node)
    return [matrix @ vertex.co for vertex in node.data.vertices]


def _middle(node):
    return sum(_points(node), Vector()) / len(node.data.vertices)


def _visible(control):
    """A mesh of the control's own, itself or a control further in."""
    for child in control.children:
        if child.type == "MESH" and not child.name.startswith("CKPT_Hit"):
            return child
    return next(filter(None, (_visible(child) for child in control.children)), None)


def senses():
    """What goes the wrong way when moved to its limits."""
    wrong = []
    for control in [node for node in bpy.data.objects if node.get("ctrl_type")]:
        part, positive = _visible(control), control["positive"]
        rig.pose(control, 0)
        start = _middle(part)
        first = _points(part)
        origin = rig.world_matrix(control).translation
        moves = {}
        for name in ("min", "max"):
            rig.pose(control, control[name] * (1 if positive in DIRECTIONS or positive == "press" else 0.05))
            moves[name] = (_middle(part) - start, _points(part))
        rig.pose(control, control["rest"])
        for name, sign in (("min", -1), ("max", 1)):
            if control[name] == 0:
                continue
            step, points = moves[name]
            if positive in DIRECTIONS:
                along = step.dot(DIRECTIONS[positive]) * sign
            elif positive == "press":
                # Into the panel or the grip: against the way the cap stands out
                along = step.dot(origin - start)
            else:
                # Turning left as seen by the pilot looking at the knob, or from
                # below for what turns right as seen from above
                is_level = positive == "clockwise from above"
                towards = Vector((0, 0, -1)) if is_level else Vector(layout.EYE) - origin
                axis = rig.world_matrix(control).col[0].xyz.normalized()
                off_axis = [(point - origin) - (point - origin).project(axis) for point in first]
                far = max(range(len(first)), key=lambda i: off_axis[i].length)
                along = off_axis[far].cross(points[far] - first[far]).dot(towards) * sign
            if along <= 0:
                wrong.append(f"{control.name} at its {name} does not go {positive}")
    return wrong


def screens():
    """Screens whose UVs are not the pilot's left to right, bottom to top."""
    wrong = []
    for name in ("CKPT_Screen_Main_C", "CKPT_Screen_Standby_C"):
        node = bpy.data.objects[name]
        points = _points(node)
        corners = {}
        for loop in node.data.loops:
            u, v = node.data.uv_layers[0].uv[loop.index].vector
            corners[round(u, 5), round(v, 5)] = points[loop.vertex_index]
        # The rig's right is the pilot's
        across = corners[1, 0] - corners[0, 0]
        up = corners[0, 1] - corners[0, 0]
        if across.x <= 0 or up.z <= 0 or abs(across.z) > 1e-4 or abs(up.x) > 1e-4:
            wrong.append(f"{name}: UVs are turned or mirrored")
        facing = node.data.polygons[0].normal.dot(Vector(layout.EYE) - points[0])
        if facing <= 0:
            wrong.append(f"{name} faces away from the pilot")
    return wrong


def clearances():
    """What stands in the canopy's way, closed: past its bar or its glass."""
    wrong = []
    for node in bpy.data.objects:
        if node.type != "MESH" or node.name.startswith(("CKPT_Hit", TRIM)):
            continue
        points = np.array(_points(node))
        x, y, z = np.abs(points[:, 0]), points[:, 1], points[:, 2]
        half = openings.sill_half_width(y)
        above = z > shape.upper_z(half, y) - openings.RIM_DEPTH + 0.004
        bar = above & (x > half - openings.CANOPY_BAR_WIDTH) & (half > 0) & (y > layout.AFT_Y + 0.02)
        glass = above & (z > shape.canopy_z(points[:, 0], y) - CANOPY_DEPTH) & (y < 5.6) & (y > layout.AFT_Y)
        for name, hits in (("the canopy's bar", bar), ("the glass", glass)):
            if hits.any():
                worst = points[hits][0].round(3).tolist()
                wrong.append(f"{node.name}: {int(hits.sum())} vertices in {name}, one at {worst}")
    return wrong


def trim():
    """Whether what the canopy carries stays in it, and off the tub, shut."""
    node = bpy.data.objects.get(TRIM)
    if node is None:
        return []
    points = np.array(_points(node))
    over = points[:, 2] - (shape.canopy_z(points[:, 0], points[:, 1]) - GLASS_DEPTH)
    wrong = [f"{TRIM}: {int((over > 0).sum())} vertices in the glass"] if (over > 0).any() else []
    faces = [list(face.vertices) for face in node.data.polygons]
    tub = bpy.data.objects["CKPT_Tub_C"]
    other = BVHTree.FromPolygons(_points(tub), [list(face.vertices) for face in tub.data.polygons])
    crossed = other.overlap(BVHTree.FromPolygons(points.tolist(), faces))
    return wrong + (
        [
            f"{TRIM} meets the tub in {len(crossed)} places, one at {_points(tub)[tub.data.polygons[crossed[0][0]].vertices[0]]}"
        ]
        if crossed
        else []
    )


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    root = rig.empty("ROOT_Jet")
    build(root, int(sys.argv[1]) if len(sys.argv) > 1 else 0)
    wrong = senses() + screens() + clearances() + trim()
    controls = sum(1 for node in bpy.data.objects if node.get("ctrl_type"))
    print("\n".join(wrong) if wrong else f"{controls} controls, two screens and the canopy's room: right")
    return bool(wrong)


if __name__ == "__main__":
    sys.exit(main())
