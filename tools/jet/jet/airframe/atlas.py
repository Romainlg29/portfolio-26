"""Where the airframe's skin lies in its texture.

Both skins are unrolled across the jet: at each station a point sits at its
length along the section from the centre line, so a steep flank gets as many
texels as a flat wing. The upper skin points up the atlas and the lower one
down, nested into each other's empty corners.
"""

from functools import cache

import numpy as np

from .. import shape

SIZE = 4096
HALF_SPAN, NOSE_Y, TAIL_Y = 6.86, 8.94, -8.3
GRID_X = np.linspace(0, HALF_SPAN, 687)
GRID_Y = np.linspace(TAIL_Y, NOSE_Y, 863)
STEEPEST = 2.6


@cache
def _arc_table(upper):
    """Length across the section from the centre line, over the planform."""
    x, y = np.meshgrid(GRID_X, GRID_Y)
    if upper:
        # The deck as if it ran on over the nozzles: the step there would tear
        z = np.maximum(shape.nacelle_deck_z(x, y), shape.canopy_z(x, y))
    else:
        z = shape.lower_z(x, y)
    slope = np.gradient(z, GRID_X, axis=1)
    past_edge = x > np.interp(-y, -shape.LEADING_EDGE[:, 1], shape.LEADING_EDGE[:, 0]) - 0.02
    slope = np.where(past_edge, 0, np.clip(slope, -STEEPEST, STEEPEST))
    slope = _blur(slope, 9)
    step = np.sqrt(1 + slope**2)
    length = np.concatenate(
        [np.zeros((len(GRID_Y), 1)), np.cumsum((step[:, 1:] + step[:, :-1]) / 2, axis=1)], axis=1
    )
    return length * (GRID_X[1] - GRID_X[0])


def _blur(values, radius):
    """Steps along the body, as at the intakes' lips, would tear the texture."""
    kernel = np.hanning(2 * radius + 3)[1:-1]
    kernel /= kernel.sum()
    padded = np.pad(values, ((radius, radius), (0, 0)), mode="edge")
    return sum(w * padded[i : i + len(values)] for i, w in enumerate(kernel))


@cache
def _layout():
    """Metres per atlas width, and the two skins' centre lines."""
    x_edge = np.where(
        GRID_Y > -5.1,
        np.interp(-GRID_Y, -shape.LEADING_EDGE[:, 1], shape.LEADING_EDGE[:, 0]),
        np.where(GRID_Y > -7.2, 6.8, 2.6),
    )
    half = {}
    for upper in (True, False):
        table = _arc_table(upper)
        half[upper] = np.array([np.interp(x, GRID_X, row) for x, row in zip(x_edge, table)]) + 0.06
    nested = np.max(half[True] + half[False][::-1])
    width = half[True].max() + nested + half[False].max()
    return width, half[True].max(), half[True].max() + nested


def metres_across():
    return _layout()[0]


def arc_length(x, y, upper):
    """A point's signed length across the section from the centre line."""
    x, y = np.asarray(x, float), np.asarray(y, float)
    table = _arc_table(upper)
    column = np.clip(np.abs(x) / HALF_SPAN * (len(GRID_X) - 1), 0, len(GRID_X) - 1.001)
    row = np.clip((y - TAIL_Y) / (NOSE_Y - TAIL_Y) * (len(GRID_Y) - 1), 0, len(GRID_Y) - 1.001)
    i, j = row.astype(int), column.astype(int)
    v, u = row - i, column - j
    value = (table[i, j] * (1 - u) + table[i, j + 1] * u) * (1 - v)
    value += (table[i + 1, j] * (1 - u) + table[i + 1, j + 1] * u) * v
    return np.sign(x) * value


def uv(x, y, upper):
    """Atlas coordinates of points of a skin. V counts up, as in Blender."""
    width, centre_upper, centre_lower = _layout()
    length = arc_length(x, y, upper)
    y = np.asarray(y, float)
    if upper:
        return np.stack([centre_upper + length, y - TAIL_Y], -1) / width
    return np.stack([centre_lower + length, NOSE_Y - y], -1) / width


def plain_strip():
    """The band above both skins, painted without panel lines: V from, V to."""
    return (NOSE_Y - TAIL_Y + 0.03) / metres_across(), 1.0


def planform(upper):
    """For every texel: x, y and whether it is on this skin."""
    width, centre_upper, centre_lower = _layout()
    metres = (np.arange(SIZE) + 0.5) / SIZE * width
    length = metres - (centre_upper if upper else centre_lower)
    y = metres + TAIL_Y if upper else NOSE_Y - metres
    table = _arc_table(upper)
    row = np.clip((y - TAIL_Y) / (NOSE_Y - TAIL_Y) * (len(GRID_Y) - 1), 0, len(GRID_Y) - 1.001)
    below = row.astype(int)
    share = (row - below)[:, None]
    lengths = table[below] * (1 - share) + table[below + 1] * share
    x = np.stack([np.interp(np.abs(length), one, GRID_X, right=99.0) for one in lengths])
    x *= np.sign(length)
    y = np.repeat(y[:, None], SIZE, axis=1)
    on = (y < NOSE_Y) & (y > TAIL_Y) & (np.abs(x) < HALF_SPAN)
    on &= (y <= shape.leading_edge_y(x) + 0.05) & (y >= shape.trailing_edge_y(x) - 0.08)
    return x.astype(np.float32), y.astype(np.float32), on
