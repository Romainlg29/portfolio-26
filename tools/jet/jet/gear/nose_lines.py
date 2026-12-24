"""The hoses, wires and labels of the nose leg, each on the part that carries it.

In the leg's own frame, as `nose`: the angles go round the strut from the right
(0) towards forward (90).
"""

import numpy as np

from . import dressing, kit, parts

STRUT_RADIUS = 0.049
# Both sides of the front, clear of the jack and the lamps on the centre line
BUNDLES = {
    "left": ((126, 0.0085, kit.RED), (142, 0.0075, None), (157, 0.0070, kit.BLUE)),
    "right": ((40, 0.0075, None), (55, 0.0070, kit.AMBER)),
}
BOX = {"left": (142, (0.074, 0.076, 0.034), (3, 2)), "right": (47, (0.060, 0.052, 0.030), (2, 1))}
BOX_Z = -0.662
CLIPPED_Z = (-0.24, -0.40, -0.585)
LOOM_DEGREES = 108


def _way(degrees):
    return np.array((np.cos(np.radians(degrees)), np.sin(np.radians(degrees)), 0.0))


def _at(radius, degrees, z):
    return _way(degrees) * radius + (0, 0, z)


def on_strut(level):
    """All the folding cylinder carries: down its front, its back, and the labels."""
    made = [*_bundle("left", level), *_bundle("right", level), *_back_lines(level)]
    if level.fine:
        made += _loom(level) + _placards()
    return made


def _bundle(side, level):
    made = []
    middle, size, ports = BOX[side]
    top = BOX_Z + size[0] / 2 + 0.006
    for degrees, radius, band in BUNDLES[side][:: 1 if level.fine else 2]:
        near, away = STRUT_RADIUS + radius + 0.005, _way(degrees)
        into = middle + (degrees - middle) * 0.8
        path = [
            _at(0.118, degrees, 0.030), _at(0.098, degrees, -0.050), _at(near + 0.006, degrees, -0.150),
            _at(near, degrees, CLIPPED_Z[0]), _at(near, degrees, CLIPPED_Z[1]), _at(near + 0.013, degrees, -0.500),
            _at(near + 0.002, degrees, CLIPPED_Z[2]), _at(STRUT_RADIUS + 0.016, into, top),
        ]
        made.append(dressing.hose(path, radius, level, (3, 4, 6), [away] * len(path), band, level.fine, 3))
    centre = _at(STRUT_RADIUS + size[2] / 2 + 0.002, middle, BOX_Z)
    made.append(dressing.junction_box(centre, _way(middle), (0, 0, 1), size, level, ports))
    for index in range(ports[1] if level.fine else 0):
        made.append(_past_lamps(middle, middle + (index - (ports[1] - 1) / 2) * 22, size, level))
    return made


def _past_lamps(middle, degrees, size, level):
    """From a box over the swollen foot to the steered collar's edge."""
    low = BOX_Z - size[0] / 2 - 0.006
    path = [_at(STRUT_RADIUS + 0.016, middle + (degrees - middle) * 0.8, low), _at(0.071, degrees, low - 0.055),
            _at(0.0735, degrees, -0.815), _at(0.078, degrees, -0.900)]
    return dressing.hose(path, 0.0065, level, (2,), [_way(degrees)] * 4, steps=3)


def _back_lines(level):
    """The two hydraulic lines down the leg's back."""
    made = []
    for index, band in ((0, kit.RED), (1, kit.BLUE)):
        x = -0.022 + index * 0.044
        points = [(x * 2.6, -0.105, 0.03), (x * 1.6, -0.080, -0.06), (x, -0.074, -0.12), (x, -0.074, -0.18), (x, -0.057, -0.24),
                  (x, -0.057, -0.42), (x, -0.074, -0.46), (x, -0.074, -0.55), (x, -0.057, -0.59), (x, -0.055, -0.70)]
        made.append(parts.clipped_line(points, 0.0052, level, (0, -1, 0), 0.13, band=band))
    return made


def _loom(level):
    """The lamps' wires, down to their bracket."""
    way = _way(LOOM_DEGREES)
    path = [_at(r, LOOM_DEGREES, z)
            for r, z in ((0.074, -0.10), (0.058, -0.20), (0.057, -0.42), (0.073, -0.50), (0.058, -0.60), (0.064, -0.70), (0.088, -0.775))]
    return [parts.loom(path, 0.0065, level),
            *(parts.clip(_at(0.0575, LOOM_DEGREES, z), (0, 0, 1), way, 0.0065, level) for z in (-0.32, -0.62))]


def _placards():
    up = (0, 0, 1)
    return [
        dressing.placard(_at(STRUT_RADIUS + 0.001, degrees, z), _way(degrees), up, height, width, color, rows)
        for degrees, z, height, width, color, rows in (
            (180, -0.655, 0.060, 0.036, dressing.CREAM, 5), (78, -0.655, 0.030, 0.034, dressing.WARNING, 2),
            (8, -0.650, 0.060, 0.036, dressing.CREAM, 5), (205, -0.360, 0.045, 0.034, dressing.CREAM, 4),
        )
    ]


def on_axle(level, axle_z):
    """The wheels' sensor lines, hung from the collar and carried by the axle."""
    if not level.fair:
        return []
    made = []
    for degrees, turn, radius in ((131, 1, 0.0075), (47, -1, 0.0070)):
        path = [
            _at(0.076, degrees, -0.925), _at(0.086, degrees, -1.02), _at(0.108, degrees + turn * 12, -1.13),
            _at(0.092, degrees + turn * 30, -1.24), _at(0.054, degrees + turn * 38, -1.345), _at(0.050, degrees + turn * 40, -1.44),
            _at(0.046, degrees + turn * 42, axle_z + 0.060),
        ]
        made.append(dressing.hose(path, radius, level, (5,), [_way(degrees + turn * 38)] * 7, has_rubber=False))
    return made


def tow_fitting(level, z):
    """The bar's spool between two lugs ahead of the post, over the tyres."""
    if not level.fair:
        return []
    pin = [(-0.040, 0), (-0.040, 0.0115), (0.040, 0.0115), (0.040, 0)]
    made = [kit.lathe(pin, "Metal_Steel", level.round(12)).at(kit.along((0, 0.092, z), (1, 0, 0)))]
    if level.fine:
        for x in (-1, 1):
            made.append(parts.bolt((x * 0.040, 0.092, z), (x, 0, 0), 0.013, washer=False))
        made.append(dressing.shackle((0, 0.094, z), (1, 0, 0), (0, 0.75, -0.65), 0.020, level, 0.0055))
    return made
