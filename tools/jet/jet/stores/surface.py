"""Marks laid on a store's skin: panels, seams, screws and stencils.

A `place` puts metres along a skin, to the right and up as one reads it, at a
point of it. It takes (n, 2) and a height over the skin, and gives (n, 3).
"""

import numpy as np

from ..gear import kit
from .strokes import strokes

# Over the skin, so that neither shows through the other from across the hangar
LIFT = 0.0008
GROOVE_WIDTH = 0.004
SEAM = "Metal_Dark"
INK = "Gear_White"
PALE = (0.95, 0.95, 0.90)


class Hull:
    """A long body as rings of points, each at one station, nose or tail first."""

    def __init__(self, rings):
        rings = np.asarray(rings, float)
        self.rings = rings if rings[0, 0, 1] < rings[-1, 0, 1] else rings[::-1]
        self.stations = self.rings[:, 0, 1]

    def ring(self, y):
        """The section at a station, as the flat faces between two rings have it."""
        index = int(np.clip(np.searchsorted(self.stations, y) - 1, 0, len(self.stations) - 2))
        low, high = self.stations[index], self.stations[index + 1]
        share = np.clip((y - low) / (high - low), 0, 1)
        return self.rings[index] * (1 - share) + self.rings[index + 1] * share

    def at(self, y, degrees):
        """Where a ray across the body from its middle leaves it."""
        ring = self.ring(y)
        middle = ring.mean(0)
        way = np.array([np.cos(np.radians(degrees)), np.sin(np.radians(degrees))])
        a = ring[:, [0, 2]] - middle[[0, 2]]
        run = np.roll(a, -1, 0) - a
        turn = way[0] * run[:, 1] - way[1] * run[:, 0]
        turn = np.where(np.abs(turn) < 1e-12, 1e-12, turn)
        out = (a[:, 0] * run[:, 1] - a[:, 1] * run[:, 0]) / turn
        along = (a[:, 0] * way[1] - a[:, 1] * way[0]) / turn
        hit = out[(along > -1e-9) & (along < 1 + 1e-9) & (out > 0)].max()
        return np.array([middle[0] + way[0] * hit, y, middle[2] + way[1] * hit])

    def normal(self, y, degrees):
        run = self.at(y + 0.004, degrees) - self.at(y - 0.004, degrees)
        round_ = self.at(y, degrees + 0.4) - self.at(y, degrees - 0.4)
        normal = np.cross(run, round_)
        normal /= np.linalg.norm(normal)
        away = self.at(y, degrees) - self.ring(y).mean(0)
        return normal if normal @ away > 0 else -normal

    def place(self, y, degrees, along=False):
        """A place on the skin. What is set there reads along the body from
        beside it, or across it with `along`."""
        middle, normal = self.at(y, degrees), self.normal(y, degrees)
        up = np.array([0.0, 0, 1]) - normal * normal[2]
        if np.linalg.norm(up) < 0.2:
            up = np.array([1.0, 0, 0]) - normal * normal[0]
        up /= np.linalg.norm(up)
        right = np.cross(up, normal)
        if along:
            up, right = right, -up

        def place(points, lift=LIFT):
            made = []
            for u, v in np.atleast_2d(points):
                target = middle + right * u + up * v
                centre = self.ring(target[1]).mean(0)
                angle = np.degrees(np.arctan2(target[2] - centre[2], target[0] - centre[0]))
                made.append(self.at(target[1], angle) + normal * lift)
            return np.array(made)

        return place

    def seam(self, y, width=GROOVE_WIDTH, material=SEAM, tint=1.0, lift=LIFT / 2):
        """A band round the body: the joint between two sections, or a stripe."""
        rings = []
        for at in (y - width / 2, y + width / 2):
            ring = self.ring(at)
            away = ring - ring.mean(0)
            rings.append(ring + away / np.linalg.norm(away, axis=1)[:, None] * lift * 1.6)
        return kit.loft(rings, material, (False, False)).tinted(tint)

    def screws(self, y, count, size=0.0045, start=7.0):
        angles = start + np.arange(count) * 360 / count
        return kit.dome([self.at(y, each) for each in angles], [self.normal(y, each) for each in angles], size, "Metal_Steel", 5)


def flat(origin, right, up):
    """A place on a flat face."""
    origin, right, up = (np.asarray(each, float) for each in (origin, right, up))
    normal = np.cross(right, up)

    def place(points, lift=LIFT):
        points = np.atleast_2d(points)
        return origin + points[:, :1] * right + points[:, 1:] * up + normal * lift

    return place


def cut_rectangle(width, height, cut):
    w, h = width / 2, height / 2
    return np.array([(-w, -h + cut), (-w + cut, -h), (w - cut, -h), (w, -h + cut), (w, h - cut), (w - cut, h), (-w + cut, h), (-w, h - cut)])


def _split(outline, longest=0.09):
    """A closed outline with points close enough to follow a curved skin."""
    made = []
    for start, end in zip(outline, np.roll(outline, -1, 0)):
        count = max(int(np.ceil(np.linalg.norm(end - start) / longest)), 1)
        made += [start + (end - start) * step / count for step in range(count)]
    return np.array(made)


def groove(place, outline, width=GROOVE_WIDTH, material=SEAM, tint=1.0):
    """A line round a closed outline, which goes counterclockwise."""
    outer = _split(np.asarray(outline, float))
    inner = kit.inset(outer, width)
    count = len(outer)
    here = np.arange(count)
    after = (here + 1) % count
    faces = np.stack([here, after, after + count, here + count], 1)
    return kit.solid(place(np.vstack([outer, inner])), faces, material).tinted(tint)


def panel(place, width, height, cut=0.012, screws=True):
    """An access panel: its groove, and a screw by each corner and between."""
    made = [groove(place, cut_rectangle(width, height, cut))]
    if screws:
        w, h = width / 2 - 0.014, height / 2 - 0.014
        count = max(int(width / 0.10), 1)
        spots = [(x, y) for x in np.linspace(-w, w, count + 1) for y in (-h, h)]
        normal = np.cross(*(np.diff(place([(0, 0), (0.01, 0), (0, 0.01)]), axis=0)[[0, 1]]))
        normal /= np.linalg.norm(normal)
        made.append(kit.dome(place(spots, 0), np.repeat(normal[None], len(spots), 0), 0.0045, "Metal_Steel", 5))
    return made


def filled(place, outline, material=INK, tint=PALE, lift=LIFT):
    """A small convex patch."""
    outline = np.asarray(outline, float)
    fan = np.stack([np.zeros(len(outline) - 2, int), np.arange(1, len(outline) - 1), np.arange(2, len(outline))], 1)
    return kit.solid(place(outline, lift), fan, material).tinted(tint)


def words(place, text, height, tint=PALE, centre=True):
    """A line of stencilled capitals."""
    quads, width = strokes(text)
    points = quads.reshape(-1, 2) - ((width / 2, 0.5) if centre else (0, 0.5))
    return kit.solid(place(points * height), np.arange(len(points)).reshape(-1, 4), INK).tinted(tint)


def arrow(place, size, tint=PALE):
    """A triangle that points up, for where to lift or to ground."""
    return filled(place, np.array([(-0.5, 0), (0.5, 0), (0, 0.8)]) * size, tint=tint)
