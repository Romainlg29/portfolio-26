"""What fills the gap between a nozzle's body and the shroud: a ring of sprung
fingers the gimbal carries, and the actuators' rods that go in between them.

The shroud stands as far off as the body swings. The fingers reach over most of
that, and at the ends of the travel their tips go up into the shroud's hollow
lip, where real ones would bend along it.
"""

import numpy as np

from . import atlas

# From the body's skin to the tips: metres aft of the gimbal, metres off the axis
FINGER = np.array([(0.340, 0.4405), (0.322, 0.4500), (0.300, 0.4660), (0.284, 0.4775), (0.274, 0.4808)])
OVERLAP = 0.10
LIFT = 0.0045
FINGER_COUNT = (36, 28)
ROD_COUNT = (6, 4)
ROD = np.array([(0.352, 0.4600), (0.292, 0.4760)])
# Where the rods come out, past the turn of a petal's own
ROD_PHASE = 0.5


def add(surface, frame, side, segments, detail):
    if detail == 2:
        ring = atlas.LEAVES[0].part(0, 0, 1, 0.3)
        surface.lathe(frame, FINGER[[0, 4]], segments, ring, _aft_out(side))
        return
    _fingers(surface, frame, side, detail)
    for index in range(ROD_COUNT[detail]):
        _rod(surface, frame, side, 2 * np.pi * (index + ROD_PHASE) / ROD_COUNT[detail], detail)


def _aft_out(side):
    from .nozzle import away

    outward = away(side)
    return lambda centers: outward(centers) + np.array([0, -0.5, 0])


def _fingers(surface, frame, side, detail):
    """Plates laid like shingles, the slit between two showing its edge."""
    count = FINGER_COUNT[detail]
    profile = FINGER if detail == 0 else FINGER[[0, 2, 4]]
    along, radius = profile.T
    lengths = np.r_[0, np.cumsum(np.hypot(*np.diff(profile, axis=0).T))]
    for index in range(count):
        angles = 2 * np.pi * (index + np.array([0.0, 1.0 + OVERLAP])) / count
        # One edge lies on the finger before, the other under the next
        lift = np.interp(lengths, (0, lengths[1]), (0, 1))[:, None] * np.array([LIFT, 0.0])
        points = frame(along[:, None] + 0.5 * lift, radius[:, None] + lift, angles[None])
        cell = atlas.LEAVES[(index * 5 + index // 7) % atlas.LEAF_VARIANTS]
        uv = cell.at(np.array([0.03, 0.97])[None], (0.03 + lengths / 0.32)[:, None])
        surface.grid(points, uv, _aft_out(side))
        edge = np.stack([points[:, 0], frame(along - 0.5 * lift[:, 0], radius - 0.6 * lift[:, 0], angles[0])])
        round_ = np.array([np.sin(angles[0]), 0, -np.cos(angles[0])])
        surface.grid(edge, np.stack([uv[:, 0]] * 2), round_)


def _rod(surface, frame, side, angle, detail):
    """An actuator's end: a lug on the body, a pin, and the rod going forward."""
    out, round_ = np.array([np.cos(angle), 0, np.sin(angle)]), np.array([-np.sin(angle), 0, np.cos(angle)])
    ends = frame(ROD[:, 0], ROD[:, 1], angle)
    steel, titanium = atlas.SWATCH["steel"], atlas.SWATCH["titanium"]
    if detail:
        surface.tube(ends, 0.0065, 4, steel, capped=False)
        return
    surface.tube(ends, 0.0062, 8, steel, capped=False)
    # The sleeve the rod slides in, where it leaves the fingers
    sleeve = ends[0] + (ends[1] - ends[0]) * np.array([0.52, 0.60, 1.0])[:, None]
    surface.tube(sleeve, (0.0085, 0.0110, 0.0110), 8, atlas.SWATCH["dark"])
    pin = ends[0] + round_ * np.array([-0.0135, 0.0135])[:, None]
    surface.tube(pin, 0.0040, 6, steel)
    axes = np.stack([round_, np.array([0, -1.0, 0]), out], axis=1)
    for step in (-0.0095, 0.0095):
        middle = frame(ROD[0, 0] + 0.002, 0.4535, angle) + step * round_
        surface.box(np.column_stack([axes, middle]), (0.0045, 0.026, 0.024), titanium)
