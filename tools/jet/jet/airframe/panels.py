"""The marks on the skin: joints, taped seams, fasteners, hatches, stencils.

All of it is in planform metres on one skin. The right side is drawn and
mirrored; hatches and stencils are then set down unevenly, as on a real jet.
"""

from dataclasses import dataclass, replace

import numpy as np

from .. import openings, shape
from . import canopy, layout


@dataclass(frozen=True)
class Joint:
    """A seam between panels: a line, its tape's width, its fasteners' pitch."""

    points: np.ndarray
    tape: float = 0.0
    pitch: float = 0.0
    both_sides: bool = True
    groove: bool = True
    # A seam nothing meets, as round a frame, keeps its ends
    loose: bool = False


def _teeth(start, end, pitch=0.32, depth=0.09):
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


def _meeting(one, other):
    """Where two lines, carried on, cross."""
    share = _crossings(one[0], one[1], other + np.array([-9.0, 9.0])[:, None] * (other[1] - other[0]))
    return one[0] + share[0] * (one[1] - one[0])


def _carried_to(line, other):
    """A line with its last stretch run on, or cut back, to another."""
    share = _crossings(line[-2], line[-1], other)
    return np.vstack([line[:-1], line[-2] + share[np.abs(share - 1).argmin()] * (line[-1] - line[-2])])


def _wing():
    """Joints both skins of the wing share."""
    named = {each.key: each for each in layout.surfaces()}
    # One seam along all the hinges of an edge, stepping where a chord does
    inner, outer = _beside(named["Elevon_Inner_R"], 0.14), _beside(named["Elevon_Outer_R"], 0.12)
    corner = _meeting(inner, outer)
    aft = np.vstack([named["Elevon_Inner_R"].hinge[:1], inner[:1], [corner], outer[1:], _beside(named["DragRudder_R"], 0.10)])
    fore = np.vstack([_beside(named["LEFlap_Inner_R"], 0.13), _beside(named["LEFlap_Outer_R"], 0.11)])
    tip = _line((6.36, -4.40), (6.36, -7.20))
    aft, fore = _carried_to(aft, tip), _carried_to(fore, tip)
    for line in (aft, fore):
        yield Joint(line, 0.045, 0.045, False, loose=True)
    across = _line((5.05, -4.75), (4.72, -2.95))
    across = _carried_to(_carried_to(across, fore)[::-1], aft)
    yield Joint(_teeth(across[0], across[-1], 0.28), 0.05, 0.0, loose=True)
    yield Joint(_line((2.42, 0.95), (2.42, -5.9)), 0.05, 0.050)
    yield Joint(_line((3.70, -1.00), (3.62, -4.70)), 0.0, 0.055)
    yield Joint(_line((6.36, -4.75), (6.36, -6.80)), 0.035, 0.040, False)
    yield Joint(_line((2.42, -1.75), (3.66, -1.95), (4.88, -3.60)), 0.0, 0.055, False)


def _upper():
    yield from _wing()
    yield Joint(_line((0.0, 7.02), (0.32, 6.92), (0.66, 6.98)), 0.045, 0.040)
    yield Joint(_line((0.27, 7.45), (0.27, 6.95)), 0.0, 0.045)
    yield Joint(_line((0.32, 6.92), (0.36, 5.75)), 0.0, 0.045, False)
    yield _radome_band()
    yield Joint(_curve((0.60, 6.99), (0.755, 6.10), (0.88, 4.98)), 0.045, 0.040)
    yield Joint(_line((0.36, 6.26), (0.70, 6.36)), 0.0, 0.040)
    yield Joint(_line((0.46, 5.50), (0.80, 5.62)), 0.0, 0.040, False)
    yield Joint(_line((0.90, 4.92), (0.98, 3.76)), 0.045, 0.040)
    yield Joint(_curve((0.965, 3.74), (0.985, 2.80), (0.94, 1.96)), 0.0, 0.045)
    yield Joint(_line((1.58, 3.02), (1.96, 2.92)), 0.045, 0.040)
    yield from _canopy_frame()
    yield Joint(_chevron(5.05, 0.60, 1.07), 0.0, 0.045)
    yield Joint(_line((0.70, 3.62), (1.30, 3.90)), 0.04, 0.045)
    yield Joint(_line((0.69, 2.60), (0.68, 2.10), (0.36, 1.72), (0.0, 1.72)), 0.045, 0.045)
    yield Joint(_teeth((0.42, 1.72), (0.42, -0.70), 0.34), 0.05)
    yield Joint(_line((0.0, -0.70), (0.42, -0.70), (0.86, -0.98), (1.52, -0.62)), 0.045, 0.045)
    yield Joint(_line((0.055, -0.70), (0.055, -6.25)), 0.0, 0.0)
    yield Joint(_teeth((1.56, -3.55), (1.56, 1.35), 0.40, 0.10), 0.055)
    yield Joint(_line((1.56, 1.35), (1.18, 1.85), (0.68, 2.10)), 0.045, 0.045)
    yield Joint(_teeth((0.40, -3.72), (1.56, -3.55), 0.38, 0.10), 0.05)
    yield Joint(_line((0.055, -3.50), (0.40, -3.72)), 0.0, 0.045)
    yield Joint(_teeth((0.16, -5.62), (1.34, -5.62), 0.32, 0.10), 0.05, 0.0)
    yield Joint(_line((1.34, -5.62), (1.95, -5.30)), 0.04, 0.045)
    yield Joint(_line((0.20, -6.27), (1.40, -6.27), (1.47, -6.36)), 0.0, 0.032, False)
    yield Joint(_line((1.24, 3.86), (1.60, 3.00), (1.80, 1.55), (2.42, 0.95)), 0.045, 0.045)
    yield Joint(_line((1.95, -5.30), (2.42, -5.45)), 0.0, 0.045)


def _lower():
    yield from _wing()
    yield Joint(_line((0.0, 7.10), (0.30, 6.98), (0.62, 7.08)), 0.045, 0.040)
    yield Joint(_line((0.32, 6.97), (0.42, 5.10), (0.60, 4.86)), 0.045, 0.045)
    yield _radome_band()
    yield Joint(_curve(*_level(-0.19, (7.05, 6.2, 5.10))), 0.045, 0.040)
    yield Joint(_line((0.42, 6.20), (0.90, 6.42)), 0.04, 0.045)
    yield Joint(_line((0.43, 5.42), (0.98, 5.66)), 0.0, 0.045)
    yield Joint(_line((0.36, 6.72), (0.72, 6.82)), 0.0, 0.045)
    yield Joint(_line((0.0, 4.20), (0.42, 4.30), (0.62, 4.62)), 0.045, 0.045)
    yield Joint(_line((0.56, 4.20), (0.56, -3.20)), 0.05, 0.045)
    yield Joint(_line((0.56, 3.05), (1.30, 2.72), (1.92, 2.98)), 0.05, 0.045)
    yield Joint(_teeth((1.28, 2.72), (1.28, -0.20), 0.42, 0.10), 0.055)
    yield Joint(_line((0.56, 1.10), (1.28, 0.86)), 0.0, 0.050)
    yield Joint(_line((1.28, 0.86), (1.98, 1.20)), 0.045, 0.045)
    yield Joint(_line((1.00, -0.20), (1.90, -0.20), (1.90, -3.20), (1.00, -3.20)), 0.05, 0.042)
    yield Joint(_line((0.0, -2.92), (0.56, -3.20), (1.00, -3.42)), 0.045, 0.045)
    yield Joint(_teeth((0.20, -7.10), (0.20, -3.55), 0.40, 0.10), 0.055)
    yield Joint(_teeth((1.26, -3.55), (1.26, -7.10), 0.40, 0.10), 0.055)
    yield Joint(_line((0.20, -3.55), (0.72, -3.80), (1.26, -3.55)), 0.045, 0.042)
    yield Joint(_line((0.20, -7.10), (0.72, -7.34), (1.26, -7.10)), 0.045, 0.042)
    yield Joint(_line((0.20, -5.40), (1.26, -5.40)), 0.0, 0.045)
    yield Joint(_line((1.26, -5.20), (1.98, -4.90), (2.42, -4.90)), 0.04, 0.045)


def _radome_band():
    """The band of fasteners along the radome's joint, which is a real gap."""
    y = layout.RADOME_Y
    return Joint(_line((0.0, y), (float(shape.edge_x(y)), y)), 0.085, 0.036, True, False, True)


def _curve(*points):
    """A long seam without corners: the parabola through three points."""
    x, y = np.array(points, float).T
    along = np.linspace(y[0], y[-1], 24)
    return np.column_stack([np.polyval(np.polyfit(y, x, 2), along), along])


def _level(z, stations):
    """Points of the forebody's flank at one height."""
    across = openings._x_at_height(z)
    return [(across(y), y) for y in stations]


def _canopy_frame():
    """Fasteners along the skirt, the bow and the frame's aft end."""
    skirt = canopy.skirt_outline(0.022)
    half = skirt[: len(canopy.SKIRT)]
    yield Joint(half[1:-1], 0.0, 0.042, False, False, True)
    share = np.linspace(0, 0.93, 40)
    for offset in (-0.030, 0.030):
        x = canopy.half_width_at(share, canopy.bow_y(share) + offset)
        yield Joint(np.column_stack([x, canopy.bow_y(share) + offset]), 0.0, 0.050, False, False, True)
    aft_y = np.full(40, canopy.AFT_Y + 0.03)
    yield Joint(np.column_stack([canopy.half_width_at(share, aft_y), aft_y]), 0.0, 0.050, False, False, True)


def upper_joints():
    """The right half of the upper skin."""
    return _ended_on_seams([*_upper()], cuts(True))


def lower_joints():
    """The right half of the underside."""
    return _ended_on_seams([*_lower()], cuts(False))


def _closed(polygon):
    return np.vstack([polygon, polygon[:1]])


def cuts(upper):
    """Every gap and edge a seam may end on, right half, as lines."""
    yield layout.outline()[: len(layout.outline()) // 2 + 1]
    yield _line((-1.0, layout.RADOME_Y), (1.0, layout.RADOME_Y))
    yield _line((0.0, 9.0), (0.0, -8.5))
    for surface in layout.surfaces():
        if surface.side > 0:
            yield _closed(surface.polygon)
    if upper:
        yield _closed(openings.well_outline("Airbrake"))
        yield _closed(openings.door_outline("Gun"))
        yield canopy.skirt_outline()
        yield _line(*layout.nacelle_end())
        return
    for name in ("Nose", "Main", "Bay"):
        yield _closed(openings.well_outline(name))
    yield _closed(layout.mouth())


# How far a seam may be carried on to the next one; else it is cut back
LONGEST_REACH = 0.45


def _ended_on_seams(joints, cuts):
    """The seams with each end brought to another seam or a gap: none stops in
    open skin, and none runs on past the last it crosses."""
    lines, cuts = [joint.points for joint in joints], list(cuts)
    # Moving one seam's end may leave another's behind: settle them together
    for _ in range(4):
        for index, joint in enumerate(joints):
            if joint.loose:
                continue
            others = [line for at, line in enumerate(lines) if at != index and joints[at].groove]
            points = _end_moved(lines[index], others + cuts)
            lines[index] = _end_moved(points[::-1], others + cuts)[::-1]
    return [replace(joint, points=line) for joint, line in zip(joints, lines)]


def _end_moved(points, others):
    """A line with its last point where it meets the nearest of the others."""
    start, end = points[-2], points[-1]
    length = np.linalg.norm(end - start)
    shares = np.concatenate([_crossings(start, end, other) for other in others])
    reach = (shares - 1) * length
    # On one already, within what a tape's width hides
    if len(reach) and np.abs(reach).min() < 0.012:
        return points
    ahead = reach[(reach > 0) & (reach < LONGEST_REACH)]
    behind = reach[(reach < 0) & (reach > -length + 0.01)]
    if len(ahead) and (not len(behind) or behind.max() < -0.06):
        moved = ahead.min()
    elif len(behind):
        moved = behind.max()
    elif len(points) > 2:
        # Its last stretch crosses nothing: the seam ends a corner earlier
        return _end_moved(points[:-1], others)
    else:
        return points
    return np.vstack([points[:-1], end + (end - start) / length * moved])


def _crossings(start, end, line):
    """Where a stretch, carried on both ways, crosses a line: in its lengths."""
    a, b = line[:-1], line[1:]
    along, other = end - start, b - a
    cross = along[0] * other[:, 1] - along[1] * other[:, 0]
    cross = np.where(np.abs(cross) < 1e-9, np.nan, cross)
    offset = a - start
    share = (offset[:, 0] * other[:, 1] - offset[:, 1] * other[:, 0]) / cross
    at = (offset[:, 0] * along[1] - offset[:, 1] * along[0]) / cross
    return share[(at >= -1e-6) & (at <= 1 + 1e-6)]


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
    (-0.78, 5.20, 0.18, 0.22, 0.03), (0.90, 2.05, 0.26, 0.34, 0.05), (-0.92, 1.75, 0.20, 0.26, 0.04),
    (1.62, 2.05, 0.16, 0.34, 0.03), (-1.62, 0.30, 0.16, 0.34, 0.03), (0.78, -0.95, 0.20, 0.30, 0.04),
    (-0.80, -1.70, 0.20, 0.30, 0.04), (0.72, -4.55, 0.34, 0.42, 0.07), (-0.72, -4.45, 0.34, 0.42, 0.07),
    (0.74, -6.30, 0.26, 0.30, 0.05), (-0.70, -6.42, 0.30, 0.26, 0.05), (2.90, -3.40, 0.18, 0.18, 0.05),
    (-3.05, -2.60, 0.18, 0.26, 0.05), (4.25, -3.95, 0.16, 0.16, 0.04), (-4.30, -4.10, 0.16, 0.16, 0.04),
    (0.22, 6.78, 0.12, 0.16, 0.03), (0.58, 5.35, 0.12, 0.12, 0.03), (-0.56, 5.95, 0.12, 0.16, 0.03),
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
            (_line((1.56, 1.35), (1.18, 1.85), (0.62, 2.10), (0.42, 1.80), (0.42, -0.70), (0.86, -0.98), (1.56, -0.62)), 0.30),
            (_line((-1.56, -0.62), (-0.86, -0.98), (-0.42, -0.70), (-0.055, -0.70), (-0.055, -3.50), (-0.40, -3.72), (-1.56, -3.55)), -0.30),
            (_line((2.42, -1.75), (3.66, -1.95), (3.62, -4.80), (2.42, -6.25)), -0.28),
            (_line((-3.66, -1.95), (-4.78, -3.46), (-5.08, -5.45), (-3.62, -4.80)), 0.35),
            (_line((0.32, 6.92), (0.66, 6.98), (0.86, 6.2), (0.36, 6.0)), 0.4),
            (_line((-0.055, -3.5), (-0.40, -3.72), (-0.40, -5.62), (-0.055, -5.62)), 0.5),
        )
    return (
        (_line((0.42, 6.20), (0.90, 6.42), (0.98, 5.66), (0.43, 5.42)), 0.5),
        (_line((-0.36, 6.72), (-0.72, 6.82), (-0.90, 6.42), (-0.42, 6.20)), -0.5),
        (_line((0.56, 1.10), (1.28, 0.86), (1.28, -0.20), (0.56, -0.20)), 0.4),
        (_line((-1.26, -3.55), (-0.20, -3.55), (-0.20, -5.40), (-1.26, -5.40)), -0.5),
        (_line((-2.42, -1.75), (-3.66, -1.95), (-3.62, -4.70), (-2.42, -4.9)), 0.4),
    )


def stencils(upper):
    """Lines of tiny marks near what a ground crew reads: x, y, length, rows."""
    if upper:
        return (
            (0.94, 4.72, 0.13, 2), (-0.96, 4.84, 0.13, 2), (0.50, 6.22, 0.10, 2), (1.02, 0.35, 0.16, 3),
            (-1.02, 0.12, 0.14, 2), (3.05, -4.95, 0.12, 2), (-3.05, -4.95, 0.12, 2), (2.60, -0.2, 0.18, 2),
            (-2.60, -0.2, 0.18, 2), (0.84, 3.30, 0.16, 3), (-0.99, 3.42, 0.16, 3), (4.30, -3.8, 0.11, 2),
        )
    return (
        (0.62, 6.50, 0.12, 2), (0.76, 5.62, 0.16, 3), (-0.80, 5.02, 0.13, 2), (0.92, 1.80, 0.16, 3),
        (-0.92, 1.56, 0.14, 2), (1.40, 2.45, 0.15, 2), (-1.40, 2.45, 0.15, 2), (0.80, -4.90, 0.14, 2),
        (0.60, -0.40, 0.12, 2), (-0.62, 3.60, 0.12, 2), (1.95, -0.6, 0.16, 2), (-1.95, -0.6, 0.16, 2),
    )


def mirrored(points):
    return points * (-1, 1)
