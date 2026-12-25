"""Which faces an eye outside the jet can see at all."""

import math

import bmesh
from mathutils import Vector
from mathutils.bvhtree import BVHTree

DIRECTIONS = 48
FAR_METERS = 60
OFF_SKIN_METERS = 1e-3
# Within a face: its middle, and near each of its corners
CORNER_SHARE = 0.85


def _directions():
    """Evenly over the sphere (a Fibonacci lattice)."""
    turn = math.pi * (3 - math.sqrt(5))
    made = []
    for index in range(DIRECTIONS):
        z = 1 - (2 * index + 1) / DIRECTIONS
        out = math.sqrt(1 - z * z)
        made.append(Vector((out * math.cos(index * turn), out * math.sin(index * turn), z)))
    return made


def occluders(nodes):
    """What can stand in the way: every triangle of these, in one tree."""
    vertices, triangles = [], []
    for node in nodes:
        offset = len(vertices)
        node.data.calc_loop_triangles()
        vertices += [tuple(vertex.co) for vertex in node.data.vertices]
        triangles += [
            tuple(offset + index for index in triangle.vertices)
            for triangle in node.data.loop_triangles
        ]
    return BVHTree.FromPolygons(vertices, triangles, all_triangles=True)


def _visible_sides(face, tree, directions):
    """Whether an eye sees its front, and whether one sees its back."""
    middle = face.calc_center_median()
    points = [middle, *(middle.lerp(corner.co, CORNER_SHARE) for corner in face.verts)]
    sees = {True: False, False: False}
    for direction in directions:
        is_front = direction.dot(face.normal) >= 0
        if sees[is_front]:
            continue
        off = face.normal * (OFF_SKIN_METERS if is_front else -OFF_SKIN_METERS)
        sees[is_front] = any(
            tree.ray_cast(point + off, direction, FAR_METERS)[0] is None for point in points
        )
        if all(sees.values()):
            break
    return sees[True], sees[False]


def strip_hidden(node, tree):
    """Take out the faces no eye outside can see, and turn round the ones only
    ever seen from behind."""
    directions = _directions()
    work = bmesh.new()
    work.from_mesh(node.data)
    sides = {face: _visible_sides(face, tree, directions) for face in work.faces}
    turned = [face for face, (front, back) in sides.items() if back and not front]
    bmesh.ops.reverse_faces(work, faces=turned)
    hidden = [face for face, seen in sides.items() if not any(seen)]
    bmesh.ops.delete(work, geom=hidden, context="FACES")
    work.to_mesh(node.data)
    work.free()
    return len(turned)
