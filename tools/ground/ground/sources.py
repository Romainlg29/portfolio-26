"""Reads parts of the files in space agencies' stores, over the network, without fetching them whole."""

import numpy
import rasterio
from rasterio.transform import from_origin
from rasterio.warp import Resampling, reproject, transform

from . import place


def _middle():
    (east,), (north,) = transform("EPSG:4326", place.MAP, [place.LONGITUDE], [place.LATITUDE])
    return east, north


def _read(urls, bands, half_meters, pixels, nothing):
    """Averages what the files have over each pixel, north up. Where one ends the next goes on."""
    east, north = _middle()
    pixel_meters = 2 * half_meters / pixels
    grid = from_origin(east - half_meters, north + half_meters, pixel_meters, pixel_meters)
    picture = numpy.full((bands, pixels, pixels), numpy.nan, numpy.float32)
    for url in urls:
        try:
            source = rasterio.open(f"/vsicurl/{url}")
        except rasterio.errors.RasterioIOError as error:
            raise SystemExit(f"{url} could not be read: {error}") from error
        with source:
            for band in range(bands):
                part = numpy.full((pixels, pixels), numpy.nan, numpy.float32)
                reproject(
                    rasterio.band(source, band + 1),
                    part,
                    dst_transform=grid,
                    dst_crs=place.MAP,
                    src_nodata=nothing,
                    dst_nodata=numpy.nan,
                    resampling=Resampling.average,
                )
                is_new = numpy.isnan(picture[band]) & ~numpy.isnan(part)
                picture[band][is_new] = part[is_new]
    return picture


def read_heights(square):
    """Metres over the sea at each corner of the square's cells, and 0 on the sea."""
    corners = square.cells + 1
    half_meters = square.half_meters + square.cell_meters / 2
    return numpy.nan_to_num(_read(place.HEIGHTS, 1, half_meters, corners, None)[0])


def read_picture(square, pixels):
    """How much of red, green and blue the ground sends back, 0 to 1."""
    # A picture of theirs is in line with the light: 255 is a reflectance of 0.355
    return _read(place.PICTURES, 3, square.half_meters, pixels, 0) / 255 * 0.355
