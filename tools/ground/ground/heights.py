"""The heights, as `crates/combat/src/ground.rs` reads them."""

import numpy
from scipy import ndimage

# A height is a whole number of these
STEP_METERS = 2
# Where the sea is, so that the coast crosses the water steeply
SEABED = -10
# How wide the fine heights go over to the coarse ones round them
SEAM_CELLS = 20
# The last islets go under before the square ends, so that all round it is the sea
SINKS_WITHIN_METERS = 500
# Nor is there any past Corsica's own: Capraia, off Cap Corse, is on no French photograph
REACHES_METERS = 116_000


def _smooth(share):
    share = numpy.clip(share, 0, 1)
    return share * share * (3 - 2 * share)


def _to_steps(meters):
    # What is nearly at the sea's height is a beach, a pier or a wave
    return numpy.where(meters < 1, SEABED, numpy.maximum(numpy.round(meters / STEP_METERS), 1)).astype(int)


def far_steps(meters, square):
    """The whole island, with nothing but the sea at the square's edges."""
    index = numpy.arange(square.cells + 1)
    to_edge = numpy.minimum(index, square.cells - index) * square.cell_meters
    to_edge = numpy.minimum(to_edge[:, None], to_edge[None, :])
    away = numpy.hypot(*numpy.meshgrid(*[index * square.cell_meters - square.half_meters] * 2))
    share = _smooth(to_edge / SINKS_WITHIN_METERS) * _smooth((REACHES_METERS - away) / SINKS_WITHIN_METERS)
    return _to_steps(meters * share)


def near_steps(meters, square, around, around_square):
    """The land where the jets meet, which at its edge is just what the coarse heights are."""
    corner = (around_square.half_meters - square.half_meters) / around_square.cell_meters
    along = corner + numpy.arange(square.cells + 1) * square.cell_meters / around_square.cell_meters
    coarse = ndimage.map_coordinates(around.astype(float), numpy.meshgrid(along, along, indexing="ij"), order=1)
    index = numpy.arange(square.cells + 1)
    to_edge = numpy.minimum(index, square.cells - index)
    share = _smooth(numpy.minimum(to_edge[:, None], to_edge[None, :]) / SEAM_CELLS)
    return numpy.round(coarse + (_to_steps(meters) - coarse) * share).astype(int)


def _write_number(number, file):
    """Seven bits a byte, the lowest first: the eighth says that there are more."""
    while number > 127:
        file.append(number & 127 | 128)
        number >>= 7
    file.append(number)


def pack(steps):
    """Each height as what it is off a guess from its neighbours. After a 0 comes how many of them there are."""
    padded = numpy.pad(steps, ((1, 0), (1, 0)))
    left, above, corner = padded[1:, :-1], padded[:-1, 1:], padded[:-1, :-1]
    # On a slope the three make a plane; over an edge one of the two is nearer
    least, most = numpy.minimum(left, above), numpy.maximum(left, above)
    guess = numpy.clip(left + above - corner, least, most)
    off = (steps - guess).ravel()
    folded = numpy.where(off < 0, -2 * off - 1, 2 * off)
    file = bytearray()
    # Where there is another number than before
    starts = numpy.flatnonzero(numpy.diff(folded, prepend=-1))
    for number, count in zip(folded[starts].tolist(), numpy.diff(starts, append=len(folded)).tolist(), strict=True):
        if number == 0:
            file.append(0)
            _write_number(count, file)
        else:
            for _ in range(count):
                _write_number(number, file)
    return bytes(file)
