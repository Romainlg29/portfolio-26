"""Shade and grime, kept in the meshes' corner colours.

The wells are lit in real time with nothing to darken their depths, so how
much of the sky each corner sees is worked out here once. glTF multiplies a
material's colour by `COLOR_0`; the export has to keep the active colour.
"""

import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

from .. import openings, rig
from . import main_layout, nose
from .liner import skin_z

OWN = ("GEAR_", "BAY_", "GUN_", "DOOR_")
RAYS = (20, 14, 10)
REACH_METERS = 0.40
DARKEST = 0.34
# What is painted, and the grime that settles on it. Over the bays' green it is
# grey: brown would make them wood
GRIME, BAY_GRIME = (0.62, 0.55, 0.43), (0.46, 0.47, 0.45)
PAINTED = {"Gear_White": GRIME, "Bay_Primer": BAY_GRIME, "Bay_Frame": BAY_GRIME}
# Round a joint the paint is worn and greased, this far out
GREASE = np.array((0.24, 0.19, 0.13))
JOINT_REACH = 0.13
# Towards the ground a leg takes the tyres' dust and the runway's
SPRAY = np.array((0.40, 0.355, 0.30))
SPRAY_FROM_Z, SPRAY_TO_Z = -1.15, -2.25


def shade(root, detail):
    """Darken and dirty every mesh this module made under a root."""
    nodes = [node for node in root.children_recursive if node.type == "MESH" and is_own(node)]
    shut = [node for node in nodes if node.name.startswith("DOOR_Bay")]
    open_ = [node for node in nodes if node not in shut]
    _shade(open_, [_triangles(node) for node in open_] + [_skin()], detail)
    joints = _joints(root)
    for node in open_:
        if node.name.startswith("GEAR_") and "Bay" not in node.name:
            _use(node, joints)
    # The bay's doors rest shut: shaded as they are seen, hanging open
    for node in shut:
        shade_alone(node, detail)


def _joints(root):
    """Where the legs' parts turn or slide in one another."""
    at = [rig.world_matrix(node).translation for node in root.children_recursive if node.name.startswith("LINK_Gear_")]
    glands = [main_layout.PIVOT + (main_layout.STRUT_X, 0, z) for z in (-main_layout.STRUT_FOOT, main_layout.FORK_TOP)]
    glands += [each * (-1, 1, 1) for each in glands]
    glands += [main_layout.PIVOT * (side, 1, 1) + pin * (side, 1, 1)
               for side in (-1, 1) for pin in (main_layout.BRACE_TOP, main_layout.BRACE_FOOT, main_layout.UPLOCK_PIN)]
    glands += [nose.PIVOT - (0, 0, drop) for drop in (nose.STRUT_FOOT, nose.STRUT_FOOT - 0.1)]
    return np.array([*at, *glands])


def _use(node, joints):
    """Grease a leg's paint round its joints and dull it towards the ground."""
    points, corners, colors, grime = _corner_colors(node)
    painted = grime.any(1)
    here = points[corners]
    blotch = _noise(here)
    near = np.full(len(points), np.inf)
    for joint in joints:
        near = np.minimum(near, np.linalg.norm(points - joint, axis=1))
    grease = np.clip(1 - near[corners] / JOINT_REACH, 0, 1) ** 1.1 * (0.55 + 0.75 * blotch)
    low = np.clip((here[:, 2] - SPRAY_FROM_Z) / (SPRAY_TO_Z - SPRAY_FROM_Z), 0, 1) * (0.45 + 0.65 * blotch)
    handled = 0.55 * (1 - _noise(here * 2.3))
    for share, stain in ((grease, GREASE), (low, SPRAY), (handled, SPRAY)):
        share = (np.clip(share, 0, 0.9) * painted)[:, None]
        colors[:, :3] *= 1 - share + share * stain
    node.data.color_attributes["Color"].data.foreach_set("color", colors.ravel())


def _corner_colors(node):
    """A mesh's points, and each corner's point, colour and the grime on its paint,
    nothing where it has none."""
    data = node.data
    points, _ = _triangles(node)
    corners = np.empty(len(data.loops), dtype=np.int32)
    data.loops.foreach_get("vertex_index", corners)
    colors = np.empty(len(corners) * 4, dtype=np.float32)
    data.color_attributes["Color"].data.foreach_get("color", colors)
    faces, counts = (np.empty(len(data.polygons), dtype=np.int32) for _ in range(2))
    data.polygons.foreach_get("material_index", faces)
    data.polygons.foreach_get("loop_total", counts)
    grime = np.array([PAINTED.get(material.name, (0, 0, 0)) for material in data.materials])
    return points, corners, colors.reshape(-1, 4), grime[np.repeat(faces, counts)]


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
    points, corners, colors, grime = _corner_colors(node)
    painted = grime.any(1)
    normals = np.empty(len(data.loops) * 3, dtype=np.float32)
    data.corner_normals.foreach_get("vector", normals)
    matrix = np.array(rig.world_matrix(node))
    normals = normals.reshape(-1, 3) @ matrix[:3, :3].T
    # Corners at one place with one normal share their rays
    keys = np.column_stack([corners, np.round(normals * 2).astype(int)])
    _, first, back = np.unique(keys, axis=0, return_index=True, return_inverse=True)
    seen = _sky(points[corners[first]], normals[first], tree, directions)[back.ravel()]
    tint = DARKEST + (1 - DARKEST) * seen[:, None] ** 1.15
    tint = np.repeat(tint, 3, 1)
    dirt = np.clip(0.55 * (1 - seen) + 0.55 * _noise(points[corners]) - 0.15, 0, 0.6)[:, None]
    tint = np.where(painted[:, None], tint * (1 - dirt + dirt * grime), tint)
    colors[:, :3] *= tint
    data.color_attributes["Color"].data.foreach_set("color", colors.ravel())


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
