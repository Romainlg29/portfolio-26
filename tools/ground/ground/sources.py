"""Reads the heights and the photographs over the network, no more of them than is needed."""

import time
from urllib.parse import urlencode
from urllib.request import urlopen

import numpy
import rasterio
from rasterio.io import MemoryFile
from rasterio.transform import from_origin
from rasterio.warp import Resampling, reproject, transform

from . import place

# The server gives no more than this a side at once
MOST_PIXELS = 2048
_ATTEMPTS = 4


def find_middle():
    """Where the middle is on the map: metres east and north."""
    (east,), (north,) = transform("EPSG:4326", place.MAP, [place.LONGITUDE], [place.LATITUDE])
    return east, north


def find_places():
    """The places of more detail, by how far east and south of the middle they are, and how far round they go."""
    east, north = find_middle()
    longitudes, latitudes, reaches = zip(*place.DETAILED.values(), strict=True)
    places = zip(*transform("EPSG:4326", place.MAP, longitudes, latitudes), reaches, strict=True)
    return [(x - east, north - y, reach) for x, y, reach in places]


def _read(urls, bands, half_meters, pixels, nothing):
    """Averages what the files have over each pixel, north up. Where one ends the next goes on."""
    east, north = find_middle()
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


def read_picture(square, pixels, rows, columns):
    """
    A part of the photographs of a square that has some pixels a side, north up: how much of red, green and blue
    the ground sends back, 0 to 1. `rows` and `columns` are slices of no more than `MOST_PIXELS`.
    """
    east, north = find_middle()
    pixel_meters = 2 * square.half_meters / pixels
    west, top = east - square.half_meters, north + square.half_meters
    box = (
        west + columns.start * pixel_meters,
        top - rows.stop * pixel_meters,
        west + columns.stop * pixel_meters,
        top - rows.start * pixel_meters,
    )
    picture = _ask(box, columns.stop - columns.start, rows.stop - rows.start)
    # They are as a screen shows them: this undoes that
    shown = numpy.arange(256, dtype=numpy.float32) / 255
    linear = numpy.where(shown <= 0.04045, shown / 12.92, ((shown + 0.055) / 1.055) ** 2.4)
    return linear.astype(numpy.float32)[picture]


def _ask(box, wide, high):
    """One part of them, from the map server."""
    query = urlencode(
        {
            "SERVICE": "WMS",
            "VERSION": "1.3.0",
            "REQUEST": "GetMap",
            "LAYERS": place.PHOTOGRAPHS_LAYER,
            "STYLES": "",
            "CRS": place.MAP,
            "BBOX": ",".join(f"{edge:.3f}" for edge in box),
            "WIDTH": wide,
            "HEIGHT": high,
            "FORMAT": "image/geotiff",
        }
    )
    address = f"{place.PHOTOGRAPHS}?{query}"
    for attempt in range(_ATTEMPTS):
        try:
            with urlopen(address, timeout=120) as answer:
                with MemoryFile(answer.read()) as file, file.open() as source:
                    return source.read([1, 2, 3])
        except (OSError, rasterio.errors.RasterioIOError) as error:
            if attempt == _ATTEMPTS - 1:
                raise SystemExit(f"{address} could not be read: {error}") from error
            time.sleep(2**attempt)
