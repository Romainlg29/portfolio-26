"""The marks set down one by one on the skin: hatches and stencils, unevenly, as
on a real jet. In planform metres, as `panels`' seams are.
"""

import numpy as np

from .. import openings, shape
from . import layout

LETTER_HEIGHT, ROW_PITCH = 0.009, 0.022


def _lean(x, y, upper):
    """How much of a length across the skin is left in plan: a mark on a flank
    drawn as wide as in plan would run down it as a long diamond."""
    height, step = shape.nacelle_deck_z if upper else shape.lower_z, 0.02
    rise = float(height(x + step, y) - height(x - step, y)) / (2 * step)
    return 1 / np.hypot(1, rise)


def _sweep(y, z):
    """How fast the forebody's flank runs outboard along the jet at a height:
    what is to look level there has to follow it."""
    across, step = openings._x_at_height(z), 0.05
    return (across(y + step) - across(y - step)) / (2 * step)


# x, y, width, length, corner cut
UPPER_HATCHES = (
    (0.98, 0.62, 0.20, 0.30, 0.04), (-1.02, 0.30, 0.16, 0.22, 0.04), (1.12, -2.20, 0.24, 0.24, 0.05),
    (-1.10, -1.75, 0.18, 0.30, 0.04), (2.95, -4.75, 0.17, 0.17, 0.05), (-2.95, -4.75, 0.17, 0.17, 0.05),
    (4.15, -3.55, 0.15, 0.22, 0.04), (-4.05, -2.55, 0.15, 0.22, 0.04), (0.46, 6.46, 0.14, 0.18, 0.03),
    (-0.48, 6.40, 0.12, 0.24, 0.03), (0.86, 4.35, 0.22, 0.16, 0.03), (-0.90, 4.55, 0.16, 0.16, 0.03),
    (5.55, -5.10, 0.14, 0.14, 0.04), (-5.62, -4.95, 0.14, 0.20, 0.04), (0.30, -4.65, 0.12, 0.34, 0.03),
    (0.60, 5.84, 0.10, 0.14, 0.02), (-0.68, 5.60, 0.12, 0.16, 0.02), (0.44, 7.22, 0.09, 0.12, 0.02),
    (-0.84, 3.05, 0.13, 0.20, 0.03), (1.16, 3.12, 0.16, 0.12, 0.03), (-1.14, 2.62, 0.14, 0.22, 0.03),
    (2.05, -0.30, 0.18, 0.36, 0.04), (-2.05, -0.85, 0.18, 0.26, 0.04), (3.05, -0.95, 0.16, 0.16, 0.04),
)
LOWER_HATCHES = (
    (0.62, 6.72, 0.14, 0.24, 0.03), (-0.66, 6.55, 0.18, 0.18, 0.03), (0.72, 5.88, 0.20, 0.30, 0.04),
    (-0.86, 5.36, 0.15, 0.17, 0.03), (0.90, 2.05, 0.26, 0.34, 0.05), (-0.92, 1.75, 0.20, 0.26, 0.04),
    (1.62, 2.05, 0.16, 0.34, 0.03), (-1.62, 0.30, 0.16, 0.34, 0.03), (0.78, -0.95, 0.20, 0.30, 0.04),
    (-0.80, -1.70, 0.20, 0.30, 0.04), (0.72, -4.55, 0.34, 0.42, 0.07), (-0.72, -4.45, 0.34, 0.42, 0.07),
    (0.74, -6.30, 0.26, 0.30, 0.05), (-0.70, -6.42, 0.30, 0.26, 0.05), (2.90, -3.40, 0.18, 0.18, 0.05),
    (-3.05, -2.10, 0.18, 0.26, 0.05), (4.25, -3.95, 0.16, 0.16, 0.04), (-4.30, -4.10, 0.16, 0.16, 0.04),
    (0.58, 5.35, 0.12, 0.12, 0.03), (-0.56, 5.95, 0.12, 0.16, 0.03),
)


# Leaning more than this, a place below is on a flank
FLANK_LEAN = 0.75


def hatches(upper):
    """Small access panels as closed outlines with cut corners."""
    for x, y, width, length, cut in UPPER_HATCHES if upper else LOWER_HATCHES:
        lean = _lean(x, y, upper)
        w, h, across = width / 2 * lean, length / 2, cut * lean
        outline = np.array(
            [
                (-w + across, h), (w - across, h), (w, h - cut), (w, -h + cut),
                (w - across, -h), (-w + across, -h), (-w, -h + cut), (-w, h - cut),
            ]
        )
        if not upper and lean < FLANK_LEAN:
            outline[:, 0] += outline[:, 1] * _sweep(y, float(shape.lower_z(x, y))) * np.sign(x)
        yield outline + (x, y)


# x, y, half width, half length, corner cut: antennas under the skin itself, on
# the right half and again on the left
UPPER_AERIALS = ((0.89, 5.36, 0.07, 0.24, 0.04), (1.14, -0.10, 0.16, 0.30, 0.07), (1.20, -4.76, 0.14, 0.24, 0.06))
LOWER_AERIALS = ((0.62, 6.12, 0.10, 0.20, 0.05), (0.92, 0.62, 0.15, 0.20, 0.06), (0.46, -5.86, 0.12, 0.26, 0.06))


def aerials(upper):
    """The conformal antennas' panels as closed outlines, both sides."""
    for x, y, w, h, cut in UPPER_AERIALS if upper else LOWER_AERIALS:
        outline = np.array([(0, h), (w, h - cut), (w, cut - h), (0, -h), (-w, cut - h), (-w, h - cut)])
        for side in (1, -1):
            middle = np.array((side * x, y))
            yield outline * (_lean(*middle, upper), 1) + middle


# The plate that closes a wing's hardpoint: narrower than a pylon, which hides it
PLATE_WIDTH, PLATE_LENGTH, PLATE_CUT = 0.090, 0.92, 0.030
LUGS_Y, PLUG_RADIUS = (-0.18, 0.18), 0.022


def hardpoint_plates():
    """For each wing's hardpoint: its plate's outline, the screws round it and
    the plugs in the holes a pylon's bolts go to."""
    w, h, cut = PLATE_WIDTH / 2, PLATE_LENGTH / 2, PLATE_CUT
    outline = np.array([(0, h), (w, h - cut * 2), (w, -h + cut * 2), (0, -h), (-w, -h + cut * 2), (-w, h - cut * 2)])
    rows = [(side * (w - 0.014), y) for side in (-1, 1) for y in np.linspace(-0.36, 0.36, 7)]
    screws = np.array([*rows, (0, h - 0.035), (0, 0.035 - h)])
    turn = np.linspace(0, 2 * np.pi, 16, endpoint=False)
    ring = PLUG_RADIUS * np.column_stack([np.cos(turn), np.sin(turn)])
    for x, y in layout.WING_HARDPOINTS:
        for side in (1, -1):
            middle = np.array((side * x, y))
            yield outline + middle, screws + middle, [ring + middle + (0, each) for each in LUGS_Y]


def stencils(upper):
    """Lines of tiny marks near what a ground crew reads: x, y, length, rows."""
    if upper:
        return (
            (0.94, 4.72, 0.13, 2), (-0.96, 4.84, 0.13, 2), (0.50, 6.22, 0.10, 2), (1.02, 0.35, 0.16, 3),
            (-1.02, 0.12, 0.14, 2), (3.05, -4.95, 0.12, 2), (-3.05, -4.95, 0.12, 2), (2.60, -0.2, 0.18, 2),
            (-2.60, -0.2, 0.18, 2), (0.84, 3.30, 0.16, 3), (-0.99, 3.42, 0.16, 3), (4.30, -3.8, 0.11, 2),
        )
    return (
        (0.92, 1.80, 0.16, 3),
        (-0.92, 1.56, 0.14, 2), (1.40, 2.45, 0.15, 2), (-1.40, 2.45, 0.15, 2), (0.80, -4.90, 0.14, 2),
        (0.60, -0.40, 0.12, 2), (-0.62, 3.60, 0.12, 2), (1.95, -0.6, 0.16, 2), (-1.95, -0.6, 0.16, 2),
    )

# On the flanks, a side at a time: station, height, what it is. Read from beside
# the jet, so their lines run along it
FLANK_MARKS = {
    1: (
        (6.94, -0.29, "arrow"), (6.10, -0.34, "box"), (5.92, -0.10, "note"), (5.74, -0.30, "ring"),
        (5.32, -0.24, "note"), (5.02, -0.44, "box"), (2.62, -0.52, "note"), (1.45, -0.30, "arrow"), (0.62, -0.54, "box"),
    ),
    -1: (
        (6.98, -0.27, "arrow"), (6.60, -0.10, "note"), (6.06, -0.34, "box"), (5.76, -0.31, "ring"),
        (5.42, -0.29, "note"), (5.02, -0.56, "note"), (2.55, -0.54, "box"), (1.30, -0.30, "arrow"), (0.55, -0.52, "note"),
    ),
}
FLANK_VALUE = 140
# Ahead of here the crew reads the upper skin from beside the jet as well
READ_BESIDE_Y = 3.0


def draw_stencils(marks, upper, random):
    """Everything there is to read on one skin."""
    for x, y, length, rows in stencils(upper):
        side = np.sign(x)
        for row in range(rows):

            def place(at, down=row * ROW_PITCH):
                if upper and y > READ_BESIDE_Y:
                    return x + side * down, y + side * at
                return x + at, y - down

            _words(marks, place, length, row, upper, random, 150)
    if not upper:
        for side, each in FLANK_MARKS.items():
            for y, z, kind in each:
                _flank_mark(marks, side, y, z, kind, random)


def _words(marks, place, length, row, upper, random, value):
    """A row of unreadable ticks the size of lettering."""
    at, end = 0.0, length * (1 if row == 0 else random.uniform(0.5, 0.95))
    while at < end:
        width = random.uniform(0.004, 0.011)
        marks.line(np.array([place(at), place(at + width)]), upper, LETTER_HEIGHT, value)
        at += width + random.choice([0.004, 0.004, 0.012])


def _flank_mark(marks, side, y, z, kind, random):
    """A stencil about a point of the flank, in metres along the jet and up."""
    across = openings._x_at_height(z)(y)
    lean, sweep = _lean(across, y, False), _sweep(y, z)

    def place(along, up):
        # Its first letter is forward on the left side, aft on the right
        return side * (across + up * lean + side * along * sweep), y + side * along

    def shape_(points, width=0.005):
        marks.line(np.array([place(*each) for each in points]), False, width, FLANK_VALUE, closed=True)

    if kind == "box":
        shape_([(-0.085, 0.045), (0.085, 0.045), (0.085, -0.045), (-0.085, -0.045)])
    elif kind == "arrow":
        shape_([(-0.035, -0.075), (0.035, -0.075), (0.0, -0.125)])
    elif kind == "ring":
        turn = np.linspace(0, 2 * np.pi, 20, endpoint=False)
        shape_(np.column_stack([0.036 * np.cos(turn), 0.036 * np.sin(turn) - 0.090]))
    rows, length = (2, 0.13) if kind != "note" else (3, 0.17)
    for row in range(rows):
        up = ((rows - 1) / 2 - row) * ROW_PITCH
        _words(marks, lambda at, u=up: place(at - length / 2, u), length, row, False, random, FLANK_VALUE)
