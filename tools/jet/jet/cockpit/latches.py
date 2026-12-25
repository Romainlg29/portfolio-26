"""What the canopy's frame carries along its sill: a rubber seal all round and
the hooks that lock it down. Seen from outside once it stands open."""

import numpy as np

from .solids import basis, box, circle, sweep

# From the frame's outer edge in, as a share of its bar's width
SEAL_AT, LATCH_AT = 0.20, 0.60
SEAL_RADIUS = 0.0065
LATCH_STATIONS = (5.42, 4.98, 4.22, 3.62, 3.10)
# Along the sill, across the bar, into the cockpit
PLATE, HOOK, LIP = (0.074, 0.024, 0.004), (0.028, 0.011, 0.024), (0.040, 0.011, 0.007)


def _on_bar(at, y):
    """A share across the canopy that lies on the sill's bar."""
    from ..airframe import canopy

    return 1 - (1 - canopy._bar_share(y)) * at


def _inside(share, y, off=0.0):
    """A point on the frame's inner face, this far off it, and the way in."""
    from ..airframe import canopy

    share, y = np.asarray(share, float), np.asarray(y, float)
    return canopy._point(share, y, -canopy.FRAME_DEPTH - off), -canopy._normal(share, y)


def add(part, detail):
    _seal(part, detail)
    for y in LATCH_STATIONS:
        for side in (1, -1):
            _latch(part, side, y, detail)


def _seal(part, detail):
    """One bead up the right side, across the front and down the left."""
    from ..airframe import canopy

    y = np.linspace(canopy.AFT_Y + 0.02, 5.90, detail.pick(34, 12, 0))
    share = _on_bar(SEAL_AT, y)
    path = np.vstack([_inside(share, y)[0], _inside(-share[::-1], y[::-1])[0]])
    part.add(sweep(path, circle(SEAL_RADIUS, detail.pick(6, 3, 0))), "Cockpit_Rubber")
    aft = np.linspace(-share[0], share[0], detail.pick(21, 9, 0))
    path = _inside(aft, np.full_like(aft, y[0]))[0]
    part.add(sweep(path, circle(SEAL_RADIUS, detail.pick(6, 3, 0))), "Cockpit_Rubber")


def _latch(part, side, y, detail):
    """A plate on the frame with a hook that points aft."""
    share = side * _on_bar(LATCH_AT, np.array([y]))
    point, inward = (each.reshape(3) for each in _inside(share, np.array([y])))
    spot = basis(point, (0, 1, 0) - inward * inward[1], np.cross(inward, (0, 1, 0)))
    for size, along, off, material in (
        (PLATE, 0.0, PLATE[2] / 2, "Cockpit_MetalDark"),
        (HOOK, 0.010, HOOK[2] / 2, "Metal_Steel"),
        (LIP, -0.001, HOOK[2], "Metal_Steel"),
    ):
        part.add(box(size, (along, 0, off), 0.0015, detail.fine_bevel).at(spot), material)
