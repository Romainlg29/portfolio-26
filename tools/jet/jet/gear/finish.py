"""Shade and grime, kept in the meshes' corner colours.

The wells are lit in real time with nothing to darken their depths, so how
much of the sky each corner sees is worked out here once. glTF multiplies a
material's colour by `COLOR_0`; the export has to keep the active colour.
"""

import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

from .. import openings, rig
from .liner import skin_z

OWN = ("GEAR_", "BAY_", "GUN_", "DOOR_")
RAYS = (20, 14, 10)
REACH_METERS = 0.40
DARKEST = 0.34
PAINTED = {"Gear_White", "Bay_Primer", "Bay_Frame"}
GRIME = np.array((0.62, 0.55, 0.43))


def shade(root, detail):
    """Darken and dirty every mesh this module made under a root."""
    nodes = [node for node in root.children_recursive if node.type == "MESH" and is_own(node)]
    shut = [node for node in nodes if node.name.startswith("DOOR_Bay")]
    open_ = [node for node in nodes if node not in shut]
    _shade(open_, [_triangles(node) for node in open_] + [_skin()], detail)
    # The bay's doors rest shut: shaded as they are seen, hanging open
    for node in shut:
        shade_alone(node, detail)


def shade_alone(node, detail):
    """Darken a mesh by its own shape only."""
    _shade([node], [_triangles(node)], detail)


def is_own(node):
    return node.name.startswith(OWN) and (not node.name.startswith("DOOR_") or "Inside" in node.name)


def _triangles(node):
    data = node.data
    points = np.empty(len(data.vertices) * 3)
    data.vertices.foreach_get("co", points)
    matrix = np.array(rig.world_matrix(node))
    points = points.reshape(-1, 3) @ matrix[:3, :3].T + matrix[:3, 3]
    data.calc_loop_triangles()
    faces = np.empty(len(data.loop_triangles) * 3, dtype=np.int32)
    data.loop_triangles.foreach_get("vertices", faces)
    return points, faces.reshape(-1, 3)


def _skin(cell=0.05):
    """The belly round the openings, coarse, so the wells sit in the dark."""
    x, y = np.meshgrid(np.arange(-2.4, 2.4, cell), np.arange(-4.0, 7.4, cell), indexing="ij")
    points = np.stack([x, y, skin_z(x, y)], -1)
    middle = np.stack([x, y], -1)[:-1, :-1] + cell / 2
    hole = np.zeros(middle.shape[:2], bool)
    for outline in (openings.well_outline("Nose"), openings.well_outline("Bay"), openings.well_outline("Main"),
                    openings.well_outline("Main", -1)):
        hole |= _inside(middle, outline)
    index = np.arange(x.size).reshape(x.shape)
    a, b, c, d = index[:-1, :-1][~hole], index[1:, :-1][~hole], index[1:, 1:][~hole], index[:-1, 1:][~hole]
    return points.reshape(-1, 3), np.vstack([np.stack([a, b, c], 1), np.stack([a, c, d], 1)])


def _inside(points, outline):
    x, y = points[..., 0], points[..., 1]
    crossings = np.zeros(x.shape, int)
    for (x0, y0), (x1, y1) in zip(outline, np.roll(outline, -1, 0)):
        spans = (y0 > y) != (y1 > y)
        crossings += spans & (x < x0 + (x1 - x0) * (y - y0) / (y1 - y0 if y1 != y0 else 1))
    return crossings % 2 == 1


def _tree(meshes):
    offsets = np.cumsum([0] + [len(points) for points, _ in meshes])
    points = np.vstack([points for points, _ in meshes])
    faces = np.vstack([faces + offset for (_, faces), offset in zip(meshes, offsets)])
    return BVHTree.FromPolygons(points.tolist(), faces.tolist(), all_triangles=True)


def _directions(count):
    """Evenly over a hemisphere by its cosine."""
    index = np.arange(count) + 0.5
    radius, angle = np.sqrt(index / count), index * np.pi * (3 - np.sqrt(5))
    return np.stack([radius * np.cos(angle), radius * np.sin(angle), np.sqrt(1 - radius**2)], 1)


def _shade(nodes, occluders, detail):
    tree = _tree(occluders)
    directions = _directions(RAYS[detail])
    for node in nodes:
        _shade_node(node, tree, directions)


def _shade_node(node, tree, directions):
    data = node.data
    corners = np.empty(len(data.loops), dtype=np.int32)
    data.loops.foreach_get("vertex_index", corners)
    normals = np.empty(len(data.loops) * 3, dtype=np.float32)
    data.corner_normals.foreach_get("vector", normals)
    matrix = np.array(rig.world_matrix(node))
    normals = normals.reshape(-1, 3) @ matrix[:3, :3].T
    points, _ = _triangles(node)
    # Corners at one place with one normal share their rays
    keys = np.column_stack([corners, np.round(normals * 2).astype(int)])
    _, first, back = np.unique(keys, axis=0, return_index=True, return_inverse=True)
    seen = _sky(points[corners[first]], normals[first], tree, directions)[back.ravel()]
    tint = DARKEST + (1 - DARKEST) * seen[:, None] ** 1.15
    tint = np.repeat(tint, 3, 1)
    painted = np.array([material.name in PAINTED for material in data.materials])
    faces = np.empty(len(data.polygons), dtype=np.int32)
    data.polygons.foreach_get("material_index", faces)
    counts = np.empty(len(data.polygons), dtype=np.int32)
    data.polygons.foreach_get("loop_total", counts)
    where = painted[np.repeat(faces, counts)]
    dirt = np.clip(0.55 * (1 - seen) + 0.55 * _noise(points[corners]) - 0.15, 0, 0.6)[:, None]
    tint = np.where(where[:, None], tint * (1 - dirt + dirt * GRIME), tint)
    layer = data.color_attributes["Color"].data
    colors = np.empty(len(corners) * 4, dtype=np.float32)
    layer.foreach_get("color", colors)
    colors = colors.reshape(-1, 4)
    colors[:, :3] *= tint
    layer.foreach_set("color", colors.ravel())


def _sky(points, normals, tree, directions):
    """How open each place is, from 0 to 1."""
    helper = np.where(np.abs(normals[:, 2:]) < 0.9, (0.0, 0.0, 1.0), (1.0, 0.0, 0.0))
    side = np.cross(helper, normals)
    side /= np.maximum(np.linalg.norm(side, axis=1, keepdims=True), 1e-9)
    other = np.cross(normals, side)
    starts = points + normals * 0.0025
    total = np.zeros(len(points))
    cast = tree.ray_cast
    for a, b, c in directions:
        rays = side * a + other * b + normals * c
        for index, (start, ray) in enumerate(zip(starts.tolist(), rays.tolist())):
            distance = cast(Vector(start), Vector(ray), REACH_METERS)[3]
            total[index] += 1.0 if distance is None else distance / REACH_METERS
    return total / len(directions)


def _noise(points):
    """Slow blotches, a few to the metre."""
    out = np.zeros(len(points))
    random = np.random.default_rng(2)
    for scale, share in ((3.1, 0.45), (7.3, 0.35), (17.0, 0.20)):
        for _ in range(3):
            way = random.normal(size=3)
            out += share / 3 * np.sin(points @ way * scale + random.uniform(0, 6.3))
    return np.clip(0.5 + 0.9 * out, 0, 1)
