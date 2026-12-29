"""What the weapon bay's side walls carry: ducts, pipes, looms and boxes.

All of it lies against the walls. The stores' fins come within 30 mm of them
half way up, and below that the doors' jacks swing past, so the lines run in
two bands, one over the stores and one under them, through the frames' webs.
"""

import numpy as np

from .. import openings
from . import bay_fittings, kit, liner, parts

BAY = openings.WEAPON_BAY
WALL_X = BAY["half_width"] + 0.012
FRONT_Y, AFT_Y = BAY["front"] - 0.02, BAY["aft"] + 0.02
DUCT_Z, DUCT_RADIUS = -0.285, 0.020
# Height, radius, material: the band under the stores
LOW_LINES = (
    (-0.626, 0.0075, "Metal_Steel"), (-0.645, 0.0055, "Metal_Steel"),
    (-0.662, 0.0065, "Metal_Chrome"), (-0.681, 0.0050, "Metal_Steel"),
)
LOOM_Z, LOOM_RADIUS = -0.712, 0.012
CLAMP_PITCH = 0.418
# Side, station, length, case: clear of where the doors' jacks stand. A few pale
# ones break up the primer
PALE = "Gear_White"
BOXES = (
    (1, 2.24, 0.26, PALE), (1, -1.36, 0.22, liner.FRAME), (-1, 2.62, 0.22, liner.FRAME),
    (-1, 0.24, 0.28, PALE), (-1, -1.40, 0.20, PALE),
)
VALVES = ((1, 0.30, 0.20), (-1, 1.62, 0.18))
BOX_Z, BOX_HEIGHT, BOX_DEPTH = -0.676, 0.135, 0.056
# Side, station: lines that climb from the low band to the high one
RISERS = ((1, 1.62), (1, 0.52), (1, -1.08), (-1, 2.05), (-1, 0.62), (-1, -0.42), (-1, -2.12))


def lines(level):
    """Everything that is pipe, loom or clamp."""
    made = []
    for side in (-1, 1):
        made += _low_band(side, level)
        made += _duct(side, level)
    if level.fair:
        made += [_riser(side, y, level) for side, y in RISERS]
    return made


def boxes(level):
    """Five cases and two valve blocks, which the low band runs in and out of."""
    made = []
    for side, y, length, case in BOXES:
        at = (side * (WALL_X - BOX_DEPTH / 2), y, BOX_Z)
        made.append(liner.crate(at, (length, BOX_HEIGHT, BOX_DEPTH), (-side, 0, 0), level, plugs=3, material=case))
    for side, y, length in VALVES if level.fair else ():
        at = (side * (WALL_X - 0.026), y, BOX_Z)
        made.append(liner.manifold(at, (length, 0.095, 0.042), (-side, 0, 0), level))
    return made


def _low_band(side, level):
    made = []
    for index, (z, radius, material) in enumerate(LOW_LINES if level.fair else LOW_LINES[:2]):
        x = side * (WALL_X - 0.0105)
        start, end = FRONT_Y - 0.05 * index, AFT_Y + 0.04 * index
        points = [(x, start, z + 0.24), (x, start, z), (x, end, z), (x, end, z + 0.20)]
        made.append(parts.pipe(points, radius, level, 0.03, material, ends=False))
    # It sags a little between the clamps, as cable does
    stations = np.arange(FRONT_Y - 0.10, AFT_Y, -CLAMP_PITCH / 2)[:: 1 if level.fine else 4]
    path = [(side * (WALL_X - 0.0145), y, LOOM_Z - 0.006 * (index % 2)) for index, y in enumerate(stations)]
    made.append(kit.tube(path, LOOM_RADIUS, "Wire_Loom", 6 if level.fine else 4))
    if level.fair:
        for index, (z, radius, _) in enumerate(LOW_LINES[:3]):
            for y in (2.02, 0.80, -0.62, -1.96):
                at = (side * (WALL_X - 0.0105), y - 0.05 * index, z)
                made.append(bay_fittings.colour_band(at, (0, 1, 0), radius, (kit.AMBER, kit.BLUE, kit.RED)[index]))
        for y in np.arange(FRONT_Y - 0.10, AFT_Y, -CLAMP_PITCH):
            made.append(kit.box((0.021, 0.015, 0.112), "Metal_Dark", 0).moved(side * (WALL_X - 0.0105), y, -0.670))
    return made


def _duct(side, level):
    """The air that cools the stores, over their fins."""
    x = side * (WALL_X - DUCT_RADIUS - 0.006)
    start, end = FRONT_Y - 0.16, AFT_Y + 0.16
    made = [kit.tube([(x, start, DUCT_Z), (x, end, DUCT_Z)], DUCT_RADIUS, "Metal_Steel", level.round(12))]
    if level.fine:
        for y in np.arange(start - 0.10, end, -CLAMP_PITCH):
            band = kit.lathe([(-0.008, DUCT_RADIUS + 0.0025), (0.008, DUCT_RADIUS + 0.0025)], "Metal_Steel", 9)
            made.append(band.at(kit.along((x, y, DUCT_Z), (0, 1, 0))))
    return made


def _riser(side, y, level):
    x = side * (WALL_X - 0.0085)
    band = kit.RED if side > 0 else kit.BLUE
    points = [(x, y, LOW_LINES[0][0]), (x, y, -0.47), (x, y - 0.11, -0.41), (x, y - 0.11, DUCT_Z)]
    return parts.pipe(points, 0.0052, level, 0.03, "Metal_Steel", band)
