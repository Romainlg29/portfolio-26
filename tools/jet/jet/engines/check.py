"""Checks that nothing in a nozzle meets as it moves.

`python -m jet.engines.check` poses the petals and the gimbal over their
travel at the two hinged levels, and fails if two parts cross.
"""

import re

import bpy
import numpy as np
from mathutils.bvhtree import BVHTree

from .. import rig, shape
from . import numbers as eng
from .__main__ import scene, set_petals, vector

PETAL_POSES = (-5, 0, 6.25, 13, 20)
GIMBAL_STEPS = 24
# The airframe's shroud, forward to the ends of its teeth: y, inner radius
SHROUD = ((-6.59, 0.514), (-6.50, 0.514), (-6.41, 0.510), (-6.26, 0.500))


def world_points(node):
    matrix = np.array(rig.world_matrix(node))
    points = np.empty(len(node.data.vertices) * 3)
    node.data.vertices.foreach_get("co", points)
    return points.reshape(-1, 3) @ matrix[:3, :3].T + matrix[:3, 3]


def tree(name):
    node = bpy.data.objects[name]
    return BVHTree.FromPolygons(world_points(node).tolist(), [list(p.vertices) for p in node.data.polygons])


def crossings(one, other):
    return len(tree(one).overlap(tree(other)))


def check_petals(detail):
    """Neighbours only pass each other; two in a row stand for all of them."""
    for degrees in PETAL_POSES:
        set_petals(degrees)
        for side in "LR":
            first, second, third = (f"NOZ_Petal_{side}_{k:02d}" for k in (1, 2, 3))
            crossed = crossings(first, second) + crossings(first, third)
            assert crossed == 0, f"petals cross at {degrees} degrees, detail {detail}"


def check_gimbal():
    """The least room to the seal, the shroud and the deck, all round."""
    deck, shroud = np.inf, np.inf
    moving = [n for n in bpy.data.objects if n.type == "MESH" and re.match("NOZ_(Petal|Body)", n.name)]
    for petals in eng.PETAL_LIMITS:
        set_petals(petals)
        for turn in np.arange(GIMBAL_STEPS) / GIMBAL_STEPS * 2 * np.pi:
            vector(eng.PITCH_LIMITS[1] * np.sin(turn), eng.YAW_LIMITS[1] * np.cos(turn))
            points = np.vstack([world_points(node) for node in moving])
            across, y, z = np.abs(points[:, 0]), points[:, 1], points[:, 2]
            aft = y < eng.GIMBAL_Y - eng.RING_ALONG
            deck = min(deck, (z - shape.upper_z(across, y))[aft].min())
            within = aft & (y > SHROUD[0][0])
            radius = np.hypot(across - eng.AXIS_X, z - eng.AXIS_Z)
            shroud = min(shroud, (np.interp(y, *np.transpose(SHROUD)) - radius)[within].min())
            for side in "LR":
                for fixed in ("AIRFRAME_NozzleSeal", "NOZ_Face"):
                    assert crossings(f"NOZ_Body_{side}", f"{fixed}_{side}") == 0, fixed
    assert deck > 0.01 and shroud > 0.002, (deck, shroud)
    return deck, shroud


def main():
    for detail in (0, 1):
        scene(detail)
        check_petals(detail)
        deck, shroud = check_gimbal()
        print(
            f"detail {detail}: clears the deck by {deck * 1000:.0f} mm, the shroud by {shroud * 1000:.0f} mm"
        )


if __name__ == "__main__":
    main()
