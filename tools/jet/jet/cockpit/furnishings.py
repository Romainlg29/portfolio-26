"""What fills the bare paint round the pilot: covers, lines, vents and grilles.

None of it is a control, and none of it is written on. It is made at level 1
too, which is the one a headset shows from an arm's length.
"""

import numpy as np

from . import dashboard, layout
from .fittings import corner_places, screws
from .solids import basis, box, lathe, mirror_x, prism, round_rectangle, tube

# On the consoles, between the panels and the wall: side, start, end, kind
STRIP_X, STRIP_WIDTH = 0.508, 0.070
STRIP = (
    (-1, 3.445, 3.625, "plain"),
    (-1, 3.640, 3.880, "louvred"),
    (-1, 3.895, 4.160, "plain"),
    (1, 3.425, 3.500, "plain"),
    (1, 3.690, 3.885, "louvred"),
    (1, 3.900, 4.160, "plain"),
)
COVER_THICKNESS = 0.0032
LINES = ((0.011, 0.0062, "Hose_Rubber"), (0.026, 0.0045, "Metal_Titanium"))
LINES_AFT_Y, LINES_FRONT_Y = 3.43, 4.165
SADDLES = (3.50, 3.68, 3.86, 4.04)
VENT_X, VENT_RADIUS = 0.508, 0.025
GRILLE_X, GRILLE_Z, GRILLE_SIZE = 0.480, 0.600, (0.080, 0.150)


def add(part, detail):
    if detail.is_far:
        return
    for side, start, end, kind in STRIP:
        _cover(part, side, start, end, kind == "louvred", detail)
    _lines(part, detail)
    _canopy_housing(part, detail)
    for side in (-1, 1):
        _vent(part, side, detail)
    _grilles(part, detail)


def _slats(part, spot, places, size, detail):
    """Dark slots, each under the lip that throws its air aside."""
    width, tall = size
    for x, y, lift in places:
        slot = box((width, tall, 0.0008), (x, y, lift + 0.0002))
        part.add(slot.at(spot), "Panel_Black")
        lip = box((width + 0.002, tall * 0.5, 0.0022), (x, y + tall * 0.62, lift + 0.0009), 0.0006, detail.fine_bevel)
        part.add(lip.at(spot), "Cockpit_MetalDark")


def _cover(part, side, start, end, is_louvred, detail):
    """A plate over the console's lid, held down all round."""
    length = end - start
    spot = basis((side * STRIP_X, (start + end) / 2, layout.CONSOLE_Z), (1, 0, 0), (0, 1, 0))
    outline = round_rectangle(STRIP_WIDTH, length, 0.007, detail.pick(3, 1, 1))
    part.add(prism(outline, COVER_THICKNESS, 0.0009, detail.fine_bevel).at(spot), "Cockpit_MetalDark")
    between = max(round(length / 0.085) - 1, 0)
    places = corner_places(STRIP_WIDTH, length, 0.0075, COVER_THICKNESS - 0.0002, between)
    screws(part, spot, places, detail, 0.0031, "Metal_Steel")
    if is_louvred:
        count = int((length - 0.05) / 0.013)
        rows = [(0, (index - (count - 1) / 2) * 0.013, COVER_THICKNESS) for index in range(count)]
        _slats(part, spot, rows, (STRIP_WIDTH - 0.028, 0.0050), detail)


def _lines(part, detail):
    """A harness and a pipe where the consoles meet the walls, in saddles."""
    y = np.linspace(LINES_AFT_Y, LINES_FRONT_Y, detail.pick(14, 5, 0))
    wall = layout.clear_half_width(y) - 0.004
    for off, radius, material in LINES:
        path = np.column_stack([wall - off, y, np.full_like(y, layout.CONSOLE_Z + radius + 0.0015)])
        line = tube(path, radius, detail.sides(10))
        part.add(line, material)
        part.add(mirror_x(line), material)
    for at in SADDLES:
        x = float(layout.clear_half_width(at)) - 0.004 - 0.017
        saddle = box((0.036, 0.013, 0.0155), (x, at, layout.CONSOLE_Z + 0.0075), 0.0025, detail.fine_bevel)
        for each in (saddle, mirror_x(saddle)):
            part.add(each, "Cockpit_MetalDark")


def _canopy_housing(part, detail):
    """What the canopy's handle turns in: a step for its placard, and over it
    the gearbox its boss is bolted to."""
    wall = float(layout.clear_half_width(3.59)) + 0.001
    low = layout.CONSOLE_Z - 0.002
    for inner, start, end, bottom, top in (
        (0.4641, 3.520, 3.668, low, 0.4535),
        (0.4745, 3.526, 3.662, 0.450, 0.5080),
    ):
        size = (wall - inner, end - start, top - bottom)
        centre = ((wall + inner) / 2, (start + end) / 2, (top + bottom) / 2)
        part.add(box(size, centre, 0.004, detail.bevel), "Cockpit_Interior")
    face = basis((0.4745, 3.594, 0.479), (0, -1, 0), (0, 0, 1))
    screws(part, face, corner_places(0.122, 0.050, 0.008, 0.0002), detail, 0.0030, "Metal_Steel")


def _vent(part, side, detail):
    """An air outlet on the climb to the screen: a ring round a slotted ball."""
    spot = layout.rise_matrix(side * VENT_X, layout.RISE_LENGTH / 2)
    r = VENT_RADIUS
    sides = detail.pick(28, 14, 0)
    ring = [(r, 0), (r, 0.0050), (r - 0.0018, 0.0068), (r - 0.0050, 0.0068), (r - 0.0062, 0.0030)]
    part.add(lathe(ring, sides, cap_end=False).at(spot), "Cockpit_MetalDark")
    ball = [(r - 0.0060, 0.0030), (r - 0.0105, 0.0062), (r - 0.0170, 0.0080)]
    part.add(lathe(ball, sides).at(spot), "Cockpit_Interior")
    for across in (-0.0055, 0.0, 0.0055):
        slot = box((0.022 - abs(across) * 1.2, 0.0028, 0.0060), (0, across, 0.0060))
        part.add(slot.at(spot), "Panel_Black")


def _grilles(part, detail):
    """The avionics' air, through the wall that closes the panel on each side."""
    y = float(dashboard.front_y(GRILLE_X, detail))
    along = float(dashboard.front_y(GRILLE_X + 0.01, detail)) - float(dashboard.front_y(GRILLE_X - 0.01, detail))
    width, height = GRILLE_SIZE
    for side in (-1, 1):
        spot = basis((side * GRILLE_X, y - 0.0008, GRILLE_Z), (1, side * along / 0.02, 0), (0, 0, 1))
        outline = round_rectangle(width, height, 0.008, detail.pick(3, 1, 1))
        part.add(prism(outline, 0.0040, 0.0010, detail.fine_bevel, bottom=-0.004).at(spot), "Cockpit_MetalDark")
        screws(part, spot, corner_places(width, height, 0.008, 0.0038), detail, 0.0030, "Metal_Steel")
        rows = [(0, (index - 4) * 0.0135, 0.0040) for index in range(9)]
        _slats(part, spot, rows, (width - 0.026, 0.0055), detail)
