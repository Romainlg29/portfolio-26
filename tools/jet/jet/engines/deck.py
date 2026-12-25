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
from . import finish, plate
from . import numbers as eng
from .nozzle import put
from .surface import Surface

LIFT = (0.005, 0.008, 0.018)
BEVEL = 0.004
EDGE_LIFT = 0.0015
EDGE_SINK = 0.005
# How far to each side of the axis the stain and the plate need the skin
REACH = plate.SHEET_X[1] - eng.AXIS_X + 0.1

# Past the longest tooth of the nozzle's shroud
SHROUD_END_Y = plate.FRONT_Y - 0.24
SOOT_LIFT = 0.0030
# The skin is finer than a stain on it has to be
SOOT_TRIANGLES = 1000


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
        near = (np.abs(middle[:, 0] - eng.AXIS_X) < REACH) & (
            corners[:, :, 1].min(axis=1) < plate.FRONT_Y + 0.02
        )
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
    outline = plate.outline(detail)
    put(f"AIRFRAME_NozzleTrough_{name}", _shield(skin, outline, detail), root)
    if detail < 2:
        put(f"AIRFRAME_NozzleSoot_{name}", _soot(skin, outline), root)


def _plate_uv(points):
    across = np.arcsin(np.clip((points[:, 0] - eng.AXIS_X) / plate.RADIUS, -1, 1)) / plate.HALF_ANGLE
    return np.stack([0.5 + 0.5 * across, (plate.FRONT_Y - points[:, 1]) / plate.LENGTH], axis=1)


def _shield(skin, outline, detail):
    """A thin plate that follows the skin, with a toothed aft edge."""
    loops = (outline, inset(outline, BEVEL)) if detail == 0 else (outline,)
    # The far level's skin is so coarse that only its own triangles stay under
    points, faces = _cut(skin.made if detail == 2 else skin.drawn, *loops)
    faces = faces[plate.inside(points[faces].mean(axis=1), outline)]
    used, index = np.unique(faces, return_inverse=True)
    points, faces = points[used], index.reshape(-1, 3)
    lift = np.full(len(points), LIFT[detail])
    if detail == 0:
        lift = np.interp(plate.edge_distance(points, outline), (0, BEVEL * 0.99), (EDGE_LIFT, LIFT[0]))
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


def _soot(skin, shield):
    """A stain on the paint round the plate and aft of it, clear at its edges."""
    x = np.linspace(*plate.SHEET_X, 15)
    # Not on the teeth: its edge would run across them as a second sheet's
    aft = np.stack([x, plate.teeth_line_y(x) + 0.012], axis=1)
    outline = np.vstack([[x[0], SHROUD_END_Y], aft, [x[-1], SHROUD_END_Y]])
    under = inset(shield, 0.012)
    points, faces = _cut(skin.made, outline, under)
    middle = points[faces].mean(axis=1)
    faces = faces[plate.inside(middle, outline) & ~plate.inside(middle, under)]
    used, index = np.unique(faces, return_inverse=True)
    points, faces = points[used], index.reshape(-1, 3)
    top = np.column_stack([points, skin.height(points) + SOOT_LIFT])
    top, faces = _thinned(top, faces)
    surface = Surface()
    surface.polygons(top * (skin.side, 1, 1), faces, plate.sheet_uv(top), (0, 0, 1))
    return surface.build("AIRFRAME_NozzleSoot", finish.soot())


def _thinned(points, faces):
    """The same sheet with no more triangles than it needs, its edges kept."""
    if len(faces) <= SOOT_TRIANGLES:
        return points, faces
    data = bpy.data.meshes.new("Soot")
    data.from_pydata(points.tolist(), [], faces.tolist())
    node = bpy.data.objects.new("Soot", data)
    bpy.context.scene.collection.objects.link(node)
    thinner = node.modifiers.new("Thinner", "DECIMATE")
    thinner.ratio, thinner.use_collapse_triangulate = SOOT_TRIANGLES / len(faces), True
    made = bpy.data.meshes.new_from_object(node.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    result = (
        np.array([vertex.co for vertex in made.vertices]),
        np.array([list(face.vertices) for face in made.polygons]),
    )
    bpy.data.objects.remove(node)
    for mesh in (data, made):
        bpy.data.meshes.remove(mesh)
    return result
