"""What shows of the frames under the forebody's skin: rows of large screws
with worn heads; and the louvred vent on the intakes' flanks. In planform
metres, on the right side, as `panels`' seams are."""

import numpy as np

from .. import openings, shape
from . import atlas, canopy, markings, sheet

# Heads of 10 mm, which are still there from eight metres off
HEAD_RADIUS, SLOT_RADIUS, HEAD_HEIGHT, PITCH = 0.0052, 0.0024, 0.00018, 0.062
# Station, and how far apart its two rows are: a splice has two
FRAMES = ((7.20, 0.0), (6.62, 0.034), (5.80, 0.0), (5.22, 0.034), (4.72, 0.0))
AFT_FRAMES = ((2.86, 0.0), (1.42, 0.034), (0.10, 0.0))
AFT_FROM_X = 1.34
CLEARANCE = 0.035
# The vent: its station, its height, its length along the jet and its slats
VENT = {"y": 1.78, "z": -0.38, "length": 0.34, "height": 0.13, "slats": 7}


def screw_rows(upper):
    """Each frame's screws on the right half, clear of every door and hatch."""
    frames = FRAMES if upper else FRAMES + AFT_FRAMES
    for station, apart in frames:
        for y in (station - apart / 2, station + apart / 2) if apart else (station,):
            points = _evenly(_start_x(y, upper), float(shape.edge_x(y)) - 0.045, y, upper)
            yield points[_is_clear(points, upper)]


def _start_x(y, upper):
    if not upper:
        return AFT_FROM_X if y < 4 else 0.05
    skirt = canopy.SKIRT
    return max(0.05, float(np.interp(-y, -skirt[:, 1], skirt[:, 0], left=0)) + 0.05 * (y < skirt[0, 1]))


def _evenly(start, end, y, upper):
    """Points across the skin, one pitch apart along it."""
    x = np.linspace(start, end, 400)
    length = atlas.arc_length(x, np.full(400, y), upper)
    count = int((length[-1] - length[0]) / PITCH)
    at = length[0] + PITCH * (np.arange(count) + 0.5)
    return np.column_stack([np.interp(at, length, x), np.full(count, y)])


def _is_clear(points, upper):
    """Not on a door's gap, in an opening or on a small hatch."""
    if upper:
        holes = [openings.door_outline("Gun")]
    else:
        holes = [openings.well_outline("Nose"), openings.door_outline("Ladder") * (-1, 1)]
    holes += [each * (np.sign(each[:, 0].mean()), 1) for each in markings.hatches(upper)]
    clear = np.ones(len(points), bool)
    for hole in holes:
        clear &= ~sheet.inside(sheet.offset_polygon(hole, CLEARANCE), points)
    return clear


def vent():
    """The vent's outline and the slots between its slats, as closed loops."""
    y, half, tall = VENT["y"], VENT["length"] / 2, VENT["height"] / 2
    outline = _on_flank([(-half, -tall), (half, -tall), (half, tall), (-half, tall)], y)
    slots = []
    for middle in np.linspace(-half, half, VENT["slats"] * 2 + 1)[1::2]:
        # They lean aft, as the air that leaves them does
        lean, wide = 0.030, 0.010
        slots.append(_on_flank(
            [(middle - wide - lean, -tall * 0.78), (middle + wide - lean, -tall * 0.78),
             (middle + wide, tall * 0.78), (middle - wide, tall * 0.78)], y))
    return outline, slots


def _on_flank(corners, y):
    """Corners given along the jet and up, laid on the intake's flank."""
    laid = []
    for along, up in corners:
        x = np.linspace(1.3, float(shape.edge_x(y + along)) - 0.02, 400)
        heights = shape.lower_z(x, np.full(400, y + along))
        rising = np.maximum.accumulate(heights)
        laid.append((np.interp(VENT["z"] + up, rising, x), y + along))
    return np.array(laid)
