"""The heat shield in the tail deck's troughs, and the soot aft of it.

Both take their heights from the skin's own mesh and stand a little off it. The
soot, thin as it is, takes the skin's very triangles too.
"""

import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from mathutils.geometry import delaunay_2d_cdt

from .. import rig, shape
from ..cockpit.solids import inset
from . import atlas, finish
from . import numbers as eng
from .nozzle import put
from .surface import Surface

HALF_ANGLE = np.radians(50)
FRONT_Y = eng.GIMBAL_Y - eng.RING_ALONG - 0.025
# How far ahead of the skin's own edge the plate ends
AFT_MARGIN = 0.29
TEETH = 7
TOOTH = 0.075
LIFT = (0.005, 0.008, 0.012)
BEVEL = 0.004
EDGE_LIFT = 0.0015
EDGE_SINK = 0.005
PLATE_LENGTH = 1.45
RADIUS = float(shape.NACELLE_Z - shape.upper_z(eng.AXIS_X, FRONT_Y))

# Past the longest tooth of the nozzle's shroud
SHROUD_END_Y = FRONT_Y - 0.24
SOOT_MARGIN = 0.12
SOOT_START_Y = SHROUD_END_Y
SOOT_LIFT = 0.0015
SOOT_LENGTH = 1.10


class Skin:
    """The deck about one trough, seen from above."""

    def __init__(self, side, detail):
        self.side = side
        self.drawn = _drawn_skin(detail)
        vertices, triangles = _made_skin() or self.drawn
        vertices = vertices * (side, 1, 1)
        corners = vertices[triangles]
        middle = corners.mean(axis=1)
        normal = np.cross(corners[:, 1] - corners[:, 0], corners[:, 2] - corners[:, 0])
        near = (np.abs(middle[:, 0] - eng.AXIS_X) < 0.75) & (corners[:, :, 1].min(axis=1) < FRONT_Y + 0.02)
        # The nozzle's shroud hangs over the deck's front
        above = corners[:, :, 2] - shape.upper_z(corners[:, :, 0], corners[:, :, 1])
        near &= (above.max(axis=1) < 0.008) | (middle[:, 1] < SHROUD_END_Y)
        kept = triangles[near & (normal[:, 2] * side > 0.2 * np.linalg.norm(normal, axis=1))]
        used, index = np.unique(kept, return_inverse=True)
        self.made = vertices[used], index.reshape(-1, 3)
        self.tree = BVHTree.FromPolygons(*(each.tolist() for each in self.made), all_triangles=True)

    def height(self, points):
        heights = []
        for x, y in points:
            hit = self.tree.ray_cast(Vector((x, y, eng.AXIS_Z)), Vector((0, 0, -1)))[0]
            # A ray down an edge may slip between its two triangles
            hit = hit or self.tree.find_nearest(Vector((x, y, float(shape.upper_z(x, y)))))[0]
            heights.append(hit.z)
        return np.array(heights)


def _cut(mesh, *loops):
    """A mesh's triangles split along closed loops, as (x, y) and faces."""
    vertices, triangles = mesh
    edges = np.vstack([triangles[:, [a, b]] for a, b in ((0, 1), (1, 2), (2, 0))])
    edges = np.unique(np.sort(edges, axis=1), axis=0).tolist()
    points = vertices[:, :2].tolist()
    for loop in loops:
        start, count = len(points), len(loop)
        points += np.asarray(loop).tolist()
        edges += [(start + k, start + (k + 1) % count) for k in range(count)]
    made = delaunay_2d_cdt([Vector(point) for point in points], edges, [], 0, 1e-5)
    return np.array([tuple(point) for point in made[0]]), np.array(made[2])


def _made_skin():
    """The airframe's own mesh, when it is in the scene."""
    found = bpy.data.objects.get("AIRFRAME_Skin_C")
    if not found:
        return None
    data, matrix = found.data, np.array(rig.world_matrix(found))
    data.calc_loop_triangles()
    vertices = np.empty(len(data.vertices) * 3)
    data.vertices.foreach_get("co", vertices)
    triangles = np.empty(len(data.loop_triangles) * 3, np.int32)
    data.loop_triangles.foreach_get("vertices", triangles)
    return vertices.reshape(-1, 3) @ matrix[:3, :3].T + matrix[:3, 3], triangles.reshape(-1, 3)


def _drawn_skin(detail):
    """The same from the shape alone, for the engines' own previews."""
    half = np.linspace(0.05, 1.5, (23, 15, 7)[detail])
    x = np.concatenate([-half[::-1], half])
    y = np.linspace(shape.NACELLE_END_Y - 1e-4, -8.2, (24, 14, 5)[detail])
    across, along = np.meshgrid(x, y)
    vertices = np.stack([across, along, shape.upper_z(across, along)], axis=-1).reshape(-1, 3)
    index = np.arange(across.size).reshape(across.shape)
    a, b, c, d = index[1:, :-1], index[1:, 1:], index[:-1, 1:], index[:-1, :-1]
    return vertices, np.vstack([np.stack(three, axis=-1).reshape(-1, 3) for three in ((a, b, c), (a, c, d))])


def build(root, side, detail):
    name = "R" if side > 0 else "L"
    skin = Skin(side, detail)
    outline = plate_outline(detail)
    put(f"AIRFRAME_NozzleTrough_{name}", _shield(skin, outline, detail), root)
    if detail < 2:
        put(f"AIRFRAME_NozzleSoot_{name}", _soot(skin, outline), root)


def _side_line(x, start_y, end_y, count):
    y = np.linspace(start_y, end_y, count)
    return np.stack([np.full(count, x), y], axis=1)


def plate_outline(detail):
    """The plate from above, counter-clockwise from its front's inboard end."""
    half = RADIUS * np.sin(HALF_ANGLE)
    x = np.linspace(eng.AXIS_X - half, eng.AXIS_X + half, 2 * TEETH + 1)
    aft = shape.trailing_edge_y(x) + AFT_MARGIN + TOOTH * (np.arange(len(x)) % 2 == 0)
    rows = (9, 5, 3)[detail]
    inboard = _side_line(x[0], FRONT_Y, aft[0], rows)
    outboard = _side_line(x[-1], aft[-1], FRONT_Y, rows)
    return np.vstack([inboard, np.stack([x, aft], axis=1)[1:-1], outboard])


def _edge_distance(points, outline):
    start, run = outline, np.roll(outline, -1, axis=0) - outline
    offset = points[:, None] - start[None]
    share = np.clip((offset * run).sum(axis=2) / (run**2).sum(axis=1), 0, 1)
    return np.linalg.norm(offset - share[..., None] * run, axis=2).min(axis=1)


def inside(points, outline):
    (x, y), (x0, y0) = points.T[:, :, None], outline.T[:, None]
    x1, y1 = np.roll(outline, -1, axis=0).T[:, None]
    crossed = ((y0 > y) != (y1 > y)) & (x < (x1 - x0) * (y - y0) / np.where(y1 == y0, 1, y1 - y0) + x0)
    return crossed.sum(axis=1) % 2 == 1


def _plate_uv(points):
    across = np.arcsin(np.clip((points[:, 0] - eng.AXIS_X) / RADIUS, -1, 1)) / HALF_ANGLE
    return np.stack([0.5 + 0.5 * across, (FRONT_Y - points[:, 1]) / PLATE_LENGTH], axis=1)


def _shield(skin, outline, detail):
    """A thin plate that follows the skin, with a toothed aft edge."""
    loops = (outline, inset(outline, BEVEL)) if detail == 0 else (outline,)
    points, faces = _cut(skin.drawn, *loops)
    faces = faces[inside(points[faces].mean(axis=1), outline)]
    used, index = np.unique(faces, return_inverse=True)
    points, faces = points[used], index.reshape(-1, 3)
    lift = np.full(len(points), LIFT[detail])
    if detail == 0:
        lift = np.interp(_edge_distance(points, outline), (0, BEVEL * 0.99), (EDGE_LIFT, LIFT[0]))
    surface = Surface()
    top = np.column_stack([points * (skin.side, 1), skin.height(points) + lift])
    surface.polygons(top, faces, _plate_uv(points), (0, 0, 1))
    _add_edge(surface, skin, outline, EDGE_LIFT if detail == 0 else LIFT[detail])
    return surface.build("AIRFRAME_NozzleTrough", finish.deck_shield())


def _add_edge(surface, skin, outline, lift):
    """The plate's edge, down into the skin."""
    height = skin.height(outline)
    following = np.roll(np.arange(len(outline)), -1)
    for one, two in zip(range(len(outline)), following):
        ends = np.column_stack([outline[[one, two]] * (skin.side, 1), height[[one, two]]])
        run = ends[1] - ends[0]
        out = np.array([run[1], -run[0], 0]) * skin.side
        uv = _plate_uv(outline[[one, two]])
        surface.grid(np.stack([ends + (0, 0, lift), ends - (0, 0, EDGE_SINK)]), np.stack([uv, uv]), out)


def _soot(skin, plate):
    """A stain on the paint round the plate and aft of it, clear at its edges."""
    half = RADIUS * np.sin(HALF_ANGLE) + SOOT_MARGIN
    x = np.linspace(eng.AXIS_X - half, eng.AXIS_X + half, 13)
    aft = np.stack([x, shape.trailing_edge_y(x) + 0.012], axis=1)
    outline = np.vstack([[x[0], SOOT_START_Y], aft, [x[-1], SOOT_START_Y]])
    under = inset(plate, 0.012)
    points, faces = _cut(skin.made, outline, under)
    middle = points[faces].mean(axis=1)
    faces = faces[inside(middle, outline) & ~inside(middle, under)]
    used, index = np.unique(faces, return_inverse=True)
    points, faces = points[used], index.reshape(-1, 3)
    uv = np.column_stack(
        [
            (points[:, 0] - x[0]) / (2 * half),
            (points[:, 1] - shape.trailing_edge_y(points[:, 0])) / SOOT_LENGTH,
        ]
    )
    surface = Surface()
    top = np.column_stack([points * (skin.side, 1), skin.height(points) + SOOT_LIFT])
    surface.polygons(top, faces, uv, (0, 0, 1))
    return surface.build("AIRFRAME_NozzleSoot", finish.soot())
