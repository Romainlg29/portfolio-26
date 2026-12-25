"""What several stores share: turned bodies, seams, bands, screws, fins and lugs."""

import numpy as np

from ..gear import kit

# A store's axis is this far below its lugs' tops
LUG_DROP = 0.012
PAINT = "Missile_Grey"


def body(profile, level, material=PAINT, sides=40):
    """A body of revolution along Y from (y, radius)."""
    return kit.lathe(profile, material, level.round(sides), crease_degrees=35).at(kit.along((0, 0, 0), (0, 1, 0)))


def ogive(start, end, radius, tip, count):
    """A nose's profile from its shoulder at `start` to its tip."""
    t = np.linspace(0, 1, count)
    return [(start + (end - start) * s, tip + (radius - tip) * (1 - s**1.9) ** 0.92) for s in t]


def seam(y, radius, level):
    """The joint between two sections: a shallow dark groove's ring."""
    if not level.fine:
        return None
    return body([(y - 0.0018, radius + 0.0002), (y - 0.0018, radius + 0.0006), (y + 0.0018, radius + 0.0006), (y + 0.0018, radius + 0.0002)],
                 level, "Metal_Dark")


def band(y, width, radius, color, level):
    return body([(y, radius + 0.0004), (y + width, radius + 0.0004)], level, "Gear_White").tinted(color)


def screws(y, radius, count, level, size=0.0042):
    if not level.fine:
        return None
    angle = np.arange(count) * 2 * np.pi / count + 0.2
    ways = np.stack([np.cos(angle), np.zeros(count), np.sin(angle)], 1)
    return kit.dome(ways * radius + (0, y, 0), ways, size, "Metal_Steel", 6)


def fins(outline, angles, level, thickness=0.009, material=PAINT, foot=None):
    """Blades round the body. The outline is (distance out, along Y)."""
    made = []
    for angle in np.radians(angles):
        way = np.array((np.cos(angle), 0, np.sin(angle)))
        turn = np.identity(4)
        turn[:3, 0], turn[:3, 1], turn[:3, 2] = way, (0, 1, 0), np.cross(way, (0, 1, 0))
        made.append(kit.prism(outline, thickness, material, bevel=thickness * 0.42 if level.fair else 0).at(turn))
        if foot and level.fine:
            radius, low, high = foot
            made.append(kit.box((0.012, high - low, thickness * 2.4), material, 0.003).moved(radius + 0.002, (low + high) / 2, 0).at(turn))
    return made


def lugs(level, radius):
    """Two lugs whose tops are at the origin's height, on a strongback."""
    made = [kit.box((0.030, 0.62, 0.012), PAINT, 0.004 if level.fair else 0).moved(0, 0, -LUG_DROP - 0.003)]
    for y in (-0.18, 0.18):
        made.append(kit.prism(kit.rounded([(-0.028, -0.02), (0.028, -0.02), (0.017, LUG_DROP), (-0.017, LUG_DROP)], 0.006, 2, closed=True),
                              0.014, "Metal_Steel", [kit.circle(0.006, 8, (0, 0.001))] if level.fine else [], 0.002).at(
            kit.along((0, y, -LUG_DROP), (1, 0, 0), (0, 1, 0))))
    return made


def hung(geometries, radius):
    """Lowered from its own axis so that the lugs' tops are at the origin."""
    return kit.join(geometries).moved(z=-radius - LUG_DROP)
