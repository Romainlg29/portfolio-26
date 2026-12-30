"""The ground as 3D Tiles, which the page's earthkit draws: finer ones nearer to the eye, each with its picture."""

import hashlib
import io
import json
import struct
from dataclasses import dataclass
from functools import cache

import numpy
from PIL import Image
from scipy import ndimage

from . import airfields, pictures, sources
from .heights import STEP_METERS
from .place import FAR, NEAR
from .triangles import triangulate

# Each level halves the tiles of the one before. The first has all of the far square in one
FAR_LEVEL = 6
# Where the jets meet, and at the places of more detail
NEAR_LEVEL = 8
PIXELS = 256
QUALITY = 60
# A tile's triangles are off by about this many of its pixels
MESH_PIXELS = 1.0
# And the finest by no more than this, whatever their pixels: they are flown over low, and into
FINEST_MESH_METERS = 4.0
# But round an airfield they are what is rolled on, and as even as a runway: they count in finer steps
AIRFIELD_MESH_METERS = 0.1
AIRFIELD_STEP_METERS = 0.1
# Where the exact heights are, beside the steps of each square
AIRFIELDS = "airfields"
# Skirts hang from a tile's sides, to hide what is between it and a coarser one. In the same share
SKIRT_PIXELS = 1.5

_FLOAT, _SHORT, _UNSIGNED_SHORT, _UNSIGNED_INT = 5126, 5122, 5123, 5125
_VERTICES, _INDICES = 34962, 34963


_find_places = cache(sources.find_places)


@dataclass(frozen=True)
class Picture:
    """Some of a square's colours, and where on it they begin, in metres from its north-west corner."""

    color: numpy.ndarray
    pixel_meters: float
    north_meters: float = 0
    west_meters: float = 0


@dataclass(frozen=True)
class Tile:
    level: int
    column: int
    row: int

    @property
    def side_meters(self):
        return 2 * FAR.half_meters / 2**self.level

    @property
    def west_meters(self):
        return self.column * self.side_meters - FAR.half_meters

    @property
    def north_meters(self):
        """South of the middle, as the page counts it: z."""
        return self.row * self.side_meters - FAR.half_meters

    @property
    def square(self):
        """Whose heights and colours it has: the near square's, once it is all in there."""
        ends = (self.west_meters, self.north_meters)
        reach = max(max(abs(at), abs(at + self.side_meters)) for at in ends)
        return NEAR if reach <= NEAR.half_meters else FAR

    @property
    def pixel_meters(self):
        return self.side_meters / PIXELS

    @property
    def is_of_airfield(self):
        """Whether it is one of the fine ones, with some of an airfield on it."""
        return self.is_detailed and airfields.reaches(self.west_meters, self.north_meters, self.side_meters)

    @property
    def step_meters(self):
        """What its heights are counted in."""
        return AIRFIELD_STEP_METERS if self.is_of_airfield else STEP_METERS

    @property
    def is_detailed(self):
        """Whether it is of a place whose pictures are finer than the island's, and goes on being halved."""
        if self.level < FAR_LEVEL or self.square is not FAR:
            return False
        above = Tile(FAR_LEVEL, self.column >> (self.level - FAR_LEVEL), self.row >> (self.level - FAR_LEVEL))
        return any(above.is_within(*place) for place in _find_places())

    def is_within(self, east, south, reach):
        west, north, side = self.west_meters, self.north_meters, self.side_meters
        nearest = min(max(east, west), west + side), min(max(south, north), north + side)
        return numpy.hypot(nearest[0] - east, nearest[1] - south) < reach

    @property
    def children(self):
        if self.level == NEAR_LEVEL or (self.level >= FAR_LEVEL and self.square is FAR and not self.is_detailed):
            return []
        level, column, row = self.level + 1, self.column * 2, self.row * 2
        return [Tile(level, column + east, row + south) for south in (0, 1) for east in (0, 1)]


def _cut(tile, steps):
    """The heights at the corners of its cells, in metres."""
    square = tile.square
    column = round((tile.west_meters + square.half_meters) / square.cell_meters)
    row = round((tile.north_meters + square.half_meters) / square.cell_meters)
    cells = round(tile.side_meters / square.cell_meters)
    part = slice(row, row + cells + 1), slice(column, column + cells + 1)
    if tile.is_of_airfield and square is FAR:
        return steps[AIRFIELDS][0][part]
    return steps[square][part] * float(STEP_METERS)


def _with_airfields(steps):
    """Along with the steps, the island in metres, where a runway is no staircase, and which corners that has moved."""
    return {**steps, AIRFIELDS: airfields.level(steps[FAR] * float(STEP_METERS), FAR)}


def _is_near_moved(tile, steps):
    """The corners of a tile that are of an airfield, or next to one that is."""
    moved = steps[AIRFIELDS][1]
    column = round((tile.west_meters + FAR.half_meters) / FAR.cell_meters)
    row = round((tile.north_meters + FAR.half_meters) / FAR.cell_meters)
    cells = round(tile.side_meters / FAR.cell_meters)
    part = moved[max(row - 2, 0) : row + cells + 3, max(column - 2, 0) : column + cells + 3]
    near = ndimage.binary_dilation(part, iterations=2)
    return near[2 : 3 + cells, 2 : 3 + cells]


def _paint(tile, painted):
    """Its picture. Its outermost pixels are on its very sides, so that it goes on in the next one without a seam."""
    square = tile.square
    finest = painted[0].pixel_meters
    # The one whose pixels are as wide as the tile's
    picture = painted[round(numpy.log2(tile.pixel_meters / finest))]
    color = picture.color
    along = numpy.linspace(0, tile.side_meters, PIXELS)
    north = tile.north_meters + square.half_meters - picture.north_meters
    west = tile.west_meters + square.half_meters - picture.west_meters
    rows = (north + along) / picture.pixel_meters - 0.5
    columns = (west + along) / picture.pixel_meters - 0.5
    # Only what is under it, and what that is evened out with
    first = [max(int(places[0]), 0) for places in (rows, columns)]
    part = color[tuple(slice(start, start + PIXELS + 2) for start in first)]
    rows, columns = rows - first[0], columns - first[1]
    grid = numpy.meshgrid(rows, columns, indexing="ij")
    bands = [
        ndimage.map_coordinates(part[..., band].astype(numpy.float32), grid, order=1, mode="nearest")
        for band in range(3)
    ]
    file = io.BytesIO()
    image = Image.fromarray(numpy.round(numpy.moveaxis(bands, 0, -1)).astype(numpy.uint8))
    image.save(file, "AVIF", quality=QUALITY, speed=6, max_threads=1)
    return file.getvalue()


def _halve(color):
    """Four pixels in one."""
    sums = color[0::2, 0::2].astype(numpy.uint16) + color[1::2, 0::2] + color[0::2, 1::2] + color[1::2, 1::2]
    return ((sums + 2) // 4).astype(numpy.uint8)


def _coarsen(picture, least_pixels):
    """A picture and all that are coarser, down to some pixels a side."""
    levels = [picture]
    while levels[-1].color.shape[0] > least_pixels:
        last = levels[-1]
        levels.append(Picture(_halve(last.color), 2 * last.pixel_meters, last.north_meters, last.west_meters))
    return levels


def _paint_detail(tile, steps, plain):
    """The colours of one tile's own ground, as fine as the finest that are to be in its place."""
    finest = PIXELS << (NEAR_LEVEL - tile.level)
    rows, columns = (slice(at * finest, (at + 1) * finest) for at in (tile.row, tile.column))
    color, row, column = pictures.paint_around(steps[FAR], FAR, PIXELS << NEAR_LEVEL, rows, columns, plain)
    pixel_meters = tile.side_meters / finest
    return _coarsen(Picture(color, pixel_meters, row * pixel_meters, column * pixel_meters), 2 * PIXELS)


def _hang_skirts(corners, triangles, cells):
    """Doubles the corners along its sides, and walls them down. The second half of what is returned hangs."""
    sides = numpy.sort(numpy.stack([triangles, numpy.roll(triangles, -1, axis=1)], axis=-1), axis=-1)
    walls = []
    for triangle, pairs in zip(triangles, sides, strict=True):
        for corner, pair in enumerate(pairs):
            start, end = corners[pair[0]], corners[pair[1]]
            if any(start[axis] == end[axis] and start[axis] in (0, cells) for axis in (0, 1)):
                walls.append((triangle[corner], triangle[(corner + 1) % 3]))
    walls = numpy.array(walls, int).reshape(-1, 2)
    hanging = numpy.unique(walls)
    below = numpy.full(len(corners), -1)
    below[hanging] = len(corners) + numpy.arange(len(hanging))
    start, end = walls[:, 0], walls[:, 1]
    skirts = [numpy.stack([start, below[start], end], 1), numpy.stack([end, below[start], below[end]], 1)]
    return hanging, numpy.concatenate([triangles, *skirts])


def _build_mesh(tile, steps):
    meters = _cut(tile, steps)
    most_off = tile.pixel_meters * MESH_PIXELS
    weights = 1.0
    if not tile.children:
        most_off = min(most_off, FINEST_MESH_METERS)
    # The coarser ones as well: they are there until the finest have come, and would stick out of what is paved
    if tile.is_of_airfield:
        weights = numpy.where(_is_near_moved(tile, steps), most_off / AIRFIELD_MESH_METERS, 1.0)
    corners, triangles = triangulate(meters, most_off, weights)
    if len(triangles) == 0:
        return None
    cells = meters.shape[0] - 1
    hanging, triangles = _hang_skirts(corners, triangles, cells)
    heights = meters[corners[:, 0], corners[:, 1]]
    skirt = tile.pixel_meters * SKIRT_PIXELS
    corners = numpy.concatenate([corners, corners[hanging]])
    heights = numpy.concatenate([heights, heights[hanging] - skirt])
    # In cells and in steps, which the node makes metres
    points = numpy.zeros((len(corners), 4), "<i2")
    points[:, 0] = corners[:, 1]
    points[:, 1] = numpy.floor(heights / tile.step_meters + 1e-6)
    points[:, 2] = corners[:, 0]
    middles = 0.5 + corners[:, ::-1] / cells * (PIXELS - 1)
    places = numpy.round(middles / PIXELS * 65535).astype("<u2")
    return points, places, triangles


def _pack(tile, mesh, picture):
    """A glTF 2.0 file: x east, y up and z south, as the page has them."""
    points, places, triangles = mesh
    step_meters = tile.step_meters
    is_small = len(points) < 65536
    parts = [
        (points.tobytes(), {"byteStride": 8, "target": _VERTICES}),
        (places.tobytes(), {"byteStride": 4, "target": _VERTICES}),
        (triangles.astype("<u2" if is_small else "<u4").tobytes(), {"target": _INDICES}),
        (picture, {}),
    ]
    data, views = b"", []
    for part, view in parts:
        views.append({"buffer": 0, "byteOffset": len(data), "byteLength": len(part), **view})
        data += part + b"\0" * (-len(part) % 4)
    cell_meters = tile.square.cell_meters
    count = len(points)
    document = {
        "asset": {"version": "2.0"},
        "extensionsUsed": ["KHR_mesh_quantization", "KHR_materials_unlit", "EXT_texture_avif"],
        "extensionsRequired": ["KHR_mesh_quantization", "EXT_texture_avif"],
        "scene": 0,
        "scenes": [{"nodes": [0]}],
        "nodes": [
            {
                "name": tile.square.name,
                "mesh": 0,
                "translation": [tile.west_meters, 0, tile.north_meters],
                "scale": [cell_meters, step_meters, cell_meters],
            }
        ],
        "meshes": [{"primitives": [{"attributes": {"POSITION": 0, "TEXCOORD_0": 1}, "indices": 2, "material": 0}]}],
        "materials": [
            {"pbrMetallicRoughness": {"baseColorTexture": {"index": 0}}, "extensions": {"KHR_materials_unlit": {}}}
        ],
        "textures": [{"sampler": 0, "extensions": {"EXT_texture_avif": {"source": 0}}}],
        "samplers": [{"magFilter": 9729, "minFilter": 9987, "wrapS": 33071, "wrapT": 33071}],
        "images": [{"bufferView": 3, "mimeType": "image/avif"}],
        "accessors": [
            {
                "bufferView": 0,
                "componentType": _SHORT,
                "count": count,
                "type": "VEC3",
                "min": points[:, :3].min(axis=0).tolist(),
                "max": points[:, :3].max(axis=0).tolist(),
            },
            {"bufferView": 1, "componentType": _UNSIGNED_SHORT, "normalized": True, "count": count, "type": "VEC2"},
            {
                "bufferView": 2,
                "componentType": _UNSIGNED_SHORT if is_small else _UNSIGNED_INT,
                "count": triangles.size,
                "type": "SCALAR",
            },
        ],
        "bufferViews": views,
        "buffers": [{"byteLength": len(data)}],
    }
    text = json.dumps(document, separators=(",", ":")).encode()
    text += b" " * (-len(text) % 4)
    chunks = struct.pack("<II", len(text), 0x4E4F534A) + text + struct.pack("<II", len(data), 0x004E4942) + data
    return struct.pack("<4sII", b"glTF", 2, 12 + len(chunks)) + chunks


def _box(tile, lowest, highest):
    """The box round it, by its middle and half of each side: x east, y north and z up, as 3D Tiles have them."""
    half = tile.side_meters / 2
    middle = [tile.west_meters + half, -(tile.north_meters + half), (highest + lowest) / 2]
    return [*middle, half, 0, 0, 0, half, 0, 0, 0, (highest - lowest) / 2]


def _write(tile, steps, painted, plain, folder):
    """Writes a tile and all that are finer, and returns what the tileset says of it. Nothing for one of only sea."""
    mesh = _build_mesh(tile, steps)
    if mesh is None:
        return None
    if tile.level == FAR_LEVEL and tile.is_detailed:
        painted = {FAR: _paint_detail(tile, steps, plain)}
    children = [_write(child, steps, painted, plain, folder) for child in tile.children]
    children = [child for child in children if child is not None]
    file = _pack(tile, mesh, _paint(tile, painted[tile.square]))
    return _describe(tile, mesh, file, children, folder)


def _describe(tile, mesh, file, children, folder):
    """Puts a tile where the page asks for it, and says of it what the tileset has to."""
    path = folder / str(tile.level) / str(tile.column) / f"{tile.row}.glb"
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(file)
    meters = mesh[0][:, 1] * tile.step_meters
    # One that changes has another address, so that each can be kept for good
    version = hashlib.sha256(file).hexdigest()[:8]
    entry = {
        "boundingVolume": {"box": _box(tile, int(numpy.floor(meters.min())), int(numpy.ceil(meters.max())))},
        "geometricError": tile.pixel_meters if children else 0,
        "content": {"uri": f"{path.relative_to(folder).as_posix()}?v={version}"},
    }
    return {**entry, "children": children} if children else entry


def _save(root, folder):
    tileset = {"asset": {"version": "1.1"}, "geometricError": 4 * FAR.half_meters / PIXELS, "root": root}
    (folder / "tileset.json").write_text(json.dumps(tileset, separators=(",", ":")) + "\n")


def write(steps, colors, plain, folder):
    """Writes all of them. `colors` are of each square, row by row, as the screen has them: 0 to 255."""
    painted = {
        square: _coarsen(Picture(color, 2 * square.half_meters / color.shape[0]), PIXELS)
        for square, color in colors.items()
    }
    root = _write(Tile(0, 0, 0), _with_airfields(steps), painted, plain, folder)
    _save({**root, "refine": "REPLACE"}, folder)


def _reshape(tile, steps, entry, folder):
    """Makes the ground of a coarse tile anew, and leaves its picture."""
    mesh = _build_mesh(tile, steps)
    file = (folder / entry["content"]["uri"].split("?")[0]).read_bytes()
    length = struct.unpack_from("<I", file, 12)[0]
    view = json.loads(file[20 : 20 + length])["bufferViews"][3]
    start = 28 + length + view["byteOffset"]
    file = _pack(tile, mesh, file[start : start + view["byteLength"]])
    return _describe(tile, mesh, file, entry["children"], folder)


def write_details(steps, plain, folder):
    """Makes only the places of more detail anew, in the tiles that are there."""
    tileset = json.loads((folder / "tileset.json").read_text())

    def renew(tile, entry):
        if tile.level == FAR_LEVEL:
            return _write(tile, steps, {}, plain, folder) if tile.is_detailed else entry
        if "children" not in entry:
            return entry
        if airfields.reaches(tile.west_meters, tile.north_meters, tile.side_meters):
            entry = _reshape(tile, steps, entry, folder)
        by_place = {tuple(child["content"]["uri"].split("?")[0].split("/")): child for child in entry["children"]}
        children = [
            renew(child, by_place[name])
            for child in tile.children
            if (name := (str(child.level), str(child.column), f"{child.row}.glb")) in by_place
        ]
        return {**entry, "children": children}

    steps = _with_airfields(steps)
    _save(renew(Tile(0, 0, 0), tileset["root"]), folder)
