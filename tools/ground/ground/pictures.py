"""The colours of the ground, without the light that was on it."""

import numpy
from PIL import Image
from scipy import ndimage

from . import place

QUALITY = 58
# How far light that comes from the whole sky evens out the slopes: 0 is none
SKY_LIGHT = 0.45
LEAST_LIGHT = 0.35


def _enlarge(corners, pixels):
    """The heights at the corners, in the middle of each pixel."""
    along = (numpy.arange(pixels) + 0.5) / pixels * (corners.shape[0] - 1)
    return ndimage.map_coordinates(corners.astype(float), numpy.meshgrid(along, along, indexing="ij"), order=1)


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


def paint(reflectance, corners, square, path):
    """Writes what the ground itself sends back. The sea is another's to draw: the coast goes on under it."""
    pixels = reflectance.shape[-1]
    meters = _enlarge(corners, pixels)
    color = numpy.nan_to_num(reflectance) / _sunlight(numpy.maximum(meters, 0), square.half_meters * 2 / pixels)
    is_sea = (meters <= 0) | numpy.isnan(reflectance[0])
    nearest = ndimage.distance_transform_edt(is_sea, return_distances=False, return_indices=True)
    color = color[:, nearest[0], nearest[1]]
    # No neighbours to speak of far out at sea, and nothing to pay for there
    distance = ndimage.distance_transform_edt(is_sea) * square.half_meters * 2 / pixels
    plain = color[:, ~is_sea].mean(axis=1)[:, None, None]
    share = numpy.clip(distance / 400, 0, 1)
    color = numpy.clip(color * (1 - share) + plain * share, 0, 1)
    encoded = numpy.where(color <= 0.0031308, color * 12.92, 1.055 * color ** (1 / 2.4) - 0.055)
    image = Image.fromarray(numpy.moveaxis(numpy.round(encoded * 255), 0, -1).astype(numpy.uint8))
    image.save(path, quality=QUALITY, speed=2)
