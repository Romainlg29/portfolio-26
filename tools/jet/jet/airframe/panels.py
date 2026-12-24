"""The marks on the skin that run along it: joints, taped seams, fasteners.

All of it is in planform metres on one skin, the right side drawn and mirrored.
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
    # The mesh has edges along it: a long seam that crosses its triangles
    # wavers, as each lays the texture out straight
    traced: bool = False


TRACED_PITCH = 0.09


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


def _wing(ribs):
    """Joints both skins of the wing share, but for the one across its middle."""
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
    yield Joint(_line(*ribs), 0.0, 0.055, False)


def _upper():
    yield from _wing(((2.42, -1.75), (3.66, -1.95), (4.88, -3.60)))
    yield Joint(_line((0.0, 7.02), (0.32, 6.92), (0.66, 6.98)), 0.045, 0.040)
    yield Joint(_line((0.27, 7.45), (0.27, 6.95)), 0.0, 0.045)
    yield Joint(_line((0.32, 6.92), (0.36, 5.75)), 0.0, 0.045, False)
    yield _radome_band()
    yield Joint(_curve((0.60, 6.99), (0.755, 6.10), (0.88, 4.98)), 0.045, 0.040, traced=True)
    yield Joint(_line((0.36, 6.26), (0.70, 6.36)), 0.0, 0.040)
    yield Joint(_line((0.46, 5.50), (0.80, 5.62)), 0.0, 0.040, False)
    yield Joint(_line((0.90, 4.92), (0.98, 3.76)), 0.045, 0.040, traced=True)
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
    # Aft of the plates over the hardpoints
    yield from _wing(((2.42, -2.10), (3.66, -3.30), (4.88, -3.60)))
    yield Joint(_line((0.0, 7.10), (0.30, 6.98), (0.62, 7.08)), 0.045, 0.040)
    yield Joint(_line((0.32, 6.97), (0.42, 5.10), (0.60, 4.86)), 0.045, 0.045)
    yield _radome_band()
    yield Joint(_curve(*_level(-0.19, (7.05, 6.2, 5.10))), 0.045, 0.040, traced=True)
    yield Joint(_line((0.42, 6.20), (0.90, 6.42)), 0.04, 0.045)
    yield Joint(_line((0.43, 5.42), (0.98, 5.66)), 0.0, 0.045)
    yield Joint(_line((0.36, 6.72), (0.72, 6.82)), 0.0, 0.045)
    yield Joint(_line((0.0, 4.20), (0.42, 4.30), (0.62, 4.62)), 0.045, 0.045)
    yield Joint(_line((0.56, 4.20), (0.56, -3.20)), 0.05, 0.045)
    yield Joint(_line((0.56, 3.05), (1.30, 2.72), (1.92, 2.98)), 0.05, 0.045)
    yield Joint(_teeth((1.28, 2.72), (1.28, -0.20), 0.42, 0.10), 0.055)
    yield Joint(_line((0.56, 1.10), (1.28, 0.86)), 0.0, 0.050)
    yield Joint(_line((1.28, 0.86), (1.98, 1.20)), 0.045, 0.045)
    yield Joint(_line((1.28, 2.12), (1.98, 2.30)), 0.0, 0.045)
    yield Joint(_line((1.28, 0.02), (2.02, 0.22)), 0.0, 0.045)
    # Along the intake's flank at one height
    yield Joint(_line((1.735, 2.93), (1.745, 2.22), (1.735, 1.50), (1.735, 0.12)), 0.0, 0.045, traced=True)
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


def traced(upper):
    """The seams the mesh follows, right half, as lines of close points."""
    for joint in upper_joints() if upper else lower_joints():
        if joint.traced:
            run = np.r_[0, np.cumsum(np.linalg.norm(np.diff(joint.points, axis=0), axis=1))]
            at = np.linspace(0, run[-1], int(run[-1] / TRACED_PITCH) + 2)
            yield np.column_stack([np.interp(at, run, axis) for axis in joint.points.T])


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


def repaired(upper):
    """Panels whose coating has been renewed: a point in each, how much, -1 to
    1. The whole panel is, up to its seams, or its edge would read as camouflage."""
    if upper:
        return (
            ((0.90, 0.90), 0.30), ((-0.90, -2.20), -0.30), ((3.00, -3.20), -0.28), ((-4.20, -3.90), 0.35),
            ((0.52, 6.62), 0.40), ((-0.22, -4.60), 0.50), ((-0.62, 5.95), -0.35), ((1.62, 0.20), -0.25),
        )
    return (
        ((0.70, 5.90), 0.5), ((-0.60, 6.45), -0.5), ((0.90, 0.30), 0.4), ((-0.70, -4.50), -0.5),
        ((-3.00, -3.20), 0.4), ((1.62, 2.50), 0.45), ((-1.62, 1.20), -0.45),
    )


def mirrored(points):
    return points * (-1, 1)
