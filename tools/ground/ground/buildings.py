"""Corsica's buildings, as boxes with a roof that stand on the page's own tiles."""

import json
import struct
import time
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass
from hashlib import sha256
from http.client import HTTPException
from urllib.parse import urlencode
from urllib.request import urlopen

import numpy
import shapely
from shapely.geometry import shape

from . import place
from .place import FAR
from .sources import find_middle

# The server gives no more than this many at once
_PAGE = 5000
_ASKED_AT_ONCE = 4
_ATTEMPTS = 6

# A file has the buildings of one square of this side. `buildingFile.ts` has the same
CELL_METERS = 3200
# Smaller ones are sheds
LEAST_SQUARE_METERS = 25
LEAST_HEIGHT_METERS = 2.5
USUAL_HEIGHT_METERS = 5
# A quay may be a little lower than the coast that is drawn. What is lower would stand in the sea
LOWEST_GROUND_METERS = -2
# A box that is less full than this is cut in two, as an L is
LEAST_FULL = 0.72
MOST_CUTS = 3
CUT_FROM_SQUARE_METERS = 250

# How a building looks: the page has the colours, in the same order
TILED, FLAT, SHED, STONE = range(4)
_LOOKS = {
    "Industriel, agricole ou commercial": SHED,
    "Silo": SHED,
    "Tour, donjon": STONE,
    "Fort, blockhaus, casemate": STONE,
    "Château": STONE,
}
# No roof of a greenhouse, and nobody sits on a stand
_LEFT_OUT = {"Serre", "Tribune"}
# Houses have tiles, blocks of flats do not
TALLEST_TILED_METERS = 16
WIDEST_TILED_METERS = 22
ROOF_SLOPE = 0.3
SHED_SLOPE = 0.1

# What a number of the file is counted in, there too
STEP_METERS = 0.1


@dataclass(frozen=True)
class Box:
    """Metres east and south of the middle, and how far its longer side is turned from east to south."""

    east: float
    south: float
    length: float
    width: float
    turn: float
    height: float
    roof: float
    look: int


def _ask(start):
    query = urlencode(
        {
            "SERVICE": "WFS",
            "VERSION": "2.0.0",
            "REQUEST": "GetFeature",
            "TYPENAMES": place.BUILDINGS_LAYER,
            "SRSNAME": place.MAP,
            "OUTPUTFORMAT": "application/json",
            "PROPERTYNAME": "nature,usage_1,construction_legere,hauteur,geometrie",
            "BBOX": place.BUILDINGS_BOX,
            "SORTBY": "cleabs",
            "COUNT": _PAGE,
            "STARTINDEX": start,
        }
    )
    address = f"{place.BUILDINGS}?{query}"
    for attempt in range(_ATTEMPTS):
        try:
            with urlopen(address, timeout=120) as answer:
                return json.load(answer)
        except (OSError, HTTPException, ValueError) as error:
            if attempt == _ATTEMPTS - 1:
                raise SystemExit(f"{address} could not be read: {error}") from error
            time.sleep(2**attempt)


def read_features():
    """All that IGN has in the box."""
    first = _ask(0)
    count = first["numberMatched"]
    with ThreadPoolExecutor(_ASKED_AT_ONCE) as asking:
        pages = [first, *asking.map(_ask, range(_PAGE, count, _PAGE))]
    features = [feature for page in pages for feature in page["features"]]
    if len(features) != count:
        raise SystemExit(f"{len(features)} buildings came, of {count}")
    return features


def _cover(outline, cuts=MOST_CUTS):
    """Few turned boxes that cover an outline about as it is."""
    box = shapely.minimum_rotated_rectangle(outline)
    if box.geom_type != "Polygon" or box.area == 0:
        return []
    first, second, third, fourth, _ = shapely.get_coordinates(box)
    is_long = numpy.hypot(*(second - first)) >= numpy.hypot(*(third - second))
    if not is_long:
        first, second, third, fourth = second, third, fourth, first
    is_full = outline.area / box.area >= LEAST_FULL
    if is_full or cuts == 0 or outline.area < CUT_FROM_SQUARE_METERS:
        return [(first, second, third, outline.area / box.area)]
    above, below = (first + second) / 2, (third + fourth) / 2
    halves = ([first, above, below, fourth], [above, second, third, below])
    parts = [part for half in halves for part in shapely.get_parts(outline.intersection(shapely.Polygon(half)))]
    return [box for part in parts if part.geom_type == "Polygon" for box in _cover(part, cuts - 1)]


def _look_of(properties, height, width):
    look = _LOOKS.get(properties["nature"])
    if look is not None:
        return look
    if properties["usage_1"] in ("Industriel", "Agricole", "Commercial et services") and width > WIDEST_TILED_METERS / 2:
        return SHED
    is_house = height <= TALLEST_TILED_METERS and width <= WIDEST_TILED_METERS
    return TILED if is_house else FLAT


def find_boxes(features):
    """The boxes of all that is worth being seen from a jet."""
    east, north = find_middle()
    boxes = []
    for feature in features:
        properties = feature["properties"]
        if properties["nature"] in _LEFT_OUT or properties["construction_legere"]:
            continue
        height = properties["hauteur"] or USUAL_HEIGHT_METERS
        if height < LEAST_HEIGHT_METERS:
            continue
        for outline in shapely.get_parts(shapely.make_valid(shapely.force_2d(shape(feature["geometry"])))):
            if outline.geom_type != "Polygon" or outline.area < LEAST_SQUARE_METERS:
                continue
            for first, second, third, full in _cover(outline):
                along = second - first
                # As large as it is, and not as the box round it
                length, width = numpy.array([numpy.hypot(*along), numpy.hypot(*(third - second))]) * full**0.5
                look = _look_of(properties, height, width)
                slope = {TILED: ROOF_SLOPE, SHED: SHED_SLOPE}.get(look, 0)
                middle = (first + third) / 2
                boxes.append(
                    Box(
                        east=middle[0] - east,
                        south=north - middle[1],
                        length=length,
                        width=width,
                        turn=numpy.arctan2(-along[1], along[0]) % numpy.pi,
                        height=height,
                        roof=min(width / 2 * slope, 5),
                        look=look,
                    )
                )
    return boxes


def _read_tile(path):
    """The corners of a tile's triangles, in metres: x east, y up and z south."""
    file = path.read_bytes()
    length = struct.unpack_from("<I", file, 12)[0]
    document = json.loads(file[20 : 20 + length])
    data = file[28 + length :]
    points, _, order = document["accessors"]
    views = document["bufferViews"]
    corners = numpy.frombuffer(data, "<i2", points["count"] * 4, views[0]["byteOffset"]).reshape(-1, 4)[:, :3]
    kind = "<u2" if order["componentType"] == 5123 else "<u4"
    triangles = numpy.frombuffer(data, kind, order["count"], views[2]["byteOffset"]).reshape(-1, 3)
    node = document["nodes"][0]
    return (corners * node["scale"] + node["translation"])[triangles]


def _stand_on(triangles, places):
    """How high the ground is that is drawn at some places, and not a number where none is."""
    first, second, third = (triangles[:, corner] for corner in range(3))
    across, down = second - first, third - first
    area = across[:, 0] * down[:, 2] - across[:, 2] * down[:, 0]
    # Skirts hang straight down
    is_flat = numpy.abs(area) > 1e-6
    first, across, down, area = first[is_flat], across[is_flat], down[is_flat], area[is_flat]
    heights = numpy.full(len(places), numpy.nan)
    for at, (east, south) in enumerate(places):
        x, z = east - first[:, 0], south - first[:, 2]
        one = (x * down[:, 2] - z * down[:, 0]) / area
        other = (z * across[:, 0] - x * across[:, 2]) / area
        inside = numpy.flatnonzero((one >= -1e-6) & (other >= -1e-6) & (one + other <= 1 + 1e-6))
        if len(inside):
            it = inside[0]
            heights[at] = first[it, 1] + one[it] * across[it, 1] + other[it] * down[it, 1]
    return heights


def _finest(tile, west=-FAR.half_meters, north=-FAR.half_meters, side=2 * FAR.half_meters):
    """The tiles that have none in their place, each with where it is. Every tile halves the one before."""
    if "children" not in tile:
        yield tile["content"]["uri"].split("?")[0], west, north, side
        return
    for child in tile["children"]:
        middle = child["boundingVolume"]["box"]
        half = side / 2
        # A tile's box has its middle, with north up
        yield from _finest(child, middle[0] - half / 2, -middle[1] - half / 2, half)


def find_ground(places, folder):
    """How high the finest tiles are at some places, for a building to stand on what is seen."""
    root = json.loads((folder / "tileset.json").read_text())["root"]
    heights = numpy.full(len(places), numpy.nan)
    for path, west, north, side in _finest(root):
        here = numpy.flatnonzero(
            (places[:, 0] >= west)
            & (places[:, 0] < west + side)
            & (places[:, 1] >= north)
            & (places[:, 1] < north + side)
        )
        if len(here):
            heights[here] = _stand_on(_read_tile(folder / path), places[here])
    return heights


def _count(meters, most):
    return numpy.clip(numpy.round(numpy.asarray(meters) / STEP_METERS), 0, most)


def _pack(boxes, ground, west, north):
    """
    Three lists, one after the other, that the graphics card has as they are. Of each building: where it is in
    its square (of 65535), its ground and its eaves; its sides; its turn, its roof, its look and a number of its own.
    """
    spots = numpy.empty((len(boxes), 4), "<u2")
    spots[:, 0] = numpy.round([(box.east - west) / CELL_METERS * 65535 for box in boxes])
    spots[:, 1] = numpy.round([(box.south - north) / CELL_METERS * 65535 for box in boxes])
    spots[:, 2] = _count(ground, 65535)
    spots[:, 3] = _count([box.height for box in boxes], 65535)
    sides = _count([(box.length, box.width) for box in boxes], 65535).astype("<u2")
    looks = numpy.empty((len(boxes), 4), "u1")
    looks[:, 0] = numpy.round([box.turn / numpy.pi * 255 for box in boxes])
    looks[:, 1] = _count([box.roof for box in boxes], 255)
    looks[:, 2] = [box.look for box in boxes]
    # The same each time it is made, and not the same next door
    looks[:, 3] = (spots[:, 0].astype(int) * 31 + spots[:, 1].astype(int) * 17) % 251
    return spots.tobytes() + sides.tobytes() + looks.tobytes()


def write(features, tiles, folder):
    """Writes a file for each square with buildings, and a list of those."""
    boxes = find_boxes(features)
    places = numpy.array([(box.east, box.south) for box in boxes])
    ground = find_ground(places, tiles)
    cells = {}
    for at, (column, row) in enumerate(numpy.floor(places / CELL_METERS).astype(int).tolist()):
        # Over the sea, or on Capraia, there is nothing to stand on
        if ground[at] > LOWEST_GROUND_METERS:
            cells.setdefault((column, row), []).append(at)
    listed = []
    for (column, row), here in sorted(cells.items()):
        file = _pack([boxes[at] for at in here], ground[here], column * CELL_METERS, row * CELL_METERS)
        (folder / f"{column}_{row}.bin").write_bytes(file)
        top = max(ground[at] + boxes[at].height + boxes[at].roof for at in here)
        low = min(ground[at] for at in here)
        listed.append([column, row, len(here), int(low), int(numpy.ceil(top)), sha256(file).hexdigest()[:8]])
    index = {"cells": listed}
    (folder / "index.json").write_text(json.dumps(index, separators=(",", ":")) + "\n")
    print(f"{sum(cell[2] for cell in listed)} boxes of {len(features)} buildings in {len(listed)} files")
