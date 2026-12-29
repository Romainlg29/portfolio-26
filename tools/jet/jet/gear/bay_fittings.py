"""What tells a bay's size from close by: covers, placards, lamps and stencils.

All of it is cheap enough for level 1, which is what a headset shows, and lies
flat: the stores' fins come within 30 mm of the walls.
"""

import numpy as np

from .. import openings
from . import dressing, kit, liner, parts
from .liner import FRAME

BAY = openings.WEAPON_BAY
WALL_X = BAY["half_width"] + 0.012
FIRST_FRAME_Y, FRAME_PITCH = 3.395, 0.418
WALL_MIDDLE_Z = -0.455
# Which panes between the walls' frames have a cover, and which a placard: those
# that a riser of `bay_walls` crosses have neither
COVERED = {1: (0, 3, 5, 8, 11), -1: (1, 4, 7, 10, 12)}
PLACARDED = {1: (2, 7, 13), -1: (0, 5, 8, 11)}
COVER_SIZE = (0.250, 0.165, 0.006)
# The page's `BAY_LAMPS` light the bay from here
LAMPS = tuple((-0.36 if index % 2 == 0 else 0.36, 3.2 - index * 0.62) for index in range(10))
LAMP_SIZE = (0.150, 0.056, 0.030)
# As new as it is, warm behind its glass
LENS = (1.0, 0.97, 0.88)
STENCIL = (0.80, 0.80, 0.76)


def _pane_y(index):
    return FIRST_FRAME_Y - FRAME_PITCH * (index + 0.5)


def walls(level):
    """Access covers and placards between the frames of both side walls."""
    made = []
    for side in (-1, 1):
        away = (-side, 0, 0)
        for index in COVERED[side]:
            at = (side * (WALL_X - COVER_SIZE[2] / 2), _pane_y(index), WALL_MIDDLE_Z)
            made.append(cover(at, away, (0, 1, 0), COVER_SIZE, level))
        for index in PLACARDED[side]:
            at = (side * (WALL_X - 0.0012), _pane_y(index), WALL_MIDDLE_Z)
            is_warning = index % 5 == 0
            color = dressing.WARNING if is_warning else dressing.CREAM
            made.append(dressing.placard(at, away, (0, 0, 1), 0.070, 0.130, color, rows=3 if is_warning else 5))
    return made


def cover(centre, away, forward, size, level, material=FRAME):
    """A plate with cut corners, its fasteners, a pull and a stencilled number."""
    length, width, thick = size
    outline = kit.rounded(_rectangle(length, width), 0.018, 1, closed=True)
    made = [kit.prism(outline, thick, material, bevel=0.0012 if level.fine else 0)]
    top = thick / 2
    x, y = length / 2 - 0.014, width / 2 - 0.014
    heads = [(a * x, b * y, top) for a in (-1, 1) for b in (-1, 1)]
    if level.fine:
        heads += [(a * x, 0, top) for a in (-1, 1)] + [(a * x / 3, b * y, top) for a in (-1, 1) for b in (-1, 1)]
    made.append(kit.dome(heads, [(0, 0, 1)] * len(heads), 0.0046, "Metal_Steel", 6 if level.fine else 4))
    made.append(stencil(length * 0.42, width * 0.20, 1).moved(-length * 0.16, width * 0.22, top + 0.0006))
    return kit.join(made).at(kit.along(centre, away, forward))


def _rectangle(length, width):
    x, y = length / 2, width / 2
    return [(-x, -y), (x, -y), (x, y), (-x, y)]


def stencil(length, height, rows, color=STENCIL):
    """Words sprayed on, too small to read, facing +Z and reading along +X."""
    words = dressing.lettering(height, length, rows, color)
    turn = np.array([[0, 1.0, 0, 0], [-1.0, 0, 0, 0], [0, 0, 1.0, 0], [0, 0, 0, 1.0]])
    return words.at(turn)


def lamps(level):
    """A sealed lamp in a cage under the roof wherever the page has its light."""
    length, width, tall = LAMP_SIZE
    made = []
    for x, y in LAMPS:
        lamp = [
            kit.box((length, width, tall), "Metal_Dark", 0.003 if level.fine else 0),
            kit.box((length * 0.84, width * 0.66, 0.008), "Gear_White", 0).moved(z=tall / 2 + 0.003).tinted(LENS),
        ]
        bars = (-0.30, 0.0, 0.30) if level.fine else (0.0,)
        for share in bars:
            lamp.append(kit.box((0.005, width * 0.92, 0.012), "Metal_Dark", 0).moved(length * share, 0, tall / 2 + 0.005))
        # Off the roof by the frames' depth, on its bracket
        z = BAY["roof_z"] - 0.046 - tall / 2
        lamp.append(kit.box((0.030, width * 0.7, 0.046), "Metal_Dark", 0).moved(z=-tall / 2 - 0.023))
        made.append(kit.join(lamp).at(kit.along((x, y, z), (0, 0, -1), (0, 1, 0))))
    return made


def door(leaf, level, ys, arms):
    """A harness over the ribs, and what is written between them, clear of the
    hinges' arms at their stations."""
    line = np.linspace(ys[0] - 0.10, ys[-1] + 0.10, 18 if level.fine else 10)
    path = [leaf.back(leaf.x(0.70, y), y) + leaf.normal(leaf.x(0.70, y), y) * 0.036 for y in line]
    made = [kit.tube(path, 0.0058, "Wire_Loom", 6 if level.fine else 4)]
    middles = (ys[:-1] + ys[1:]) / 2
    for index, middle in enumerate(middles[1::2]):
        # Beside the bead that runs down the middle
        y = max((middle - 0.09, middle + 0.09), key=lambda at: min(abs(at - arm) for arm in arms))
        color, rows = ((dressing.WARNING, 2), (dressing.CREAM, 4))[index % 2]
        made.append(_on_door(leaf, 0.50, y, color, rows))
    return made


def _on_door(leaf, share, y, color, rows):
    x = leaf.x(share, y)
    normal = leaf.normal(x, y)
    return dressing.placard(leaf.back(x, y) + normal * 0.0016, normal, (leaf.side, 0, 0), 0.050, 0.085, color, rows)


def well(level, places):
    """Placards for a wheel well, each a place and the way it faces."""
    return [
        dressing.placard(at, away, (0, 0, 1), 0.050, 0.090, dressing.WARNING if index % 3 == 0 else dressing.CREAM, 3)
        for index, (at, away) in enumerate(places)
    ] if level.fair else []


def colour_band(position, along, radius, color):
    """Tape round a pipe that says what runs in it."""
    ring = kit.lathe([(-0.011, radius * 1.12), (0.011, radius * 1.12)], "Gear_White", 5).tinted(color)
    return ring.at(kit.along(position, along))
