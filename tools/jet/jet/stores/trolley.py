"""The low cart the stores come on."""

import numpy as np

from ..gear import kit, parts

# A store on the trolley: its axis's height, and where its saddles stand
CRADLE_AXIS_Z = 0.44
CRADLE_RADIUS = 0.092


def trolley(level):
    """A low cart: a welded frame, two saddles, four castors and a tow bar."""
    deck, half_width, half_length = 0.205, 0.29, 0.86
    steel = "Metal_Dark"
    bevel = 0.004 if level.fair else 0
    made = []
    for side in (-1, 1):
        made.append(kit.box((0.045, 2 * half_length, 0.075), steel, bevel).moved(side * half_width, 0, deck))
        made.append(kit.box((0.030, 2 * half_length - 0.12, 0.030), steel, bevel).moved(side * 0.13, 0, deck + 0.012))
    for y in (-0.83, -0.42, 0.0, 0.42, 0.83):
        made.append(kit.box((2 * half_width - 0.04, 0.050, 0.060), steel, bevel).moved(0, y, deck))
    for y in (-0.42, 0.42):
        made += _saddle(y, deck, level)
    for x in (-half_width, half_width):
        for y in (-0.72, 0.72):
            made += _castor(x, y, deck - 0.036, level)
    made += _tow_bar(half_length, deck, level)
    if level.fine:
        # A checkered tray for tools, a data plate and the screws of the frame
        made.append(kit.box((0.22, 0.36, 0.006), "Metal_Titanium", 0.0015).moved(0, 0.0, deck + 0.036))
        made.append(kit.box((0.09, 0.05, 0.002), "Gear_White", 0).at(kit.along((half_width + 0.0235, 0.25, deck), (1, 0, 0), (0, 1, 0))))
        for y in (-0.83, -0.42, 0.0, 0.42, 0.83):
            for side in (-1, 1):
                made.append(parts.bolt((side * (half_width + 0.0225), y, deck + 0.015), (side, 0, 0), 0.009, washer=False))
                made.append(parts.bolt((side * (half_width + 0.0225), y, deck - 0.015), (side, 0, 0), 0.009, washer=False))
        for side in (-1, 1):
            made.append(kit.box((0.002, 0.30, 0.030), "Paint_Yellow", 0).moved(side * (half_width + 0.0235), -0.58, deck))
    return kit.join(made), {"length_m": 2.2, "cradle_height_m": CRADLE_AXIS_Z}


def _saddle(y, deck, level):
    """A padded yoke on two posts, its arc the store's own."""
    z, r = CRADLE_AXIS_Z, CRADLE_RADIUS
    arc = np.radians(np.linspace(212, 328, 10 if level.fine else 6))
    pad = [(r * np.cos(a), z + r * np.sin(a)) for a in arc] + [((r + 0.014) * np.cos(a), z + (r + 0.014) * np.sin(a)) for a in arc[::-1]]
    yoke = [((r + 0.013) * np.cos(a), z + (r + 0.013) * np.sin(a)) for a in arc] + [(0.115, z - 0.085), (0.075, z - 0.150), (-0.075, z - 0.150), (-0.115, z - 0.085)]
    turn = kit.along((0, y, 0), (0, -1, 0), (1, 0, 0))
    made = [
        kit.prism(pad, 0.082, "Rubber", bevel=0.003 if level.fair else 0).at(turn),
        kit.prism(yoke, 0.060, "Metal_Dark", bevel=0.004 if level.fair else 0).at(turn),
        kit.box((0.20, 0.10, 0.030), "Metal_Dark", 0.004 if level.fair else 0).moved(0, y, deck + 0.050),
    ]
    for side in (-1, 1):
        made.append(kit.lathe([(deck + 0.03, 0.017), (z - 0.145, 0.017)], "Metal_Chrome", level.round(14)).moved(side * 0.055, y, 0))
        if level.fair:
            made.append(kit.beam((side * 0.20, y, deck + 0.03), (side * 0.085, y, z - 0.125), (0, 1, 0), (0.018, 0.045), (0.014, 0.040), "Metal_Dark", 0.3))
            made.append(parts.pin((side * 0.088, y, z - 0.110), (0, 1, 0), 0.066, 0.008, level))
    if level.fine:
        # A strap's ratchet and its loose end
        made.append(kit.box((0.030, 0.045, 0.035), "Metal_Steel", 0.004).moved(0.118, y, z - 0.055))
        made.append(kit.box((0.006, 0.034, 0.12), "Seat_Harness", 0.001).moved(0.122, y, z - 0.125))
    return made


def _castor(x, y, top, level):
    """A swivelling wheel in a pressed fork, its brake pedal behind."""
    r = 0.072
    trail = 0.030
    made = [
        kit.lathe(kit.rounded([(-0.020, 0.036), (-0.024, 0.060), (-0.019, r), (0.019, r), (0.024, 0.060), (0.020, 0.036), (-0.020, 0.036)], 0.006, 1 if level.fine else 0),
                  "Rubber", level.round(22)).at(kit.along((x, y - trail, r), (1, 0, 0))),
        kit.lathe([(-0.021, 0), (-0.021, 0.010), (-0.014, 0.012), (-0.014, 0.036), (0.014, 0.036), (0.014, 0.012), (0.021, 0.010), (0.021, 0)],
                  "Wheel_Alloy", level.round(14)).at(kit.along((x, y - trail, r), (1, 0, 0))),
        kit.box((0.066, 0.075, 0.010), "Metal_Steel", 0.002 if level.fair else 0).moved(x, y - 0.006, 2 * r + 0.012),
        kit.lathe([(2 * r + 0.012, 0.030), (top - 0.006, 0.030), (top - 0.006, 0.045), (top + 0.002, 0.045)], "Metal_Steel", level.round(14)).moved(x, y, 0),
    ]
    cheek = [(-0.018, 2 * r + 0.012), (0.030, 2 * r + 0.012), (0.004, 0.056), (-0.004 - trail * 0.4, 0.050), (-0.040, 0.062)]
    for side in (-1, 1):
        plate = kit.prism(kit.rounded([(a - 0.006, b) for a, b in cheek], 0.006, 2 if level.fine else 0, closed=True), 0.004, "Metal_Steel", bevel=0)
        turn = np.array([[0, 0, 1.0, x + side * 0.030], [1, 0, 0, y], [0, 1, 0, 0], [0, 0, 0, 1]])
        made.append(plate.at(turn))
    if level.fine:
        made.append(parts.pin((x, y - trail, r), (1, 0, 0), 0.066, 0.006, level))
        made.append(kit.box((0.040, 0.050, 0.006), "Paint_Warning", 0.0015).at(kit.along((x, y - trail - 0.070, 0.128), (0, -0.5, 1), (0, 1, 0.5))))
    return made


def _tow_bar(half_length, deck, level):
    """An A-frame bar resting low, with a ring at its end."""
    end = np.array((0, half_length + 0.38, 0.115))
    made = []
    for side in (-1, 1):
        root = np.array((side * 0.16, half_length + 0.020, deck - 0.01))
        made.append(kit.tube([root, end], 0.013, "Metal_Dark", level.round(12)))
        if level.fair:
            made.append(kit.box((0.05, 0.045, 0.05), "Metal_Dark", 0.004).moved(side * 0.16, half_length + 0.008, deck - 0.008))
            made.append(parts.pin((side * 0.16, half_length + 0.026, deck - 0.01), (1, 0, 0), 0.056, 0.007, level))
    angle = np.linspace(0, 2 * np.pi, 16 if level.fine else 8)
    ring = np.stack([0.032 * np.cos(angle), end[1] + 0.034 + 0.032 * np.sin(angle), np.full(len(angle), end[2])], 1)
    made.append(kit.tube(ring, 0.009, "Metal_Steel", 8 if level.fine else 5))
    return made
