"""A cruise missile in flat faces, its long wings folded under its belly."""

import numpy as np

from ..gear import kit, parts
from . import surface
from .pieces import LUG_DROP, PAINT, fins, lugs
from .surface import Hull

TOP, BELLY, HALF_WIDTH = 0.190, 0.205, 0.285
NOSE_Y, TAIL_Y = 2.20, -2.25
COAT = (0.30, 0.315, 0.335)
PATCH = (0.24, 0.25, 0.27)
WING = (0.36, 0.37, 0.385)
# Half the section, counterclockwise from the belly
CORNERS = [(0.165, -BELLY), (HALF_WIDTH, -0.030), (0.125, TOP)]
# station, share of the width, share of the height, how far the middle rises
STATIONS = (
    (TAIL_Y, 0.66, 0.46, 0.055), (-1.72, 0.90, 0.86, 0.018), (-1.28, 1.0, 1.0, 0.0), (1.18, 1.0, 1.0, 0.0),
    (1.70, 0.74, 0.70, -0.028), (NOSE_Y, 0.20, 0.07, -0.085),
)
BEVEL = 0.014
SEAMS = (1.44, 0.86, -0.56, -1.32)
PIVOT_Y = 0.42


def build(level):
    rings = _rings(level)
    made = [*_shell(rings), *_exhaust(rings[0], level), *_wings(level)]
    hull = Hull(rings)
    if level.fair:
        made += [hull.seam(y) for y in SEAMS]
        made += [*_intakes(hull), *_eye(hull)]
    if level.fine:
        made += [hull.screws(y - 0.022, 18, start=4) for y in SEAMS]
        made += [*_panels(hull), *_stencils(hull)]
    fin = [(0.06, -1.62), (0.40, -1.96), (0.40, -2.10), (0.06, -2.16)]
    made += [each.tinted(COAT) for each in fins(fin, (32, 148, -32, -148), level, 0.013)]
    made += [each.moved(z=TOP + LUG_DROP) for each in lugs(level, HALF_WIDTH)]
    return kit.join(made).moved(z=-TOP - LUG_DROP), {"length_m": NOSE_Y - TAIL_Y, "diameter_m": 2 * HALF_WIDTH}


def _shell(rings):
    """The sections, each in its own coat: the nose's lets the seeker through."""
    made = []
    cuts = [TAIL_Y, SEAMS[2], SEAMS[1], SEAMS[0], NOSE_Y]
    for shade, start, end in zip((0.92, 1.0, 1.07, 0.70), cuts, cuts[1:]):
        part = [ring for ring in rings if start <= ring[0, 1] <= end]
        made.append(kit.loft(part, PAINT, (False, end == NOSE_Y), 30).tinted(np.multiply(COAT, shade)))
    return made


def _rings(level):
    corners = [*CORNERS, *[(-x, z) for x, z in CORNERS[::-1]]]
    section = kit.rounded(corners, 0.022, 2 if level.fine else 1 if level.fair else 0, closed=True)
    table = np.array(STATIONS)
    stations = [TAIL_Y]
    for y in table[1:-1, 0]:
        # Two rings close by round the light from one flat face to the next
        stations += [y - BEVEL, y + BEVEL] if level.fair else [y]
    stations.append(NOSE_Y)
    rings = []
    for y in sorted([*stations, *SEAMS[:3]]):
        wide, high, rise = (np.interp(y, table[:, 0], table[:, column]) for column in (1, 2, 3))
        rings.append(np.column_stack([section[:, 0] * wide, np.full(len(section), y), section[:, 1] * high + rise]))
    return rings


def _exhaust(ring, level):
    """A flat slot in the tail, dark within its lip."""
    middle = ring.mean(0)
    rings = [middle + (ring - middle) * k + (0, y, 0) for y, k in ((0, 1.0), (0, 0.86), (0.12, 0.74))]
    made = [kit.loft(rings, "Metal_Dark", (False, True))]
    if level.fine:
        made += [kit.box((0.006, 0.05, 0.13), "Metal_Dark", 0).moved(x, TAIL_Y + 0.05, middle[2]) for x in (-0.07, 0, 0.07)]
    return made


def _wings(level):
    """Folded back one beside the other, each on its own pivot."""
    made = []
    z = -BELLY
    blade = kit.rounded([(0.012, PIVOT_Y + 0.07), (0.012, -1.26), (0.060, -1.34), (0.146, -1.22), (0.146, PIVOT_Y - 0.02), (0.10, PIVOT_Y + 0.07)],
                        0.02, 2 if level.fine else 0, closed=True)
    for side in (-1, 1):
        made.append(kit.prism(np.array(blade) * (side, 1), 0.016, PAINT, bevel=0.006 if level.fair else 0).tinted(WING).moved(z=z - 0.013))
        # The hinged edge that unfolds with it
        if level.fine:
            place = surface.flat((side * 0.040, -0.45, z - 0.021), (0, 1, 0), (1, 0, 0))
            made.append(surface.filled(place, np.array([(-0.72, -0.002), (0.72, -0.002), (0.72, 0.002), (-0.72, 0.002)]), surface.SEAM, 1.0))
            place = surface.flat((side * 0.085, -0.35, z - 0.021), (0, 1, 0), (1, 0, 0))
            made.append(surface.words(place, "NO STEP", 0.026))
        made.append(kit.lathe([(-0.006, 0.040), (0.006, 0.038), (0.008, 0.026), (0.008, 0)], "Metal_Steel", level.round(20)).at(
            kit.along((side * 0.078, PIVOT_Y - 0.02, z - 0.020), (0, 0, -1))))
        if level.fine:
            made += [parts.bolt((side * 0.078 + dx, PIVOT_Y - 0.02 + dy, z - 0.028), (0, 0, -1), 0.006, washer=False)
                     for dx, dy in kit.circle(0.017, 4)]
    # A fairing ahead of the roots, and the saddle that holds the tips
    wedge = [[(x * k, y, z + 0.004 - drop * (0 if top else 1)) for x, top in ((-0.155, 1), (0.155, 1), (0.150, 0), (-0.150, 0))]
             for y, k, drop in ((PIVOT_Y + 0.30, 0.94, 0.002), (PIVOT_Y + 0.085, 1.0, 0.030))]
    made.append(kit.loft(wedge, PAINT).tinted(COAT))
    if level.fair:
        made.append(kit.box((0.312, 0.05, 0.010), "Metal_Dark", 0.002).moved(0, -1.02, z - 0.024))
    return made


def _intakes(hull):
    """A sunken inlet in each lower flank, raked as the other edges are."""
    made = []
    for angle in (-38, -142):
        side = 1 if angle > -90 else -1
        place = hull.place(-0.86, angle)
        # Its deep end is aft: to the left as read on the right side
        mouth = np.array([(-0.17, -0.055), (0.10, -0.030), (0.10, 0.030), (-0.17, 0.055)])
        mouth = mouth if side > 0 else (mouth * (-1, 1))[::-1]
        made.append(surface.filled(place, mouth, surface.SEAM, 0.4))
        made.append(surface.groove(place, kit.inset(mouth, -0.010), 0.010, "Metal_Steel"))
        lip = place(np.array([(-0.17 * side, -0.062), (-0.17 * side, 0.062)]), 0.006)
        made.append(kit.beam(lip[0], lip[1], hull.normal(-0.86, angle), (0.012, 0.014), (0.012, 0.014), "Metal_Steel", 0.1))
    return made


def _eye(hull):
    """The seeker's window under the nose, in a steel frame."""
    place = hull.place(1.93, -90, along=True)
    window = np.array([(-0.045, -0.13), (0.045, -0.13), (0.028, 0.11), (-0.028, 0.11)])
    made = [surface.filled(place, window, surface.SEAM, 0.5), surface.groove(place, kit.inset(window, -0.007), 0.007, "Metal_Steel")]
    return made


def _panels(hull):
    made = []
    for angle in (24, 156):
        made += surface.panel(hull.place(0.60, angle), 0.34, 0.13)
        made += surface.panel(hull.place(-0.92, angle), 0.26, 0.12)
    for angle in (-38, -142):
        made += surface.panel(hull.place(0.98, angle), 0.16, 0.10)
    made += surface.panel(hull.place(1.44 + 0.13, 90, along=True), 0.12, 0.16)
    return made


def _stencils(hull):
    made = []
    for angle in (24, 156):
        made.append(surface.words(hull.place(0.22, angle), "CM-9", 0.060))
        made.append(surface.words(hull.place(-0.20, angle), "NO STEP", 0.030))
        made.append(surface.words(hull.place(1.10, angle), "LIVE", 0.030, kit.AMBER))
        made.append(surface.words(hull.place(-1.50, angle), "HOT EXHAUST", 0.018))
    for angle in (-38, -142):
        made.append(surface.words(hull.place(-1.12, angle), "INLET", 0.022))
        made.append(surface.words(hull.place(0.30, angle), "KEEP HANDS CLEAR", 0.018))
        for y in (0.62, -0.42):
            made.append(surface.arrow(hull.place(y, angle), 0.045, kit.AMBER))
    made.append(hull.seam(0.80, 0.030, surface.INK, kit.AMBER))
    return made
