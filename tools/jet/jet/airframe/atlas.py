"""Where the airframe's skin lies in its texture.

Both skins are unrolled across the jet: at each station a point sits at its
length along the section from the centre line, so a steep flank gets as many
texels as a flat wing. The upper skin points up the atlas and the lower one
down, nested into each other's empty corners. The forebody, which is seen
closest, is drawn larger than the rest: the scale eases from one to the other
along the body, so no seam runs between them.
"""

from functools import cache

import numpy as np

from .. import shape

SIZE = 4096
HALF_SPAN, NOSE_Y, TAIL_Y = 6.86, 8.94, -8.3
GRID_X = np.linspace(0, HALF_SPAN, 687)
GRID_Y = np.linspace(TAIL_Y, NOSE_Y, 863)
STEEPEST = 2.6
# The aft body's scale against the forebody's, and where it eases over
AFT_SCALE, EASED_OVER = 0.40, (1.0, 3.4)
MARGIN = 0.03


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


def scale(y):
    """How large the atlas is drawn at a station, against the forebody."""
    low, high = EASED_OVER
    share = np.clip((np.asarray(y, float) - low) / (high - low), 0, 1)
    return AFT_SCALE + (1 - AFT_SCALE) * share * share * (3 - 2 * share)


@cache
def _stations():
    """How far up the atlas each station lies, in the forebody's metres."""
    each = scale(GRID_Y)
    return np.concatenate([[0], np.cumsum((each[1:] + each[:-1]) / 2 * np.diff(GRID_Y))])


@cache
def _layout():
    """The atlas's width, the two skins' centre lines and their length, in the
    forebody's metres."""
    x_edge = np.where(
        GRID_Y > -5.1,
        np.interp(-GRID_Y, -shape.LEADING_EDGE[:, 1], shape.LEADING_EDGE[:, 0]),
        np.where(GRID_Y > -7.2, 6.8, 2.6),
    )
    stations = _stations()
    length = stations[-1]
    up = np.linspace(0, length, len(GRID_Y))
    half = {}
    for upper in (True, False):
        table = _arc_table(upper)
        wide = np.array([np.interp(x, GRID_X, row) for x, row in zip(x_edge, table)]) * scale(GRID_Y)
        half[upper] = np.interp(up if upper else length - up, stations, wide + MARGIN)
    nested = np.max(half[True] + half[False])
    width = max(half[True].max() + nested + half[False].max(), length + 0.02)
    return width, half[True].max(), half[True].max() + nested, length


def texels_per_metre(y):
    """How finely the atlas holds the skin at a station."""
    return SIZE / _layout()[0] * scale(y)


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
    width, centre_upper, centre_lower, whole = _layout()
    y = np.asarray(y, float)
    across = arc_length(x, y, upper) * scale(y)
    along = np.interp(y, GRID_Y, _stations())
    # Past either end at the scale it ends with
    along = along + np.maximum(y - NOSE_Y, 0) + AFT_SCALE * np.minimum(y - TAIL_Y, 0)
    if upper:
        return np.stack([centre_upper + across, along], -1) / width
    return np.stack([centre_lower + across, whole - along], -1) / width


def drawn_at(x, y, upper):
    """The same place in metres, at the forebody's scale."""
    return uv(x, y, upper) * _layout()[0]


# The empty corner beside the upper nose, painted without panel lines, at half
# the forebody's scale: how much of it, in atlas shares, and the point there
PLAIN_CORNER, PLAIN_SCALE, PLAIN_AT = 0.17, 0.5, (1.1, 3.9)


def plain_uv(across, along):
    """A place in the atlas without panel lines, by metres either way."""
    middle = np.array([PLAIN_CORNER / 2, 1 - PLAIN_CORNER / 2])
    offset = np.stack([np.asarray(across) - PLAIN_AT[0], np.asarray(along) - PLAIN_AT[1]], -1)
    return np.clip(middle + offset * PLAIN_SCALE / _layout()[0], 0.002, 0.998)


def planform(upper):
    """For every texel: x, y, its length across the section and whether it is
    on this skin."""
    width, centre_upper, centre_lower, whole = _layout()
    metres = (np.arange(SIZE) + 0.5) / SIZE * width
    up = metres if upper else whole - metres
    y = np.interp(up, _stations(), GRID_Y)
    length = (metres - (centre_upper if upper else centre_lower))[None] / scale(y)[:, None]
    table = _arc_table(upper)
    row = np.clip((y - TAIL_Y) / (NOSE_Y - TAIL_Y) * (len(GRID_Y) - 1), 0, len(GRID_Y) - 1.001)
    below = row.astype(int)
    share = (row - below)[:, None]
    lengths = table[below] * (1 - share) + table[below + 1] * share
    x = np.stack([np.interp(np.abs(at), one, GRID_X, right=99.0) for at, one in zip(length, lengths)])
    x *= np.sign(length)
    inside = (up > 0) & (up < whole)
    y = np.repeat(y[:, None], SIZE, axis=1)
    on = inside[:, None] & (np.abs(x) < HALF_SPAN)
    on &= (y <= shape.leading_edge_y(x) + 0.05) & (y >= shape.trailing_edge_y(x) - 0.08)
    return x.astype(np.float32), y.astype(np.float32), length.astype(np.float32), on
