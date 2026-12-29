"""The primed structure every well is lined with: skins, frames and pipework."""

from dataclasses import dataclass, field

import numpy as np

from .. import openings, shape
from . import kit, parts

PRIMER = "Bay_Primer"
FRAME = "Bay_Frame"
# A skin's rim reaches this far into the well: the shelf laps over its end
SHELF_ABOVE_SKIN = openings.RIM_DEPTH - 0.008


def skin_z(x, y):
    return shape.lower_z(np.asarray(x, float), np.asarray(y, float))


@dataclass
class Well:
    """A closed box above an opening: its walls' outline from above and its roof."""

    outline: np.ndarray
    opening: np.ndarray
    roof_z: float
    level: parts.Level
    corner: float = 0.05
    parts: list = field(default_factory=list)

    def add(self, *geometries):
        self.parts += [each for each in geometries if each is not None]

    def shell(self):
        """The shelf round the opening, the walls and the roof, seen from inside."""
        outline = kit.rounded(self.outline, self.corner, self.level.steps(3), closed=True)
        outline = kit._wound(outline, True)
        hole = kit.inset(kit._wound(_subdivided(self.opening, self.level.steps(3)), True), -openings.FILL_OVERLAP)
        shelf = kit.sheet(outline, PRIMER, [hole])
        points = shelf.vertices
        points[:, 2] += skin_z(points[:, 0], points[:, 1]) + SHELF_ABOVE_SKIN
        low = skin_z(outline[:, 0], outline[:, 1]) + SHELF_ABOVE_SKIN
        rings = [np.column_stack([outline, low])]
        steps = ((0.0, 0.035), (0.010, 0.010), (0.035, 0.0)) if self.level.fair else ((0.0, 0.0),)
        for inward, below in steps:
            ring = kit.inset(outline, inward) if inward else outline
            rings.append(np.column_stack([ring, np.full(len(ring), self.roof_z - below)]))
        self.add(shelf, kit.turned_in(kit.loft(rings, PRIMER, (False, True))))

    def mesh(self):
        return kit.join(self.parts)


def _subdivided(outline, count):
    share = np.arange(count) / count
    following = np.roll(outline, -1, 0)
    return (outline[:, None] + (following - outline)[:, None] * share[None, :, None]).reshape(-1, 2)


# --- Frames -------------------------------------------------------------------


def frame(line, depth, level, flange=0.022, holes=0.0, material=PRIMER):
    """A pressed frame along a line in XY, standing to the line's left.

    The web lies in the plane, with a flange along its free edge. `holes` is
    the pitch of its lightening holes.
    """
    line = np.asarray(line, float)
    free = _offset(line, depth)
    openings_ = []
    if holes and level.fine:
        for a, b, c, d in zip(line, line[1:], free, free[1:]):
            length = np.linalg.norm(b - a)
            count = int((length - depth * 2) / holes)
            for index in range(count):
                t = (index + 1) / (count + 1)
                middle = ((a + (b - a) * t) + (c + (d - c) * t)) / 2
                openings_.append(kit.circle(depth * 0.27, 7, middle))
    web = kit.sheet(np.vstack([line, free[::-1]]), material, openings_)
    if not level.fair:
        return web
    edge = kit.prism(np.vstack([free, _offset(line, depth + 0.004)[::-1]]), flange, material, bevel=0)
    return kit.join([web, edge])


def _offset(line, distance):
    """An open line moved to its left, corners mitred."""
    forward = kit._unit(np.diff(line, axis=0))
    normal = np.stack([-forward[:, 1], forward[:, 0]], 1)
    before = np.vstack([normal[:1], normal])
    after = np.vstack([normal, normal[-1:]])
    share = np.maximum(1 + (before * after).sum(1), 0.3)
    return line + (before + after) / share[:, None] * distance


def across(y):
    """Puts a frame drawn in (x, z) across the jet at a station."""
    return np.array([[1.0, 0, 0, 0], [0, 0, -1, y], [0, 1, 0, 0], [0, 0, 0, 1]])


def stringer(start, end, up, level, width=0.020, depth=0.020, material=PRIMER):
    """A Z-section along a wall; `up` stands off it."""
    start, end = np.asarray(start, float), np.asarray(end, float)
    matrix = np.array(kit.along((start + end) / 2, end - start, up))
    length = np.linalg.norm(end - start)
    web = kit.box((depth, 0.004, length), material, 0).moved(depth / 2)
    if not level.fair:
        return web.at(matrix)
    lip = kit.box((0.004, width * 0.7, length), material, 0).moved(depth, width * 0.33)
    return kit.join([web, lip]).at(matrix)


def rivet_line(start, end, normal, level, pitch=0.045, radius=0.0036, material=PRIMER):
    """Heads at even steps along a line."""
    if not level.fine:
        return None
    start, end = np.asarray(start, float), np.asarray(end, float)
    count = max(int(np.linalg.norm(end - start) / pitch), 1)
    share = (np.arange(count) + 0.5) / count
    points = start + (end - start) * share[:, None]
    return kit.dome(points, np.repeat([normal], count, 0), radius, material)


# --- Equipment -----------------------------------------------------------------


def bottle(centre, axis, length, radius, level, material="Gear_White", foot=(0, 0, 1)):
    """A pressure vessel held by two straps to the wall on its `foot` side."""
    half = length / 2
    profile = [(-half, 0), (-half + radius * 0.10, radius * 0.6), (-half + radius * 0.5, radius)]
    profile += [(-z, r) for z, r in profile[::-1]]
    made = [kit.lathe(profile, material, (12, 8, 6)[level.detail])]
    if level.fair:
        made.append(kit.lathe([(half - 0.004, radius * 0.34), (half + 0.012, radius * 0.34), (half + 0.012, radius * 0.18),
                               (half + 0.026, radius * 0.18), (half + 0.026, 0)], "Metal_Steel", 8))
    out = [kit.join(made).at(kit.along(centre, axis, foot))]
    if level.fine:
        centre, axis, foot = np.asarray(centre, float), kit._unit(np.asarray(axis, float)), np.asarray(foot, float)
        for share in (-0.55, 0.55):
            at = centre + axis * half * share
            out.append(parts.collar(at, axis, 0.016, radius * 1.045, level, "Metal_Steel", 0.0015, 12))
            out.append(kit.box((radius * 0.5, 0.05, 0.016), FRAME, 0.002).at(kit.along(at + foot * radius * 1.15, axis, foot)))
    return kit.join(out)


def crate(centre, size, up, level, forward=(0, 1, 0), material=FRAME, plugs=2, label=True):
    """An avionics box: a lidded case with screws, plugs and a plate.

    `up` is the face that looks into the well, `size` its (along `forward`,
    across, depth).
    """
    length, width, depth = size
    if not level.fair:
        return kit.box(size, material, 0).at(kit.along(centre, up, forward))
    made = [
        kit.box((length, width, depth * 0.72), material, 0).moved(z=-depth * 0.14),
        kit.box((length * 0.97, width * 0.96, depth * 0.30), material, 0.003).moved(z=depth * 0.35),
    ]
    if not level.fine:
        made += _plain_crate_face(length, width, depth, min(plugs, 3), label)
    else:
        corners = [(x * length * 0.44, y * width * 0.42, depth * 0.5) for x in (-1, 0, 1) for y in (-1, 1)]
        made.append(kit.dome(corners, [(0, 0, 1)] * len(corners), 0.0042, "Metal_Steel", 6))
        for y in (-1, 1):
            made.append(kit.box((length * 0.5, 0.018, 0.004), material, 0).moved(0, y * (width / 2 + 0.008), -depth * 0.46))
        for index in range(plugs):
            x = (index - (plugs - 1) / 2) * min(width / max(plugs, 1), 0.045)
            plug = kit.lathe([(-0.002, 0.0115), (0.010, 0.0135), (0.024, 0.0135), (0.030, 0.008), (0.030, 0)], "Metal_Dark", 7)
            made.append(plug.at(kit.along((length / 2, x, -depth * 0.1), (1, 0, 0))))
        if label:
            made.append(kit.box((length * 0.30, width * 0.30, 0.0016), "Gear_White", 0).moved(-length * 0.15, 0, depth * 0.505))
    return kit.join(made).at(kit.along(centre, up, forward))


def _plain_crate_face(length, width, depth, plugs, label):
    """A box's plugs and plate where only its outline is made."""
    made = []
    for index in range(plugs):
        x = (index - (plugs - 1) / 2) * min(width / max(plugs, 1), 0.045)
        plug = kit.lathe([(-0.002, 0.0130), (0.026, 0.0130), (0.030, 0)], "Metal_Dark", 5)
        made.append(plug.at(kit.along((length / 2, x, -depth * 0.1), (1, 0, 0))))
    if label:
        x, y = length * 0.15, width * 0.15
        plate = kit.sheet([(-x, -y), (x, -y), (x, y), (-x, y)], "Gear_White")
        made.append(plate.moved(-length * 0.15, 0, depth * 0.505 + 0.0008))
    return made


def manifold(centre, size, up, level, forward=(0, 1, 0), ports=4):
    """A machined valve block with solenoids on top and unions down its sides."""
    length, width, depth = size
    made = [kit.box(size, "Wheel_Alloy", 0.004 if level.fair else 0)]
    if level.fair:
        for index in range(ports):
            x = (index + 0.5) / ports * length - length / 2
            cap = kit.lathe([(depth / 2, 0.013), (depth / 2 + 0.022, 0.013), (depth / 2 + 0.024, 0)],
                            "Metal_Dark" if index % 2 else "Metal_Steel", level.round(11))
            made.append(cap.moved(x, width * 0.16 * (1 if index % 2 else -1)))
            if level.fine:
                side = 1 if index % 2 else -1
                made.append(parts.fitting((x, side * width / 2, 0), (0, side, 0), 0.006, level, (kit.RED, kit.BLUE)[index % 2]))
    return kit.join(made).at(kit.along(centre, up, forward))


def hook(centre, level, open_degrees=90):
    """An uplock: a latch between two cheeks under a small jack, hanging from a
    roof, its throat at `centre`.

    The latch stands open, as it does with the gear down: shut, its lip would
    lie across the way the leg's pin comes in.
    """
    cheek = kit.rounded([(-0.035, 0.017), (0.035, 0.017), (0.045, 0.075), (-0.045, 0.075)], 0.008, level.steps(2), closed=True)
    latch = np.array([(-0.026, 0.055), (0.018, 0.055), (0.030, 0.022), (0.026, -0.022), (-0.012, -0.030), (-0.016, -0.018),
                      (0.012, -0.015), (0.015, 0.012), (-0.020, 0.026)])
    sine, cosine = np.sin(np.radians(open_degrees)), np.cos(np.radians(open_degrees))
    latch = latch @ np.array([[cosine, sine], [-sine, cosine]])
    turn = kit.along(centre, (1, 0, 0), (0, 1, 0))
    made = [kit.prism(latch, 0.010, "Metal_Steel", bevel=0.002).at(turn)]
    if level.fair:
        for x in (-0.013, 0.013):
            made.append(kit.prism(cheek, 0.006, FRAME, bevel=0.0015).moved(z=x).at(turn))
        made.append(parts.pin(np.asarray(centre) + (0, 0, 0.045), (1, 0, 0), 0.034, 0.007, parts.Level(1)))
    return kit.join(made)


def branches(random, count, starts, ends, level, radius=0.0055, bend=0.03, sag=0.0):
    """Lines that leave a run at one place and end at another.

    `starts` and `ends` each give (position, direction it leaves by).
    """
    made = []
    for index in range(count):
        a, leave = starts(random)
        b, arrive = ends(random)
        a, b, leave, arrive = (np.asarray(each, float) for each in (a, b, leave, arrive))
        first, last = a + leave * random.uniform(0.03, 0.07), b + arrive * random.uniform(0.03, 0.06)
        middle = np.where(random.random(3) < 0.5, first, last)
        points = _distinct([a, first, middle, last, b])
        band = (kit.RED, kit.BLUE, None, kit.AMBER)[index % 4]
        if index % 3 == 2:
            made.append(parts.hose([a, first, (first + last) / 2 + (0, 0, -sag), last, b], radius * 1.5, level, band))
        else:
            made.append(parts.pipe(points, radius, level, bend, band=band))
    return made


def _distinct(points):
    out = [points[0]]
    for point in points[1:]:
        if np.linalg.norm(point - out[-1]) > 0.012:
            out.append(point)
    return out
