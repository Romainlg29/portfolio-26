"""The heights, as `crates/combat/src/ground.rs` reads them."""

import numpy
from scipy import ndimage

# A height is a whole number of these
STEP_METERS = 2
# Where the sea is, so that the coast crosses the water steeply
SEABED = -10
# How wide the fine heights go over to the coarse ones round them
SEAM_CELLS = 20
# The island ends before the square does, in kilometres each way from the middle
FADES_KILOMETERS = (43, 50)


def _smooth(share):
    share = numpy.clip(share, 0, 1)
    return share * share * (3 - 2 * share)


def _to_steps(meters):
    # What is nearly at the sea's height is a beach, a pier or a wave
    return numpy.where(meters < 1, SEABED, numpy.maximum(numpy.round(meters / STEP_METERS), 1)).astype(int)


def far_steps(meters, square):
    """The land round the arena, sunk towards the square's edges as if a coast were there."""
    away = numpy.abs(numpy.linspace(-1, 1, square.cells + 1)) * square.half_meters / 1000
    away = numpy.maximum(away[:, None], away[None, :])
    begins, ends = FADES_KILOMETERS
    return _to_steps(meters * _smooth((ends - away) / (ends - begins)))


def near_steps(meters, square, around, around_square):
    """The land of the arena, which at its edge is just what the coarse heights are."""
    corner = (around_square.half_meters - square.half_meters) / around_square.cell_meters
    along = corner + numpy.arange(square.cells + 1) * square.cell_meters / around_square.cell_meters
    coarse = ndimage.map_coordinates(around.astype(float), numpy.meshgrid(along, along, indexing="ij"), order=1)
    index = numpy.arange(square.cells + 1)
    to_edge = numpy.minimum(index, square.cells - index)
    share = _smooth(numpy.minimum(to_edge[:, None], to_edge[None, :]) / SEAM_CELLS)
    return numpy.round(coarse + (_to_steps(meters) - coarse) * share).astype(int)


def pack(steps):
    """Each height as what it is off a guess from its neighbours, low bytes first and then high ones."""
    padded = numpy.pad(steps, ((1, 0), (1, 0)))
    left, above, corner = padded[1:, :-1], padded[:-1, 1:], padded[:-1, :-1]
    # On a slope the three make a plane; over an edge one of the two is nearer
    least, most = numpy.minimum(left, above), numpy.maximum(left, above)
    guess = numpy.clip(left + above - corner, least, most)
    off = steps - guess
    folded = numpy.where(off < 0, -2 * off - 1, 2 * off).astype("<u2")
    return (folded & 255).astype(numpy.uint8).tobytes() + (folded >> 8).astype(numpy.uint8).tobytes()
