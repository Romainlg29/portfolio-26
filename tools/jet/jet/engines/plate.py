"""The heat shield's outline from above, on the right side: what the plate is
cut by, and what the stain round it is painted from."""

import numpy as np

from .. import shape, tail
from . import numbers as eng

HALF_ANGLE = np.radians(50)
FRONT_Y = eng.GIMBAL_Y - eng.RING_ALONG - 0.025
# How far ahead of the skin's own edge the plate ends
AFT_MARGIN = 0.29
TEETH = 7
TOOTH = 0.075
LENGTH = 1.45
RADIUS = float(shape.NACELLE_Z - shape.upper_z(eng.AXIS_X, FRONT_Y))
HALF_WIDTH = RADIUS * np.sin(HALF_ANGLE)

# The stain's sheet, x from the centre line: it fades over this much paint
FADE = 0.40
SHEET_X = (0.0, float(eng.AXIS_X + HALF_WIDTH + FADE + 0.02))
SHEET_Y = (-8.20, -6.60)


def _side_line(x, start_y, end_y, count):
    y = np.linspace(start_y, end_y, count)
    return np.stack([np.full(count, x), y], axis=1)


def outline(detail):
    """The plate from above, counter-clockwise from its front's inboard end."""
    x = np.linspace(eng.AXIS_X - HALF_WIDTH, eng.AXIS_X + HALF_WIDTH, 2 * TEETH + 1)
    aft = shape.trailing_edge_y(x) + AFT_MARGIN + TOOTH * (np.arange(len(x)) % 2 == 0)
    rows = (9, 5, 3)[detail]
    inboard = _side_line(x[0], FRONT_Y, aft[0], rows)
    outboard = _side_line(x[-1], aft[-1], FRONT_Y, rows)
    return np.vstack([inboard, np.stack([x, aft], axis=1)[1:-1], outboard])


def teeth_line_y(x):
    """The straight line the tail deck's teeth stand on."""
    return np.interp(x, *tail.LINE[::-1].T)


def edge_distance(points, loop):
    """How far each point is from a loop's nearest edge."""
    start, run = loop, np.roll(loop, -1, axis=0) - loop
    offset = points[:, None] - start[None]
    share = np.clip((offset * run).sum(axis=2) / (run**2).sum(axis=1), 0, 1)
    return np.linalg.norm(offset - share[..., None] * run, axis=2).min(axis=1)


def inside(points, loop):
    (x, y), (x0, y0) = points.T[:, :, None], loop.T[:, None]
    x1, y1 = np.roll(loop, -1, axis=0).T[:, None]
    crossed = ((y0 > y) != (y1 > y)) & (x < (x1 - x0) * (y - y0) / np.where(y1 == y0, 1, y1 - y0) + x0)
    return crossed.sum(axis=1) % 2 == 1


def sheet_uv(points):
    """Where a point lies on the stain's sheet."""
    return np.stack(
        [np.interp(points[:, axis], ends, (0, 1)) for axis, ends in enumerate((SHEET_X, SHEET_Y))], axis=1
    )
