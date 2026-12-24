"""The gun: a single barrel in a cradle that rises through the right shoulder."""

import numpy as np

from .. import openings, rig, shape
from . import kit, parts

RAISE = (1.392, 2.375)
RAISE_WAY = np.array((0.50, 0.08, 0.86))
TRAVEL = 0.16
# The barrel's axis below the skin, which slopes outboard over a shallow bay
AXIS_BELOW_SKIN = 0.078
MUZZLE_Y, BREECH_Y = 2.675, 2.095


def build(forward, detail):
    level = parts.Level(detail)
    x, y = RAISE
    axis_z = float(shape.upper_z(x, y)) - AXIS_BELOW_SKIN
    lift = rig.control("Gun_Raise_R", (x, y, axis_z), RAISE_WAY, (0, TRAVEL), "gun", "raise", forward, (0, 1, 0),
                       kind="translation", unit="m")
    kit.place("GUN_Barrel_R", _gun(level).moved(x, 0, axis_z), lift)
    rig.empty("FX_Gun_Muzzle_R", lift, extras={"fx_kind": "gun_muzzle", "rate_rpm_hint": 2500},
              matrix=kit.along((x, MUZZLE_Y + 0.008, axis_z), (0, 1, 0), (1, 0, 0)))
    kit.place("GUN_Well_R", _well(level, axis_z), forward)


def _gun(level):
    barrel = kit.lathe(
        [(BREECH_Y + 0.05, 0), (BREECH_Y + 0.05, 0.021), (2.36, 0.021), (2.37, 0.0165), (2.585, 0.0145), (2.590, 0.0195),
         (MUZZLE_Y - 0.004, 0.0195), (MUZZLE_Y, 0.0175), (MUZZLE_Y, 0.0095), (MUZZLE_Y - 0.06, 0.0095), (MUZZLE_Y - 0.06, 0)],
        "Metal_Dark", level.round(22),
    ).at(kit.along((0, 0, 0), (0, 1, 0)))
    made = [barrel, kit.box((0.050, 0.17, 0.040), "Metal_Dark", 0.006 if level.fair else 0).moved(0, 2.19, -0.004)]
    if not level.fair:
        return kit.join(made)
    for y in np.arange(5) * 0.017 + 2.602:
        # The brake's slots
        for side in (-1, 1):
            made.append(kit.box((0.003, 0.008, 0.016), "Metal_Steel", 0).moved(side * 0.0185, y, 0))
    for y in (2.285, 2.44):
        made.append(parts.collar((0, y, 0), (0, 1, 0), 0.020, 0.0255, level, "Metal_Steel", 0.002, 20))
        made.append(kit.box((0.070, 0.018, 0.012), "Metal_Titanium", 0.002).moved(0, y, -0.026))
    for side in (-1, 1):
        made.append(kit.box((0.008, 0.40, 0.014), "Metal_Titanium", 0.002).moved(side * 0.034, 2.29, -0.026))
    if level.fine:
        made.append(parts.hose([(-0.020, 2.12, 0.004), (-0.029, 2.18, 0.010), (-0.028, 2.27, -0.010), (-0.030, 2.36, -0.018)], 0.005, level, kit.AMBER, 7))
        for y in (2.13, 2.19, 2.25):
            for side in (-1, 1):
                made.append(parts.bolt((side * 0.025, y, 0.002), (side, 0, 0), 0.0045, washer=False))
    return kit.join(made)


def _well(level, axis_z):
    """A shallow tray over the intake's duct, meeting the rim under the skin."""
    outline = kit._wound(openings.well_outline("Gun"), True)
    outline = kit.inset(outline, -openings.FILL_OVERLAP)
    steps = level.steps(3)
    share = np.arange(steps) / steps
    ring = (outline[:, None] + (np.roll(outline, -1, 0) - outline)[:, None] * share[None, :, None]).reshape(-1, 2)
    top = shape.upper_z(ring[:, 0], ring[:, 1]) - openings.RIM_DEPTH + 0.008
    floor = axis_z - 0.052 - 0.20 * (ring[:, 0] - RAISE[0])
    floor = np.minimum(floor, top - 0.004)
    walls = kit.turned_in(kit.loft([np.column_stack([ring, floor]), np.column_stack([ring, top])], "Metal_Dark"))
    areas = kit._unit(kit._face_areas(walls.vertices, walls.corners, walls.counts))
    keep = areas[:, 2] > -0.5
    corners = np.repeat(keep, walls.counts)
    made = [walls._with(corners=walls.corners[corners], counts=walls.counts[keep], normals=walls.normals[corners],
                        uvs=walls.uvs[corners], colors=walls.colors[corners], face_materials=walls.face_materials[keep])]
    if level.fine:
        for y in (2.16, 2.32, 2.50, 2.64):
            made.append(kit.box((0.19, 0.010, 0.010), "Metal_Titanium", 0.002).at(
                kit.along((1.425, y, axis_z - 0.052 - 0.20 * (1.425 - RAISE[0])), (0.2, 0, 1), (1, 0, -0.2))))
    return kit.join(made)
