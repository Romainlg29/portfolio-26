"""Hardware used all over the gear: pins, bolts, pipes, hoses and jacks."""

from dataclasses import dataclass
from itertools import pairwise

import numpy as np

from . import kit


@dataclass(frozen=True)
class Level:
    """How fine to build at a level of detail."""

    detail: int

    @property
    def fine(self):
        """Whether to make what only a camera at arm's length sees."""
        return self.detail == 0

    @property
    def fair(self):
        return self.detail <= 1

    def round(self, sides):
        """Sides of something round, from the number that would look perfect."""
        return max((round(sides * 0.80), round(sides * 0.54), round(sides * 0.4))[self.detail], 5 if sides < 16 else 8)

    def steps(self, count):
        """Segments of a bend or a fillet."""
        return (count, max(count // 2, 1), 1)[self.detail]

    def cast(self, triangles):
        return max(int(triangles * (0.60, 0.19, 0.09)[self.detail]), 40)


def bolt(position, direction, size, material="Metal_Steel", washer=True):
    """A hexagon head on a washer. `size` is the head's radius."""
    if not washer:
        return kit.lathe([(-size * 0.2, size), (size * 0.7, size * 0.92), (size * 0.7, 0)], material, 6,
                         crease_degrees=40).at(kit.along(position, direction))
    head = kit.lathe(
        [(0, size * 0.98), (size * 0.7, size * 0.98), (size * 0.85, size * 0.8), (size * 0.85, 0)],
        material, 6, crease_degrees=40,
    )
    disc = kit.lathe([(-size * 0.2, size * 1.35), (size * 0.12, size * 1.3), (size * 0.12, size * 0.8)],
                       material, 10)
    return kit.join([head, disc]).at(kit.along(position, direction))


def bolt_circle(centre, axis, radius, count, size, material="Metal_Steel", start=0.0, washer=True):
    matrix = kit.along(centre, axis)
    turned = kit.join(
        [bolt((*point, 0), (0, 0, 1), size, material, washer) for point in kit.circle(radius, count, start=start)]
    )
    return turned.at(matrix)


def pin(centre, axis, length, radius, level, material="Metal_Steel"):
    """A hinge pin with bushes, a bored end and a nut, across a lug."""
    half = length / 2
    r = radius
    end = [
        (half - r * 0.5, r * 1.45), (half + r * 0.18, r * 1.4), (half + r * 0.22, r * 1.05),
        (half + r * 0.62, r * 0.96), (half + r * 0.62, 0),
    ]
    if not level.fine:
        end = [(half + r * 0.4, r * 1.2), (half + r * 0.4, 0)]
    profile = [(-z, radius_at) for z, radius_at in end[::-1]] + end
    return kit.lathe(profile, material, 9 if level.fine else 6, crease_degrees=35).at(kit.along(centre, axis))


def collar(centre, axis, length, radius, level, material="Gear_White", lip=0.004, sides=26):
    """A band round a tube with rounded shoulders."""
    half = length / 2
    profile = [(-half, radius - 2 * lip), (0.5 * lip - half, radius), (half - 0.5 * lip, radius), (half, radius - 2 * lip)]
    return kit.lathe(profile, material, level.round(sides)).at(kit.along(centre, axis))


def spanner_nut(centre, axis, length, radius, level, material="Metal_Steel"):
    """A slotted gland nut."""
    if not level.fine:
        return collar(centre, axis, length, radius, level, material)
    return kit.prism(kit.notched(radius, radius * 0.07, 16), length, material, bevel=0.0).at(
        kit.along(centre, axis)
    )


def fitting(position, direction, radius, level, band=None, material="Metal_Steel"):
    """A pipe's union: a hexagon nut, a sleeve and a coloured band."""
    r = radius
    if not level.fair:
        return None
    profile = [(0, r * 1.75), (r * 2.7, r * 1.85), (r * 4.6, r)]
    parts = [kit.lathe(profile if level.fine else profile[:2], material, 6, crease_degrees=40)]
    if band is not None and level.fine:
        parts.append(
            kit.lathe([(r * 5.0, r * 1.16), (r * 7.6, r * 1.16)], "Gear_White", 6).tinted(band)
        )
    return kit.join(parts).at(kit.along(position, direction))


def pipe(points, radius, level, bend=None, material="Metal_Steel", band=None, sides=6, ends=True):
    """A rigid line with bends of a real radius and a union at each end."""
    bend = radius * 4 if bend is None else bend
    path = kit.rounded(points, bend, level.steps(2))
    parts = [kit.tube(path, radius, material, max(level.round(sides), 5) if level.fair else 4, caps=not ends)]
    if ends:
        parts += _unions(path, radius, level, band)
    return kit.join(parts)


def hose(points, radius, level, band=None, sides=6):
    """A flexible hose hung through points, crimped into a union at each end."""
    path = kit.curve(points, (3, 2, 2)[level.detail])
    parts = [kit.tube(path, radius, "Hose_Rubber", level.round(sides) if level.fair else 5, caps=False)]
    return kit.join(parts + _unions(path, radius, level, band))


def _unions(path, radius, level, band):
    return [
        fitting(path[0], path[1] - path[0], radius, level, band),
        fitting(path[-1], path[-2] - path[-1], radius, level, band),
    ]


def clip(position, along, away, radius, level, reach=0.012):
    """A cushioned clamp that holds a line off a surface, `away` from it."""
    if not level.fine:
        return None
    position, away = np.asarray(position, float), np.asarray(away, float)
    band = kit.lathe([(-0.005, radius * 0.9), (-0.005, radius * 1.35), (0.005, radius * 1.35), (0.005, radius * 0.9)],
                     "Metal_Steel", 6).at(kit.along(position, along))
    foot = kit.box((reach * 1.2, 0.009, radius * 1.2), "Metal_Steel", 0).at(
        kit.along(position - away * (reach * 0.5 + radius), along, away)
    )
    return kit.join([band, foot])


def clipped_line(points, radius, level, away, spacing=0.12, material="Metal_Steel", band=None):
    """A line down a surface with clamps at even steps."""
    points = np.asarray(points, float)
    parts = [pipe(points, radius, level, material=material, band=band)]
    if level.fine:
        for start, end in pairwise(points):
            length = np.linalg.norm(end - start)
            for step in np.arange(spacing * 0.6, length - spacing * 0.3, spacing):
                spot = start + (end - start) * step / length
                parts.append(clip(spot, end - start, away, radius, level))
    return kit.join(parts)


def jack_barrel(length, radius, level, material="Gear_White"):
    """A hydraulic jack's cylinder along Z from its eye at the origin."""
    r = radius
    body = kit.lathe(
        kit.rounded(
            [(r * 0.7, 0), (r * 0.7, r * 0.8), (r * 1.3, r), (length - r * 1.6, r), (length - r * 1.6, r * 1.18),
             (length - r * 0.4, r * 1.18), (length, r * 0.9), (length, 0)],
            r * 0.12, 1,
        ),
        material, level.round(16),
    )
    parts = [body, _eye(r * 0.75, r * 1.1, level, material)]
    if level.fair:
        parts.append(kit.lathe([(length, r * 0.9), (length + r * 0.35, r * 0.9), (length + r * 0.35, r * 0.4)],
                               "Metal_Steel", 6))
    if level.fine:
        parts.append(pipe([(r * 1.05, 0, r * 2), (r * 1.7, 0, r * 2), (r * 1.7, 0, length - r), (r * 1.05, 0, length - r)],
                          r * 0.16, level))
        parts.append(collar((0, 0, r * 2.6), (0, 0, 1), r * 0.8, r * 1.08, level, "Metal_Steel", r * 0.05, 14))
    return kit.join(parts)


def jack_rod(length, radius, level):
    """The jack's chrome rod along Z from its eye at the origin."""
    r = radius
    shaft = kit.lathe([(r * 0.7, r), (length, r), (length, 0)], "Metal_Chrome", level.round(14))
    neck = kit.lathe([(r * 0.6, 0), (r * 0.6, r * 1.35), (r * 2.2, r * 1.35), (r * 2.6, r)], "Metal_Steel", 6,
                     crease_degrees=40)
    return kit.join([shaft, neck, _eye(r * 1.15, r * 1.5, level, "Metal_Steel")])


def slim_jack(barrel, rod, radius, level):
    """A small jack's two halves, each along Z from its own eye: a door's."""
    r, sides = radius, (8, 6, 4)[level.detail]
    profile = [(r, r * 0.7), (r * 1.3, r), (barrel - r, r), (barrel - r, r * 1.2), (barrel, r * 1.2), (barrel, r * 0.6)]
    body = kit.lathe(profile if level.fine else [(r, r), (barrel, r), (barrel, r * 0.5)],
                     "Metal_Titanium", sides)
    shaft = kit.lathe([(r, r * 0.55), (rod, r * 0.55)], "Metal_Chrome", sides)
    eye = [(-r * 0.9, 0), (-r * 0.9, r), (r * 0.9, r), (r * 0.9, 0)]
    ends = [kit.lathe(eye if level.fine else eye[1:3], "Metal_Steel", (7, 4, 4)[level.detail]).at(
        kit.along((0, 0, 0), (1, 0, 0))) for _ in range(2)]
    return kit.join([body, ends[0]]), kit.join([shaft, ends[1]])


def _eye(radius, width, level, material):
    """A spherical bearing's housing about the origin, across X."""
    ring = kit.lathe(
        [(-width / 2, radius * 0.5), (-width / 2, radius * 1.45), (width / 2, radius * 1.45), (width / 2, radius * 0.5)],
        material, level.round(14),
    ).at(kit.along((0, 0, 0), (1, 0, 0)))
    if not level.fine:
        return ring
    half, r = width / 2 + radius * 0.28, radius * 0.62
    through = kit.lathe([(-half, 0), (-half, r), (half, r), (half, 0)], "Metal_Steel", 6, crease_degrees=40)
    return kit.join([ring, through.at(kit.along((0, 0, 0), (1, 0, 0)))])


def loom(points, radius, level, strands=2):
    """A bundle of wires laced together at steps."""
    path = kit.curve(points, max(level.steps(3), 2))
    if not level.fine:
        return kit.tube(path, radius, "Wire_Loom", 5)
    offsets = kit.circle(radius * 0.50, strands)
    parts = [
        kit.tube(path + (0, *offset), radius * 0.62, "Wire_Loom", 4) for offset in offsets
    ]
    for index in range(2, len(path) - 1, 4):
        parts.append(
            kit.lathe([(-0.004, radius), (-0.004, radius * 1.18), (0.004, radius * 1.18), (0.004, radius)],
                      "Hose_Rubber", 5).at(kit.along(path[index], path[index + 1] - path[index]))
        )
    return kit.join(parts)
