"""The marks on the skin: joints, taped seams, fasteners, hatches, stencils.

All of it is in planform metres on one skin. The right side is drawn and
mirrored; hatches and stencils are then set down unevenly, as on a real jet.
"""

from dataclasses import dataclass

import numpy as np

from .. import openings
from . import layout


@dataclass(frozen=True)
class Joint:
    """A seam between panels: a line, its tape's width, its fasteners' pitch."""

    points: np.ndarray
    tape: float = 0.0
    pitch: float = 0.0
    both_sides: bool = True


def _teeth(start, end, pitch=0.16, depth=0.055):
    count = max(int(np.linalg.norm(np.subtract(end, start)) / pitch), 1)
    return openings.saw_tooth(start, end, count, depth)


def _line(*points):
    return np.array(points, float)


def _chevron(y, inner, outer, sweep=0.52):
    """A line across, swept as the wing's trailing edge is."""
    return _line((inner, y), (outer, y - sweep * (outer - inner)))


def _beside(surface, distance):
    """A line along a surface's hinge, a distance into the wing."""
    a, b = surface.hinge
    along = (b - a) / np.linalg.norm(b - a)
    normal = np.array([-along[1], along[0]])
    inward = normal if normal @ (np.array([2.4, -2.5]) - a) > 0 else -normal
    return _line(a + inward * distance, b + inward * distance)


def _wing():
    """Joints both skins of the wing share."""
    named = {each.key: each for each in layout.surfaces()}
    for key, distance in (("Elevon_Inner_R", 0.14), ("Elevon_Outer_R", 0.12), ("LEFlap_Inner_R", 0.13), ("LEFlap_Outer_R", 0.11), ("DragRudder_R", 0.10)):
        yield Joint(_beside(named[key], distance), 0.045, 0.045, False)
    yield Joint(_line((2.42, 0.95), (2.42, -5.9)), 0.05, 0.050)
    yield Joint(_teeth((5.05, -4.75), (4.72, -2.95), 0.15), 0.05, 0.0)
    yield Joint(_line((3.70, -1.00), (3.62, -4.70)), 0.0, 0.055)
    yield Joint(_line((6.36, -4.75), (6.36, -6.80)), 0.035, 0.040, False)
    yield Joint(_line((2.42, -1.75), (3.66, -1.95), (4.88, -3.60)), 0.0, 0.055, False)


def upper_joints():
    """The right half of the upper skin."""
    yield from _wing()
    yield Joint(_line((0.0, 7.42), (0.34, 7.30), (0.70, 7.36)), 0.045, 0.040)
    yield Joint(_line((0.30, 8.18), (0.30, 7.32)), 0.0, 0.045)
    yield Joint(_line((0.33, 7.30), (0.36, 6.10)), 0.0, 0.045, False)
    sill = openings.CANOPY_SILL[1:-1]
    yield Joint(sill + np.column_stack([np.full(len(sill), 0.095), np.zeros(len(sill))]), 0.05, 0.042, False)
    yield Joint(_line((0.0, 6.24), (0.145, 6.0)), 0.05, 0.042, False)
    yield Joint(_chevron(5.05, 0.60, 1.07), 0.0, 0.045)
    yield Joint(_line((0.62, 3.62), (1.30, 3.90)), 0.04, 0.045)
    yield Joint(_line((0.62, 2.60), (0.62, 2.10), (0.30, 1.72), (0.0, 1.72)), 0.045, 0.045)
    yield Joint(_teeth((0.42, 1.72), (0.42, -0.70), 0.18), 0.05)
    yield Joint(_line((0.0, -0.70), (0.42, -0.70), (0.86, -0.98), (1.52, -0.62)), 0.045, 0.045)
    yield Joint(_line((0.055, -0.70), (0.055, -6.25)), 0.0, 0.0)
    yield Joint(_teeth((1.56, -3.55), (1.56, 1.35), 0.21, 0.07), 0.055)
    yield Joint(_line((1.56, 1.35), (1.18, 1.85), (0.62, 2.10)), 0.045, 0.045)
    yield Joint(_teeth((0.40, -3.72), (1.56, -3.55), 0.20, 0.07), 0.05)
    yield Joint(_line((0.055, -3.50), (0.40, -3.72)), 0.0, 0.045)
    yield Joint(_teeth((0.16, -5.62), (1.34, -5.62), 0.17, 0.06), 0.05, 0.0)
    yield Joint(_line((1.34, -5.62), (1.95, -5.30)), 0.04, 0.045)
    yield Joint(_line((0.20, -6.27), (1.40, -6.27)), 0.0, 0.032, False)
    yield Joint(_line((1.62, 3.05), (1.80, 1.55), (2.42, 0.95)), 0.045, 0.045)
    yield Joint(_line((1.95, -5.30), (2.42, -5.45)), 0.0, 0.045)


def lower_joints():
    """The right half of the underside."""
    yield from _wing()
    yield Joint(_line((0.0, 7.62), (0.30, 7.45), (0.62, 7.60)), 0.045, 0.040)
    yield Joint(_line((0.34, 7.46), (0.42, 5.10), (0.60, 4.86)), 0.045, 0.045)
    yield Joint(_line((0.42, 6.20), (0.90, 6.42)), 0.04, 0.045)
    yield Joint(_line((0.43, 5.42), (0.98, 5.66)), 0.0, 0.045)
    yield Joint(_line((0.36, 6.98), (0.78, 7.10)), 0.0, 0.045)
    yield Joint(_line((0.0, 4.20), (0.42, 4.30), (0.62, 4.62)), 0.045, 0.045)
    yield Joint(_line((0.56, 4.20), (0.56, -3.20)), 0.05, 0.045)
    yield Joint(_line((0.56, 3.05), (1.30, 2.72), (1.92, 2.98)), 0.05, 0.045)
    yield Joint(_teeth((1.28, 2.72), (1.28, -0.20), 0.22, 0.07), 0.055)
    yield Joint(_line((0.56, 1.10), (1.28, 0.86)), 0.0, 0.050)
    yield Joint(_line((1.28, 0.86), (1.98, 1.20)), 0.045, 0.045)
    yield Joint(_line((1.00, -0.20), (1.90, -0.20), (1.90, -3.20), (1.00, -3.20)), 0.05, 0.042)
    yield Joint(_line((0.0, -2.92), (0.56, -3.20), (1.00, -3.42)), 0.045, 0.045)
    yield Joint(_teeth((0.20, -7.10), (0.20, -3.55), 0.21, 0.07), 0.055)
    yield Joint(_teeth((1.26, -3.55), (1.26, -7.10), 0.21, 0.07), 0.055)
    yield Joint(_line((0.20, -3.55), (0.72, -3.80), (1.26, -3.55)), 0.045, 0.042)
    yield Joint(_line((0.20, -7.10), (0.72, -7.34), (1.26, -7.10)), 0.045, 0.042)
    yield Joint(_line((0.20, -5.40), (1.26, -5.40)), 0.0, 0.045)
    yield Joint(_line((1.26, -5.20), (1.98, -4.90)), 0.04, 0.045)


# x, y, width, length, corner cut
UPPER_HATCHES = (
    (0.98, 0.62, 0.20, 0.30, 0.04), (-1.02, 0.30, 0.16, 0.22, 0.04), (1.12, -2.20, 0.24, 0.24, 0.05),
    (-1.10, -1.75, 0.18, 0.30, 0.04), (2.95, -4.75, 0.17, 0.17, 0.05), (-2.95, -4.75, 0.17, 0.17, 0.05),
    (4.15, -3.55, 0.15, 0.22, 0.04), (-4.05, -2.55, 0.15, 0.22, 0.04), (0.46, 6.85, 0.14, 0.18, 0.03),
    (-0.50, 6.72, 0.12, 0.24, 0.03), (0.86, 4.35, 0.22, 0.16, 0.03), (-0.90, 4.55, 0.16, 0.16, 0.03),
    (5.55, -5.10, 0.14, 0.14, 0.04), (-5.62, -4.95, 0.14, 0.20, 0.04), (0.30, -4.65, 0.12, 0.34, 0.03),
    (2.05, -0.30, 0.18, 0.36, 0.04), (-2.05, -0.85, 0.18, 0.26, 0.04), (3.05, -0.95, 0.16, 0.16, 0.04),
)
LOWER_HATCHES = (
    (0.62, 6.72, 0.14, 0.24, 0.03), (-0.66, 6.55, 0.18, 0.18, 0.03), (0.72, 5.88, 0.20, 0.30, 0.04),
    (-0.78, 5.20, 0.18, 0.22, 0.03), (0.90, 2.05, 0.26, 0.34, 0.05), (-0.92, 1.75, 0.20, 0.26, 0.04),
    (1.62, 2.05, 0.16, 0.34, 0.03), (-1.62, 0.30, 0.16, 0.34, 0.03), (0.78, -0.95, 0.20, 0.30, 0.04),
    (-0.80, -1.70, 0.20, 0.30, 0.04), (0.72, -4.55, 0.34, 0.42, 0.07), (-0.72, -4.45, 0.34, 0.42, 0.07),
    (0.74, -6.30, 0.26, 0.30, 0.05), (-0.70, -6.42, 0.30, 0.26, 0.05), (2.90, -3.40, 0.18, 0.18, 0.05),
    (-3.05, -2.60, 0.18, 0.26, 0.05), (4.25, -3.95, 0.16, 0.16, 0.04), (-4.30, -4.10, 0.16, 0.16, 0.04),
    (0.22, 7.02, 0.12, 0.16, 0.03),
)


def hatches(upper):
    """Small access panels as closed outlines with cut corners."""
    for x, y, width, length, cut in UPPER_HATCHES if upper else LOWER_HATCHES:
        w, h = width / 2, length / 2
        yield np.array(
            [
                (x - w + cut, y + h), (x + w - cut, y + h), (x + w, y + h - cut), (x + w, y - h + cut),
                (x + w - cut, y - h), (x - w + cut, y - h), (x - w, y - h + cut), (x - w, y + h - cut),
            ]
        )


def repaired(upper):
    """Patches where the coating has been renewed: outline, how much, 0 to 1."""
    if upper:
        return (
            (_line((1.56, 1.35), (1.18, 1.85), (0.62, 2.10), (0.62, 0.3), (1.56, 0.3)), 0.55),
            (_line((-1.56, -0.62), (-0.86, -0.98), (-0.86, -3.0), (-1.56, -3.0)), -0.45),
            (_line((2.42, -1.75), (3.66, -1.95), (3.62, -4.70), (2.42, -4.2)), -0.35),
            (_line((-3.66, -1.95), (-4.88, -3.60), (-5.05, -4.75), (-3.62, -4.70)), 0.5),
            (_line((0.36, 7.30), (0.70, 7.36), (0.86, 6.5), (0.36, 6.3)), 0.4),
            (_line((-0.055, -3.5), (-0.40, -3.72), (-0.40, -5.62), (-0.055, -5.62)), 0.5),
        )
    return (
        (_line((0.42, 6.20), (0.90, 6.42), (0.98, 5.66), (0.43, 5.42)), 0.5),
        (_line((-0.36, 6.98), (-0.78, 7.10), (-0.90, 6.42), (-0.42, 6.20)), -0.5),
        (_line((0.56, 1.10), (1.28, 0.86), (1.28, -0.20), (0.56, -0.20)), 0.4),
        (_line((-1.26, -3.55), (-0.20, -3.55), (-0.20, -5.40), (-1.26, -5.40)), -0.5),
        (_line((-2.42, -1.75), (-3.66, -1.95), (-3.62, -4.70), (-2.42, -4.9)), 0.4),
    )


def stencils(upper):
    """Lines of tiny marks near what a ground crew reads: x, y, length, rows."""
    if upper:
        return (
            (0.92, 4.62, 0.13, 2), (-0.94, 4.78, 0.13, 2), (0.50, 6.62, 0.10, 2), (1.02, 0.35, 0.16, 3),
            (-1.02, 0.12, 0.14, 2), (3.05, -4.95, 0.12, 2), (-3.05, -4.95, 0.12, 2), (2.60, -0.2, 0.18, 2),
            (-2.60, -0.2, 0.18, 2), (0.66, 3.30, 0.16, 3), (-0.70, 3.42, 0.16, 3), (4.30, -3.8, 0.11, 2),
        )
    return (
        (0.62, 6.50, 0.12, 2), (0.76, 5.62, 0.16, 3), (-0.80, 5.02, 0.13, 2), (0.92, 1.80, 0.16, 3),
        (-0.92, 1.56, 0.14, 2), (1.40, 2.45, 0.15, 2), (-1.40, 2.45, 0.15, 2), (0.80, -4.90, 0.14, 2),
        (0.60, -0.40, 0.12, 2), (-0.62, 3.60, 0.12, 2), (1.95, -0.6, 0.16, 2), (-1.95, -0.6, 0.16, 2),
    )


def mirrored(points):
    return points * (-1, 1)
