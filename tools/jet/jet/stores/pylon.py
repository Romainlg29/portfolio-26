"""The blade a wing's store hangs from: thin, raked, with its ejector inside.

Its origin goes on the wing's skin. Its root stands on a little into the wing,
whose skin is not quite level.
"""

import numpy as np

from ..gear import kit, parts
from . import surface
from .pieces import PAINT

# From the wing's skin to the tops of the store's lugs
HEIGHT = 0.30
ROOT_Z, FOOT_Z = 0.045, -0.262
HALF_WIDTH = 0.054
COAT = (0.17, 0.176, 0.19)
# station of the nose and of the tail at the wing's skin, and at the foot
SKIN_ENDS, FOOT_ENDS = (0.86, -1.02), (0.50, -0.74)
NOSE_LENGTH, TAIL_LENGTH = 0.30, 0.42
RACK_HALF, RACK_Y = 0.52, -0.12
LUGS_Y = (-0.18, 0.18)


def build(level):
    made = [_blade(level), *_rack(level)]
    if level.fair:
        made += _braces()
    if level.fine:
        for side in (-1, 1):
            made += [*_panels(side), *_stencils(side)]
        made += _connector(level)
    return kit.join(made), {"length_m": round(SKIN_ENDS[0] - SKIN_ENDS[1], 2), "height_m": HEIGHT}


def _ends(z):
    share = z / FOOT_Z
    return [skin + (foot - skin) * share for skin, foot in zip(SKIN_ENDS, FOOT_ENDS)]


def _outline(z, inwards=0.0):
    """Flat sides that close to an edge at the nose and at the tail."""
    nose, tail = _ends(z)
    w = HALF_WIDTH - inwards
    right = [(0.004, nose - inwards), (w * 0.62, nose - NOSE_LENGTH * 0.52), (w, nose - NOSE_LENGTH),
             (w, tail + TAIL_LENGTH), (w * 0.60, tail + TAIL_LENGTH * 0.48), (0.004, tail + inwards)]
    points = [*right, *[(-x, y) for x, y in right[::-1]]]
    return np.column_stack([points, np.full(len(points), z)])


def _blade(level):
    rings = [_outline(ROOT_Z), _outline(FOOT_Z + 0.012)]
    if level.fair:
        rings.append(_outline(FOOT_Z + 0.004, 0.003))
    rings.append(_outline(FOOT_Z, 0.011))
    return kit.loft(rings, PAINT, crease_degrees=30).tinted(COAT)


def _rack(level):
    """The ejector in the foot: its beam, its hooks and its two pistons."""
    low, high = -HEIGHT + 0.012, FOOT_Z + 0.004
    section = [(-0.024, low), (0.024, low), (0.034, low + 0.009), (0.034, high), (-0.034, high), (-0.034, low + 0.009)]
    made = [kit.loft([[(x, RACK_Y + y, z) for x, z in section] for y in (-RACK_HALF, RACK_HALF)], "Metal_Dark")]
    if level.fair:
        for end in (-1, 1):
            ramp = [(end * RACK_HALF, low + 0.004), (end * (RACK_HALF + 0.09), high - 0.004), (end * RACK_HALF, high)]
            made.append(kit.prism(ramp, 0.062, "Metal_Dark", bevel=0).at(kit.along((0, RACK_Y, 0), (1, 0, 0), (0, 1, 0))))
    if not level.fair:
        return made
    for y in LUGS_Y:
        made.append(kit.box((0.020, 0.050, 0.030), "Metal_Steel", 0).moved(0, y, -HEIGHT + 0.0155))
        made.append(kit.lathe([(-0.002, 0), (-0.002, 0.018), (0.004, 0.018), (0.004, 0.011), (0.03, 0.011)], "Metal_Steel", 9).moved(0, y * 1.75, -HEIGHT))
    return made


def _braces():
    """Arms whose screws steady the store on both sides."""
    made = []
    for y in LUGS_Y:
        for side in (-1, 1):
            arm = kit.beam((side * 0.030, y, FOOT_Z + 0.016), (side * 0.070, y, -HEIGHT + 0.022), (0, 1, 0), (0.014, 0.044), (0.012, 0.026), "Metal_Dark", 0.2, True)
            screw = kit.lathe([(-0.022, 0), (-0.022, 0.011), (-0.016, 0.011), (-0.016, 0.0045), (0.016, 0.0045), (0.016, 0.008), (0.022, 0.008), (0.022, 0)],
                              "Metal_Steel", 6).at(kit.along((side * 0.068, y, -HEIGHT + 0.010), (side * 0.30, 0, 1)))
            made += [arm, screw]
    return made


def _side(side, y, z):
    """A place on one flat side, read from beside it."""
    return surface.flat((side * HALF_WIDTH, y, z), (0, side, 0), (0, 0, 1))


def _panels(side):
    made = surface.panel(_side(side, 0.0, -0.125), 0.46, 0.13, 0.014)
    made += surface.panel(_side(side, -0.42, -0.125), 0.22, 0.13, 0.014)
    # The row that holds the blade to the wing's spar, inside its fairing
    spots = np.column_stack([np.linspace(-0.50, 0.50, 13) * side, np.zeros(13)])
    made.append(kit.dome(_side(side, 0.0, -0.034)(spots, 0), np.tile((side, 0.0, 0.0), (13, 1)), 0.0055, "Metal_Steel", 6))
    made += surface.panel(_side(side, 0.36, -0.140), 0.10, 0.07, 0.010)
    # A safety pin's hole, ringed
    made.append(kit.lathe([(-0.002, 0.016), (0.002, 0.015), (0.002, 0.008), (-0.002, 0.007)], "Metal_Steel", 12).at(
        kit.along((side * HALF_WIDTH, -0.27, -0.222), (side, 0, 0))))
    return made


def _stencils(side):
    return [
        surface.words(_side(side, 0.0, -0.110), "HARDPOINT", 0.030),
        surface.words(_side(side, 0.0, -0.152), "MAX 1200 KG", 0.018),
        surface.words(_side(side, -0.42, -0.125), "EJECTOR", 0.018),
        surface.words(_side(side, -0.14, -0.222), "SAFETY PIN", 0.014, kit.AMBER),
        surface.words(_side(side, 0.24, -0.222), "NO STEP", 0.014),
    ]


def _connector(level):
    """The store's cable, from the blade's foot to its plug on the rack."""
    y = RACK_Y - RACK_HALF + 0.06
    made = [kit.box((0.040, 0.070, 0.018), "Metal_Steel", 0.003).moved(0, y - 0.09, FOOT_Z - 0.006)]
    path = [(0.012, y - 0.10, FOOT_Z - 0.012), (0.018, y - 0.06, FOOT_Z - 0.036), (0.020, y + 0.02, FOOT_Z - 0.030), (0.030, y + 0.07, FOOT_Z - 0.012)]
    made.append(kit.tube(kit.curve(path, 3), 0.0055, "Metal_Dark", 6))
    made += [parts.bolt((x, y - 0.09, FOOT_Z - 0.015), (0, 0, -1), 0.005, washer=False) for x in (-0.012,)]
    return made
