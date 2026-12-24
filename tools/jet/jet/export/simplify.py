"""Fewer triangles for the same outline."""

import bmesh
import bpy
from mathutils.bvhtree import BVHTree

WELD_METERS = 1e-3
# How sharp an edge is still smooth, once reduced
SMOOTH_DEGREES = 35
NORMAL_REACH_METERS = 0.08
# Turned right away from the face counts for as much as this far off it: at a
# gap between panels, its wall is as near as the skin
TURNED_AWAY_METERS = 0.3
LEAST_FACING = 0.1


def _apply(node, kind, **settings):
    modifier = node.modifiers.new(kind, kind)
    for key, value in settings.items():
        setattr(modifier, key, value)
    graph = bpy.context.evaluated_depsgraph_get()
    graph.update()
    made = bpy.data.meshes.new_from_object(node.evaluated_get(graph), depsgraph=graph)
    old, node.data = node.data, made
    node.modifiers.clear()
    bpy.data.meshes.remove(old)


def _bmesh(node):
    work = bmesh.new()
    work.from_mesh(node.data)
    return work


def _store(work, node):
    work.to_mesh(node.data)
    work.free()


def _islands(work):
    """The faces, in connected parts."""
    left = set(work.faces)
    while left:
        island, edge = [], [left.pop()]
        while edge:
            face = edge.pop()
            island.append(face)
            for vertex in face.verts:
                for near in vertex.link_faces:
                    if near in left:
                        left.remove(near)
                        edge.append(near)
        yield island


def clean(node, smallest_meters):
    """Weld the seams, then take out parts too small to be seen."""
    work = _bmesh(node)
    bmesh.ops.remove_doubles(work, verts=work.verts, dist=WELD_METERS)
    small = []
    for island in _islands(work):
        points = [vertex.co for face in island for vertex in face.verts]
        size = max(
            max(point[axis] for point in points) - min(point[axis] for point in points)
            for axis in range(3)
        )
        if size < smallest_meters:
            small += island
    if len(small) < len(work.faces):
        bmesh.ops.delete(work, geom=small, context="FACES")
    bmesh.ops.triangulate(work, faces=work.faces)
    _store(work, node)
    # Welding can lay two faces on one another
    node.data.validate()


def to_count(node, triangles):
    """Collapse the edges that change the shape least, down to a count."""
    for _ in range(4):
        count = len(node.data.polygons)
        if count <= triangles:
            return
        _apply(
            node,
            "DECIMATE",
            decimate_type="COLLAPSE",
            ratio=triangles / count,
            use_collapse_triangulate=True,
        )


def _nearest_normal(tree, normals, point, facing):
    """The source's normal here, on the side this face looks to: a thin wing's
    other skin is as near."""
    best, least = None, float("inf")
    for _, _, index, distance in tree.find_nearest_range(point, NORMAL_REACH_METERS):
        alike = normals[index].dot(facing)
        cost = distance + (1 - alike) * TURNED_AWAY_METERS
        if alike > 0.4 and cost < least:
            best, least = normals[index], cost
    return best


def _corner_normals(source):
    """The source's triangles in a tree, and each one's shading normal."""
    data = source.data
    data.calc_loop_triangles()
    corners = data.corner_normals
    normals = []
    for triangle in data.loop_triangles:
        total = corners[triangle.loops[0]].vector.copy()
        total += corners[triangle.loops[1]].vector
        total += corners[triangle.loops[2]].vector
        normals.append(total.normalized())
    tree = BVHTree.FromPolygons(
        [vertex.co for vertex in data.vertices],
        [tuple(triangle.vertices) for triangle in data.loop_triangles],
        all_triangles=True,
    )
    return tree, normals


def copy_normals(node, source):
    """Shade the reduced mesh as the source is shaded."""
    data = node.data
    data.shade_smooth()
    data.set_sharp_from_angle(angle=SMOOTH_DEGREES * 3.14159 / 180)
    tree, normals = _corner_normals(source)
    own = [corner.vector.copy() for corner in data.corner_normals]
    found = []
    for face in data.polygons:
        for loop in face.loop_indices:
            # Its own smoothed normal tells one side of an edge from the other
            point = data.vertices[data.loops[loop].vertex_index].co
            normal = _nearest_normal(tree, normals, point, own[loop]) or own[loop]
            # Lit from behind it would be black, whatever the source says
            found.append(normal if normal.dot(face.normal) > LEAST_FACING else face.normal.copy())
    data.normals_split_custom_set(found)
