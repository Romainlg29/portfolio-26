"""The colours of the ground, without the light that was on it."""

import numpy
from scipy import ndimage

from . import place, sources

# How far light that comes from the whole sky evens out the slopes: 0 is none
SKY_LIGHT = 0.75
LEAST_LIGHT = 0.35
# How far out the coast's own colours go on under the sea, before the mean one
SPREADS_METERS = 400


def _enlarge(corners, pixels, rows, columns):
    """The heights at the corners, in the middle of each pixel of a part of the picture."""
    along = [
        (numpy.arange(part.start, part.stop) + 0.5) / pixels * (corners.shape[0] - 1) for part in (rows, columns)
    ]
    return ndimage.map_coordinates(corners.astype(numpy.float32), numpy.meshgrid(*along, indexing="ij"), order=1)


def _sunlight(meters, pixel_meters):
    """How much of the morning's sun fell on each slope, 1 on level ground."""
    south, east = numpy.gradient(meters, pixel_meters)
    elevation, azimuth = numpy.radians([place.SUN_ELEVATION, place.SUN_AZIMUTH])
    sun_up = numpy.sin(elevation)
    sun_east = numpy.cos(elevation) * numpy.sin(azimuth)
    sun_south = -numpy.cos(elevation) * numpy.cos(azimuth)
    facing = (sun_up - east * sun_east - south * sun_south) / numpy.sqrt(1 + east**2 + south**2)
    light = (numpy.maximum(facing, 0) + SKY_LIGHT) / (sun_up + SKY_LIGHT)
    return numpy.maximum(light, LEAST_LIGHT)


def _encode(color):
    """As the screen has it: 0 to 255."""
    encoded = numpy.where(color <= 0.0031308, color * 12.92, 1.055 * numpy.maximum(color, 0) ** (1 / 2.4) - 0.055)
    return numpy.round(encoded * 255).astype(numpy.uint8)


def _bare(corners, square, pixels, rows, columns):
    """A part of the picture without the sun that was on it, and where the sea is in it."""
    meters = _enlarge(corners, pixels, rows, columns)
    light = _sunlight(numpy.maximum(meters, 0), square.half_meters * 2 / pixels).astype(numpy.float32)
    return sources.read_picture(square, pixels, rows, columns) / light, meters <= 0


def mean_color(corners, square):
    """What all of the land is on the whole, for where there is none."""
    whole = slice(0, sources.MOST_PIXELS)
    color, is_sea = _bare(corners, square, sources.MOST_PIXELS, whole, whole)
    return color[:, ~is_sea].mean(axis=1)[:, None, None]


def paint(corners, square, pixels, plain):
    """
    What the ground itself sends back, as the screen has it, `pixels` a side. It is made part by part: all of the
    island at once is more than a computer holds. The sea is another's to draw: the coast goes on under it.
    """
    pixel_meters = square.half_meters * 2 / pixels
    margin = int(numpy.ceil(SPREADS_METERS / pixel_meters)) + 1
    side = sources.MOST_PIXELS - 2 * margin
    cells = pixels / (corners.shape[0] - 1)
    picture = numpy.empty((pixels, pixels, 3), numpy.uint8)
    picture[:] = _encode(plain)[:, 0, 0]
    for row in range(0, pixels, side):
        for column in range(0, pixels, side):
            rows, columns = (
                slice(max(start - margin, 0), min(start + side + margin, pixels)) for start in (row, column)
            )
            around = [slice(int(part.start / cells), int(numpy.ceil(part.stop / cells)) + 1) for part in (rows, columns)]
            # Out at sea there is nothing to fetch
            if corners[tuple(around)].max() > 0:
                part = _paint_part(corners, square, pixels, rows, columns, plain)
                inner = [slice(start, min(start + side, pixels)) for start in (row, column)]
                picture[tuple(inner)] = part[
                    inner[0].start - rows.start : inner[0].stop - rows.start,
                    inner[1].start - columns.start : inner[1].stop - columns.start,
                ]
    return picture


def paint_around(corners, square, pixels, rows, columns, plain):
    """
    A part of a picture that is `pixels` a side, and what is round it, for one that is too fine to be made whole.
    Returns it with the row and the column that it begins at.
    """
    margin = 2 * int(numpy.ceil(SPREADS_METERS * pixels / square.half_meters / 4))
    rows, columns = (slice(part.start - margin, part.stop + margin) for part in (rows, columns))
    return _paint_part(corners, square, pixels, rows, columns, plain), rows.start, columns.start


def _paint_part(corners, square, pixels, rows, columns, plain):
    color, is_sea = _bare(corners, square, pixels, rows, columns)
    if is_sea.any() and not is_sea.all():
        distance, nearest = ndimage.distance_transform_edt(is_sea, return_indices=True)
        share = numpy.clip(distance * square.half_meters * 2 / pixels / SPREADS_METERS, 0, 1).astype(numpy.float32)
        color = color[:, nearest[0], nearest[1]] * (1 - share) + plain.astype(numpy.float32) * share
    elif is_sea.all():
        color = numpy.broadcast_to(plain, color.shape)
    return numpy.moveaxis(_encode(numpy.clip(color, 0, 1)), 0, -1)
