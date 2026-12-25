"""One petal: an outer flap and an inner one, and the seals on their right.

Local frame: X round the nozzle, Y aft, Z out. The seals reach under the next
petal, which turns with it, so their shape comes from where that neighbour
stands at both ends of the travel.
"""

import numpy as np

from . import atlas
from . import numbers as eng
from .surface import Surface

SIDE_GAP = 0.0018
PLATE = 0.004
CLEARANCE = 0.002
SEAL_PLATE = 0.0025
OVERLAP = 0.006
BEVEL_SHARE = 0.05
CROWN = 0.0025
TOOTH = 0.034
TOOTH_START = 0.25
OUTER_SEAL_END = 0.327
WALL_START = 0.334
INNER_SEAL_END = eng.PETAL_LENGTH - 0.010


def outer_n(s):
    """The outer flap's height over its hinge: a boat tail, steeper aft."""
    share = np.asarray(s, float) / eng.PETAL_LENGTH
    return -eng.PETAL_DROP * (0.78 * share + 0.22 * share**2)


def _inner_profile():
    start, throat = np.array(eng.CONVERGENT_START), np.array(eng.THROAT)
    end = np.array([eng.PETAL_LENGTH, -eng.PETAL_DROP - eng.TIP_THICKNESS])
    before = throat + (start - throat) / np.linalg.norm(start - throat) * 0.05
    after = throat + (end - throat) / np.linalg.norm(end - throat) * 0.05
    t = np.linspace(0, 1, 9)[:, None]
    bend = (1 - t) ** 2 * before + 2 * t * (1 - t) * throat + t**2 * after
    return np.vstack([start, bend, end])


INNER_PROFILE = _inner_profile()


def inner_n(s):
    """The inner flap's height: convergent to the throat, then divergent."""
    return np.interp(s, INNER_PROFILE[:, 0], INNER_PROFILE[:, 1])


class Spacing:
    """How wide a petal and its seals are when so many stand in the ring."""

    def __init__(self, count):
        self.half_turn = np.pi / count

    def _radii(self, s, n):
        ends = [eng.radius_at(s, n, degrees) for degrees in eng.PETAL_LIMITS]
        return np.minimum(*ends), np.maximum(*ends)

    def half_width(self, s, n):
        """The flap's own half width: just clear of the next when closed."""
        flat = self._radii(s, n)[0] * np.tan(self.half_turn)
        return flat - _sag(flat, flat, s) * np.tan(self.half_turn) - SIDE_GAP

    def seal_reach(self, s, n):
        """How far round the seal goes to lie under the next one when open."""
        turn = 2 * self.half_turn
        closed, opened = self._radii(s, n)
        half = self.half_width(s, n)
        needed = opened * np.sin(turn) - half * np.cos(turn) + OVERLAP
        room = closed * np.sin(turn) + half * np.cos(turn) - 0.001
        return np.minimum(needed, room)

    def seal_depth(self, s, n, across, below):
        """How far under this flap's face the seal runs at a point across.

        `below` is how far it stays under the face of the next petal, which
        leans over it by a whole turn between petals.
        """
        turn = 2 * self.half_turn
        closed = self._radii(s, n)[0]
        depth = closed * (1 - 1 / np.cos(turn)) + (below + across * np.sin(turn)) / np.cos(turn)
        return np.maximum(depth, below)


def _sag(x, half, s):
    """How far a plate bends round the ring at its hinge, flat further aft."""
    reach = np.minimum(np.abs(x), half)
    return reach**2 / (2 * eng.HINGE_RADIUS) * np.clip(1 - s / 0.13, 0, 1)


def _toothed(s, share, tip, tooth):
    """A station moved forward off the centre line, for a pointed end."""
    late = np.clip((s - TOOTH_START) / (tip - TOOTH_START), 0, 1)
    return np.minimum(s, tip) - late * tooth * np.abs(share)


class Petal:
    """Builds one petal's mesh at a level of detail."""

    def __init__(self, count, detail, variant):
        self.spacing = Spacing(count)
        self.detail = detail
        self.surface = Surface()
        self.outer_uv = atlas.OUTER[variant % atlas.OUTER_VARIANTS]
        self.inner_uv = atlas.INNER[variant % atlas.INNER_VARIANTS]
        fine = detail == 0
        self.outer_stations = np.linspace(-0.004, eng.PETAL_LENGTH, 10 if fine else 5)
        self.inner_stations = np.r_[
            INNER_PROFILE[: -1 : 1 if fine else 4, 0],
            np.linspace(TOOTH_START, eng.PETAL_LENGTH, 5 if fine else 3),
        ]
        edge = 1 - BEVEL_SHARE
        self.shares = np.array([-1, -edge, 0, edge, 1]) if fine else np.array([-1.0, 0, 1])

    def _flap(self, stations, height, crown):
        s = _toothed(stations[:, None], self.shares[None], eng.PETAL_LENGTH, TOOTH)
        n = height(s)
        half = self.spacing.half_width(s, n)
        x = self.shares[None] * half
        rise = crown * np.minimum(1 - self.shares**2, 0.55) / 0.55
        # Rounded over at the edges, to catch the light
        rise = np.where(np.abs(self.shares) == 1, -0.4 * crown, rise)
        return np.stack([x, s, n + rise[None] - _sag(x, half, s)], axis=-1)

    def _seal(self, stations, height, below, tip, tooth):
        across = np.array([0.0, 0.5, 1.0])
        s = _toothed(stations[:, None], 2 * across[None] - 1, tip, tooth)
        n = height(s)
        start = self.spacing.half_width(s, n) - 0.002
        x = start + across[None] * (self.spacing.seal_reach(s, n) - start)
        depth = self.spacing.seal_depth(s, n, x, below)
        return np.stack([x, s, n - depth - _sag(x, start, s)], axis=-1)

    def _outer(self, points):
        return self.outer_uv.at_meters(points[..., 0] - atlas.PETAL_LEFT, points[..., 1] + 0.01)

    def _inner(self, points):
        start = eng.CONVERGENT_START[0]
        return self.inner_uv.at_meters(points[..., 0] - atlas.PETAL_LEFT, points[..., 1] - start + 0.02)

    def _skirt(self, edge, drop, uv, facing):
        """A plate's edge: a strip along it, turned down by its thickness."""
        lower = edge + np.array([0, 0, 1.0]) * np.asarray(drop)[..., None]
        # Leans in with the radius, as the next petal's edge does
        lower[..., 0] *= 1 - np.abs(drop) / 0.35
        strip = np.stack([edge, lower])
        self.surface.grid(strip, uv(np.stack([edge, edge])), facing)

    def build(self):
        outer_seal = self._outer_flap()
        inner_seal = self._inner_flap()
        self._close_seals(outer_seal, inner_seal)
        self._tip()
        if self.detail == 0:
            self._straps()
            self._link()
        return self.surface

    def _outer_flap(self):
        flap = self._flap(self.outer_stations, outer_n, CROWN)
        self.surface.grid(flap, self._outer(flap), (0, 0, 1))
        self._skirt(flap[:, 0], np.full(len(flap), -PLATE), self._outer, (-1, 0, 0))
        self._skirt(flap[:, -1], np.full(len(flap), -1.6 * PLATE), self._outer, (1, 0, 0))
        self._skirt(flap[0], np.full(flap.shape[1], -PLATE), self._outer, (0, -1, 0))

        stations = np.linspace(0, OUTER_SEAL_END, 6 if self.detail == 0 else 3)
        seal = self._seal(stations, outer_n, PLATE + CLEARANCE, OUTER_SEAL_END, 0.0)
        self.surface.grid(seal, self._outer(seal), (0, 0, 1))
        self._skirt(seal[-1], np.full(3, -SEAL_PLATE), self._outer, (0, 1, 0))
        if self.detail == 0:
            self._skirt(seal[:, -1], np.full(len(seal), -SEAL_PLATE), self._outer, (1, 0, 0))
        return seal

    def _inner_flap(self):
        flap = self._flap(self.inner_stations, inner_n, 0.0)
        self.surface.grid(flap, self._inner(flap), (0, 0, -1))
        self._skirt(flap[:, 0], np.full(len(flap), PLATE), self._inner, (-1, 0, 0))
        self._skirt(flap[:, -1], np.full(len(flap), PLATE), self._inner, (1, 0, 0))

        stations = np.r_[self.inner_stations[:-1], INNER_SEAL_END]
        below = CLEARANCE + SEAL_PLATE
        seal = self._seal(stations, inner_n, below, INNER_SEAL_END, TOOTH * 0.9)
        self.surface.grid(seal, self._inner(seal), (0, 0, -1))
        self._skirt(seal[:, -1], np.full(len(seal), SEAL_PLATE), self._inner, (1, 0, 0))
        self._skirt(seal[:, 0], np.full(len(seal), below), self._inner, (-1, 0, 0))
        self._skirt(seal[-1], np.full(3, SEAL_PLATE), self._inner, (0, 1, 0))
        # Seen between two petals' tips once the outer seal has ended
        back = seal[-2:] + np.array([0, 0, SEAL_PLATE])
        self.surface.grid(back, self._inner(back), (0, 0, 1))
        return seal

    def _close_seals(self, outer, inner):
        """A wall between the two seals' ends, or one looks in between open
        petals. It stops short of the next petal's inner flap, which slides by."""
        top = outer[-1]
        height = [np.interp(OUTER_SEAL_END, rib[:, 1], rib[:, 2]) for rib in inner.transpose(1, 0, 2)]
        # That flap leans away as it opens, so the wall ends higher further round
        lift = CLEARANCE + SEAL_PLATE + 1.5 * PLATE + self.spacing.half_turn**2 * np.array([0.05, 0.20, 0.35])
        foot = np.column_stack([top[:, :2], height + lift])
        self.surface.grid(np.stack([top, foot]), self._outer(np.stack([top, top])), (0, 1, 0))

    def _tip(self):
        """What closes the two flaps on each other over their last stretch."""
        shares = self.shares
        s = _toothed(np.array(eng.PETAL_LENGTH), shares, eng.PETAL_LENGTH, TOOTH)
        flaps = [
            self._flap(np.array([eng.PETAL_LENGTH]), *each)[0] for each in ((outer_n, CROWN), (inner_n, 0.0))
        ]
        self.surface.grid(np.stack(flaps), self._outer(np.stack([flaps[0]] * 2)), (0, 1, 0))
        for column, facing in ((0, (-1, 0, 0)), (-1, (1, 0, 0))):
            along = np.linspace(WALL_START, s[column], 3)
            outer, inner = outer_n(along), inner_n(along)
            x = np.stack([shares[column] * self.spacing.half_width(along, n) for n in (outer, inner)])
            wall = np.stack([x, np.stack([along] * 2), np.stack([outer - 0.5 * PLATE, inner])], axis=-1)
            self.surface.grid(wall, self._outer(np.stack([wall[0]] * 2)), facing)

    def _straps(self):
        """Raised bands across the flap, where its frames are."""
        for middle in (0.105, 0.215):
            s = middle + np.array([-0.010, -0.0085, 0.0085, 0.010])[:, None]
            lift = np.array([-0.001, 0.0022, 0.0022, -0.001])[:, None]
            shares = np.array([-0.97, -0.5, 0, 0.5, 0.97])[None]
            s, shares = np.broadcast_arrays(s, shares)
            n = outer_n(s)
            crown = CROWN * np.minimum(1 - shares**2, 0.55) / 0.55
            x = shares * self.spacing.half_width(s, n)
            strap = np.stack([x, s, n + crown + lift - _sag(x, np.abs(x), s)], axis=-1)
            self.surface.grid(strap, self._outer(strap), (0, 0, 1))
            for column, facing in ((0, (-1, 0, 0)), (-1, (1, 0, 0))):
                self._skirt(strap[:, column], np.full(4, -0.004), self._outer, facing)

    def _link(self):
        """The rod that drives the petal, from the fairing ahead to its lug."""
        lug_s = 0.060
        steel = atlas.SWATCH["steel"]
        height = float(outer_n(lug_s)) + CROWN
        for side in (-1, 1):
            self._lug(side * 0.0085, lug_s, height, atlas.SWATCH["titanium"])
        path = [(0, -0.020, 0.0085), (0, 0.030, height + 0.0125), (0, lug_s, height + 0.008)]
        self.surface.tube(path, 0.0044, 7, steel)
        self.surface.tube(
            [(-0.0125, lug_s, height + 0.008), (0.0125, lug_s, height + 0.008)], 0.0030, 6, steel
        )
        path = [(0, 0.040, height + 0.0110), (0, 0.047, height + 0.0098)]
        self.surface.tube(path, 0.0052, 6, steel)

    def _lug(self, x, s, height, uv):
        frame = np.array([[1.0, 0, 0, x], [0, 1.0, 0, s + 0.002], [0, 0, 1.0, height + 0.004]])
        self.surface.box(frame, (0.004, 0.024, 0.012), uv)
