"""Checks that nothing in a nozzle meets as it moves.

`python -m jet.engines.check` poses the petals and the gimbal over their
travel at every level, and fails if two parts cross.
"""

import re

import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

from .. import rig, shape
from ..cockpit.solids import inset
from . import boot, deck, plate
from . import numbers as eng
from .__main__ import scene, set_petals, vector

# The shroud's outer skin, less its own thickness: how far the fingers may go in
SHROUD_SKIN = ((-6.59, 0.5205), (-6.50, 0.5205), (-6.48, 0.524), (-6.41, 0.529), (-6.33, 0.529))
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


def check_gimbal(detail):
    """The least room to the seal, the shroud and the deck, all round."""
    over_deck, shroud = np.inf, np.inf
    in_skin = np.inf
    # Far off, the dark disc up the pipe goes into the wall round it, unseen
    fixed_parts = ("AIRFRAME_NozzleSeal", "NOZ_Face") if detail < 2 else ("AIRFRAME_NozzleSeal",)
    moving = [n for n in bpy.data.objects if n.type == "MESH" and re.match("NOZ_(Petal|Body)", n.name)]
    vector(0, 0)
    is_sprung = _is_sprung(np.vstack([world_points(node) for node in moving]))
    for petals in eng.PETAL_LIMITS:
        set_petals(petals)
        for turn in np.arange(GIMBAL_STEPS) / GIMBAL_STEPS * 2 * np.pi:
            vector(eng.PITCH_LIMITS[1] * np.sin(turn), eng.YAW_LIMITS[1] * np.cos(turn))
            points = np.vstack([world_points(node) for node in moving])
            across, y, z = np.abs(points[:, 0]), points[:, 1], points[:, 2]
            aft = y < eng.GIMBAL_Y - eng.RING_ALONG
            over_deck = min(over_deck, (z - shape.upper_z(across, y))[aft].min())
            within = aft & (y > SHROUD[0][0])
            radius = np.hypot(across - eng.AXIS_X, z - eng.AXIS_Z)
            shroud = min(shroud, (np.interp(y, *np.transpose(SHROUD)) - radius)[within & ~is_sprung].min())
            room = np.interp(y, *np.transpose(SHROUD_SKIN)) - radius
            in_skin = min(in_skin, room[is_sprung].min())
            for side in "LR":
                for fixed in fixed_parts:
                    assert crossings(f"NOZ_Body_{side}", f"{fixed}_{side}") == 0, fixed
    assert over_deck > 0.01 and shroud > 0.002 and in_skin > 0, (over_deck, shroud, in_skin)
    return over_deck, shroud


def _is_sprung(points):
    """Which points, at rest, are the seal's fingers and the rods among them."""
    along = eng.GIMBAL_Y - points[:, 1]
    radius = np.hypot(np.abs(points[:, 0]) - eng.AXIS_X, points[:, 2] - eng.AXIS_Z)
    skin = np.interp(along, *np.transpose(eng.RING_SKIN))
    return (along > boot.FINGER[:, 0].min() - 0.01) & (along < 0.37) & (radius > skin + 0.006)


def check_gap():
    """How far the shroud's lip stands off the fingers' tips, at rest."""
    tip_along, tip_radius = boot.FINGER[-1]
    gap = np.interp(eng.GIMBAL_Y - tip_along, *np.transpose(SHROUD)) - tip_radius
    assert 0.025 <= gap <= 0.035, gap
    return gap


def check_soot(detail):
    """The least the stain stands over the skin's mesh."""
    least = np.inf
    for name, side in (("L", -1), ("R", 1)):
        stain = tree(f"AIRFRAME_NozzleSoot_{name}")
        for x, y, z in deck.Skin(side, detail).made[0]:
            hit = stain.ray_cast(Vector((side * x, y, z - 0.02)), Vector((0, 0, 1)), 0.04)[0]
            if hit:
                least = min(least, hit.z - z)
    return least


def check_shield(detail):
    """The least the heat shield stands over the skin's mesh, but for its bevel."""
    least = np.inf
    for name, side in (("L", -1), ("R", 1)):
        shield = tree(f"AIRFRAME_NozzleTrough_{name}")
        skin = deck.Skin(side, detail).made[0]
        inner = inset(plate.outline(detail), 2 * deck.BEVEL)
        for x, y, z in skin[plate.inside(skin[:, :2], inner)]:
            hit = shield.ray_cast(Vector((side * x, y, z - 0.05)), Vector((0, 0, 1)), 0.1)[0]
            least = min(least, hit.z - z)
    assert least > 0.001, least
    return least


def main():
    for detail in (0, 1, 2):
        scene(detail, with_airframe=True, is_joined=False)
        shield = check_shield(detail)
        gap = check_gap()
        if detail < 2:
            # Further off the petals are one ring, and the stain is left out
            soot = check_soot(detail)
            check_petals(detail)
        over_deck, in_shroud = check_gimbal(detail)
        print(
            f"detail {detail}: clears the deck by {over_deck * 1000:.0f} mm, the shroud by "
            f"{in_shroud * 1000:.0f} mm, the seal by {gap * 1000:.0f} mm; the stain stands {soot * 1000:.1f} mm "
            f"and the shield {shield * 1000:.1f} mm off the skin"
        )


if __name__ == "__main__":
    main()
