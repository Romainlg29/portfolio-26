"""The tail deck aft of the nacelles: a trough under each nozzle, the bank up
from it to the wing's back, and the saw-toothed edge.

Everything is folded plate: each bank is one flat face, its brow one straight
line from the nacelle to the boom's tip, and each tooth is flat by itself. The
skin's back and its underside come from `shape`.
"""

import numpy as np

from .blends import distance_inside, smooth_step, soft_max, soft_min

# The engines' axes, and the station the nacelles end at
AXIS_X, AXIS_Z, FRONT_Y = 0.75, 0.05, -6.36
FLANK_ANGLE = np.radians(55)
# The deck's edge, right half: the boom's tip, the notch and the centre
LINE = np.array([(1.90, -8.15), (1.45, -7.55), (0.0, -7.9)])
# It is a plate this thick, in saw teeth that stand out aft of that line: how
# many on each run, how deep
EDGE_THICKNESS = 0.046
TEETH, TOOTH_DEPTH = (3, 5), 0.10
# The trough's radius, by station
TROUGH_RADIUS = ((-8.2, -6.36), (0.60, 0.54))
# The brow runs from here to the boom's tip. The bank under it falls so steeply
# (metres per metre across) that it meets the edge's plate along the whole boom
BROW_FRONT_X, BANK_SLOPE = 1.44, 1.80
# How far up its outer side the trough is round: the bank takes over aft
OUTER_ANGLES, OUTER_EASED = np.radians((55, 16)), (-6.36, -7.35)
# The brow's broken edge, to each side of the line
BROW_HALF_WIDTH = 0.006
CREASE_MARGIN = 0.022


def _edge():
    """The line with its teeth, from the boom's tip to the centre."""
    made = [LINE[:1]]
    for start, end, teeth in zip(LINE[:-1], LINE[1:], TEETH):
        along = (end - start) / np.linalg.norm(end - start)
        out = np.array([-along[1], along[0]])
        out = -out if out[1] > 0 else out
        steps = np.linspace(0, 1, 2 * teeth + 1)[1:, None]
        depth = np.where(np.arange(1, 2 * teeth + 1) % 2, TOOTH_DEPTH, 0)[:, None]
        made.append(start + steps * (end - start) + depth * out)
    return np.vstack(made)


EDGE = _edge()


def _ahead_of_runs(x, y):
    """How far a point is ahead of the boom's run of the line and the centre's."""
    x = np.abs(x)
    return distance_inside(x, y, LINE[0], LINE[1]), distance_inside(x, y, LINE[1], LINE[2])


def ahead_of_line(x, y):
    """How far a point is ahead of the line the teeth stand on: less than 0 in
    a tooth."""
    return np.maximum(*_ahead_of_runs(x, y))


def brow_x(y):
    """The bank's upper edge, metres from the centre line."""
    share = (np.asarray(y, float) - FRONT_Y) / (LINE[0, 1] - FRONT_Y)
    return BROW_FRONT_X + (LINE[0, 0] - BROW_FRONT_X) * share


def _trough(x, y):
    """The channel a nozzle lies in: an arc, then straight up either side."""
    across = np.abs(x) - AXIS_X
    radius = np.interp(y, *TROUGH_RADIUS)
    eased = smooth_step(OUTER_EASED[0], OUTER_EASED[1], y)
    outer = OUTER_ANGLES[0] + (OUTER_ANGLES[1] - OUTER_ANGLES[0]) * eased
    angle = np.where(across > 0, outer, FLANK_ANGLE)
    across, turn = np.abs(across), radius * np.sin(angle)
    arc = AXIS_Z - np.sqrt(np.maximum(radius**2 - np.minimum(across, turn) ** 2, 0))
    return arc + np.tan(angle) * np.maximum(across - turn, 0)


def bank_z(x, y, back, lower):
    """The deck inboard of the brow and ahead of the teeth. It runs on past
    both, so that its slope there is its own."""
    floor = soft_min(back(x, y), _trough(x, y), 0.12)
    ahead = _ahead_of_runs(x, y)[1]
    # The fillet closes with the deck, whose edge is one even plate
    round_ = np.maximum(soft_min(ahead / 0.35, 1, 0.6), 0) + 1e-4
    floor = soft_min(floor, lower(x, y) + EDGE_THICKNESS + 0.75 * ahead, 0.20 * round_)
    brow = brow_x(y)
    inboard = brow - np.abs(x)
    bank = back(brow, y) - BANK_SLOPE * inboard
    hollow = 0.03 + 0.09 * smooth_step(0, 0.35, ahead_of_line(x, y))
    return soft_max(floor, bank, np.clip(0.6 * inboard, 1e-4, hollow))


def _feet(x, y):
    """Where each point of a tooth would stand on the line, straight ahead."""
    points = np.stack([np.abs(x), y], -1)
    on_boom = np.greater(*_ahead_of_runs(x, y))[..., None]
    start, end = np.where(on_boom, LINE[0], LINE[1]), np.where(on_boom, LINE[1], LINE[2])
    along = end - start
    share = ((points - start) * along).sum(-1) / (along**2).sum(-1)
    return np.moveaxis(start + np.clip(share, 0, 1)[..., None] * along, -1, 0)


def _tooth_z(x, y, back, lower):
    """The teeth run on from the deck as a plate of one thickness."""
    foot_x, foot_y = _feet(x, y)
    return bank_z(foot_x, foot_y, back, lower) + lower(x, y) - lower(foot_x, foot_y)


def deck_z(x, y, back, lower):
    """The whole deck, given the heights of the skin's back and its underside."""
    x, y = np.broadcast_arrays(x, y)
    made = np.where(ahead_of_line(x, y) < 0, _tooth_z(x, y, back, lower), bank_z(x, y, back, lower))
    return np.where(np.abs(x) >= brow_x(y), back(x, y), made)


def tooth_at(x, y):
    """Which tooth a point is in, counted from the boom's tip."""
    x = np.abs(x)
    roots = EDGE[::2]
    middle = (roots[:-1] + roots[1:]) / 2
    return np.hypot(x[:, None] - middle[:, 0], y[:, None] - middle[:, 1]).argmin(1)


def line_points():
    """The straight line under the teeth, a point at each of their roots."""
    return EDGE[::2]


def brow_lines(rows, count):
    """Lines beside the brow, this far outboard of it, that meet at the tip."""
    y = np.linspace(FRONT_Y, LINE[0, 1], count)
    closing = np.clip((y - LINE[0, 1]) / 0.10, 0, 1)
    for outboard in rows:
        yield np.column_stack([brow_x(y) + outboard * closing, y])


def on_crease(x, y):
    """Where the lines above are all the vertices there should be."""
    near = np.abs(np.abs(x) - brow_x(y)) < CREASE_MARGIN
    near |= (np.abs(ahead_of_line(x, y)) < CREASE_MARGIN) & (np.abs(x) < LINE[0, 0])
    return near & (np.asarray(y) < FRONT_Y)
