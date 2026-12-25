"""A drop tank: a long body with a chine down each side, and two tail fins."""

import numpy as np

from ..gear import kit
from . import surface
from .pieces import LUG_DROP, PAINT, fins, lugs
from .surface import Hull

LENGTH, WIDTH = 4.80, 0.60
TOP, BELLY = 0.262, 0.282
NOSE_Y, TAIL_Y = 2.35, -2.45
SHOULDER_Y, HIP_Y = 0.55, -0.70
TAIL_SCALE = 0.17
CHINE_FLAT = 0.006

COAT = (0.40, 0.41, 0.43)
PATCH = (0.33, 0.34, 0.36)
SEAMS = (1.84, 0.62, -0.72, -1.78)
# Each section has its own coat, tail first: the nose cap is a newer one
SECTION_SHADES = (0.94, 1.06, 1.0, 1.05, 0.80)


def build(level):
    made = _shell(level)
    hull = Hull(_rings(level))
    if level.fair:
        made += _joints(hull, level)
    if level.fine:
        made += [*_fuelling(hull), *_panels(hull), *_stencils(hull)]
    made += _fins(level)
    made += [each.moved(z=TOP + LUG_DROP) for each in _cradle(level)]
    return kit.join(made).moved(z=-TOP - LUG_DROP), {"length_m": LENGTH, "diameter_m": WIDTH}


def _section(count):
    """The half above and the half below meet in an edge, like the jet's own."""
    x = np.cos(np.linspace(0, np.pi, count + 1)) * WIDTH / 2
    bulge = 1 - np.abs(x / (WIDTH / 2)) ** 2.5
    above = np.column_stack([x, bulge * TOP + CHINE_FLAT])
    below = np.column_stack([-x, -bulge * BELLY - CHINE_FLAT])
    return np.vstack([above, below])


def _scale(y):
    """How full the body is at a station."""
    y = np.asarray(y, float)
    fore = np.clip((y - SHOULDER_Y) / (NOSE_Y - SHOULDER_Y), 0, 1)
    aft = np.clip((HIP_Y - y) / (HIP_Y - TAIL_Y), 0, 1)
    return (1 - fore**1.95) ** 0.90 * (1 - (1 - TAIL_SCALE) * aft**1.75)


def _rings(level):
    section = _section(level.round(20))
    nose = SHOULDER_Y + (NOSE_Y - SHOULDER_Y) * np.sin(np.linspace(0, np.pi / 2, level.round(16)))
    tail = np.linspace(HIP_Y, TAIL_Y, level.round(12))
    return [
        np.column_stack([section[:, 0] * k, np.full(len(section), y), section[:, 1] * k])
        for y in np.unique([*tail, *nose, *SEAMS]) for k in [max(float(_scale(y)), 0.008)]
    ]


def _shell(level):
    made = []
    cuts = [TAIL_Y, *SEAMS[::-1], NOSE_Y]
    for shade, start, end in zip(SECTION_SHADES, cuts, cuts[1:]):
        rings = [ring for ring in _rings(level) if start <= ring[0, 1] <= end]
        made.append(kit.loft(rings, PAINT, (False, end == NOSE_Y), 40).tinted(np.multiply(COAT, shade)))
    end = _section(level.round(20)) * TAIL_SCALE
    # The tail is cut off square and a little hollow, with a vent in it
    rings = [np.column_stack([end[:, 0] * k, np.full(len(end), y), end[:, 1] * k]) for y, k in ((TAIL_Y, 1), (TAIL_Y, 0.8), (TAIL_Y + 0.03, 0.72))]
    made.append(kit.loft(rings, "Metal_Dark", (False, True)))
    made.append(kit.lathe([(-0.02, 0.012), (0.03, 0.012), (0.03, 0.0085), (-0.02, 0.0085)], "Metal_Steel", 8).at(kit.along((0, TAIL_Y, 0), (0, -1, 0))))
    return made


def _joints(hull, level):
    made = [hull.seam(y) for y in SEAMS]
    if level.fine:
        made += [hull.screws(y + step, 22) for y, step in zip(SEAMS, (-0.022, 0.022, -0.022, 0.022))]
    return made


def _fuelling(hull):
    """The filler's cap on the right shoulder, the gauge, the drain below."""
    made = []
    for y, angle, radius in ((0.30, 52, 0.052), (-1.30, 52, 0.034)):
        matrix = kit.along(hull.at(y, angle), hull.normal(y, angle), (0, 1, 0))
        r = radius
        made.append(kit.lathe([(-0.004, r * 1.45), (0.0022, r * 1.42), (0.0022, r * 1.05), (0.0012, r * 1.02)], "Metal_Steel", 20).at(matrix))
        made.append(kit.lathe([(0.0008, r), (0.0036, r * 0.94), (0.0036, 0)], PAINT, 20).tinted(PATCH).at(matrix))
        made.append(kit.box((r * 1.35, r * 0.26, 0.004), "Metal_Steel", 0.001).moved(z=0.005).at(matrix))
        ways = np.radians(np.arange(6) * 60 + 30)
        spots = np.column_stack([np.cos(ways) * r * 1.24, np.sin(ways) * r * 1.24, np.full(6, 0.0022)])
        made.append(kit.dome(spots, np.tile((0, 0, 1.0), (6, 1)), 0.0045, "Metal_Dark", 5).at(matrix))
    for y in (0.05, -1.05):
        matrix = kit.along(hull.at(y, -90), hull.normal(y, -90))
        made.append(kit.lathe([(-0.004, 0.030), (0.003, 0.028), (0.003, 0.016), (0.008, 0.014), (0.008, 0)], "Metal_Steel", 6, crease_degrees=40).at(matrix))
    return made


def _panels(hull):
    made = []
    for side in (0, 180):
        sign = 1 if side == 0 else -1
        made += surface.panel(hull.place(0.92, side + sign * 24), 0.26, 0.13)
        made += surface.panel(hull.place(-1.02, side - sign * 24), 0.30, 0.12)
    made += surface.panel(hull.place(-0.35, -68), 0.22, 0.16)
    made += surface.panel(hull.place(1.15, -112), 0.18, 0.14)
    return made


def _stencils(hull):
    made = []
    # 180 degrees less the angle is the other side's
    for mirror in (False, True):

        def at(y, angle):
            return hull.place(y, 180 - angle if mirror else angle)

        made.append(surface.words(at(0.07, 20), "FUEL ONLY", 0.050))
        made.append(surface.words(at(-0.42, 18), "NO STEP", 0.032))
        made.append(surface.words(at(-0.42, 9), "950 L", 0.024))
        made.append(surface.words(at(1.30, 14), "NO PUSH", 0.022))
        for y in (0.45, -0.60):
            made.append(surface.arrow(at(y, -34), 0.050, kit.AMBER))
            made.append(surface.words(at(y, -40), "LIFT", 0.020))
        made.append(surface.words(at(-1.95, 12), "KEEP CLEAR", 0.016))
        for y in (1.72, -1.68):
            made.append(surface.words(at(y, 16), "T-04" if y > 0 else "INSPECT", 0.018))
    made.append(hull.seam(1.50, 0.018, surface.INK, surface.PALE))
    return made


def _fins(level):
    """Two, drooped, with edges as raked as the wing's."""
    outline = [(0.02, -1.70), (0.30, -2.02), (0.30, -2.18), (0.02, -2.32)]
    return [each.tinted(COAT) for each in fins(outline, (-22, 202), level, 0.012)]


def _cradle(level):
    """The lugs, and the hard pads the pylon's braces push on."""
    made = lugs(level, WIDTH / 2)
    if level.fine:
        for y in (-0.18, 0.18):
            made.append(kit.box((0.150, 0.060, 0.008), PAINT, 0.003).tinted(PATCH).moved(0, y, -LUG_DROP - 0.002))
    return made
