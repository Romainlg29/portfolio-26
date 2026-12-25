"""How much of the open each vertex sees, baked into the vertex colours that a
real-time renderer multiplies the paint by."""

import bpy
import numpy as np

from .. import rig

LAYER = "Shade"


def sky_seen(nodes, samples, distance_meters):
    """How much of its hemisphere each vertex of each node sees, 0 to 1. Only
    these nodes stand in the way, and only within a distance.

    All in one mesh: the renderer starts anew for each it is given.
    """
    stand_in = _merged(nodes)
    scene = bpy.context.scene
    others = [node for node in scene.objects if node is not stand_in and not node.hide_render]
    kept = (scene.render.engine, scene.cycles.samples, scene.world)
    world = bpy.data.worlds.new("Occlusion")
    world.light_settings.distance = distance_meters
    for node in others:
        node.hide_render = True
    scene.render.engine, scene.cycles.samples, scene.world = "CYCLES", samples, world
    scene.render.threads_mode, scene.render.threads = "FIXED", 2
    bpy.ops.object.select_all(action="DESELECT")
    stand_in.select_set(True)
    bpy.context.view_layer.objects.active = stand_in
    bpy.ops.object.bake(type="AO", target="VERTEX_COLORS")
    seen = np.clip(_read(stand_in.data.color_attributes[LAYER].data, "color", 4)[:, 0], 0, 1)
    for node in others:
        node.hide_render = False
    scene.render.engine, scene.cycles.samples, scene.world = kept
    bpy.data.worlds.remove(world)
    bpy.data.meshes.remove(stand_in.data)
    return np.split(seen, np.cumsum([len(node.data.vertices) for node in nodes])[:-1])


def paint(data, seen, tints=1.0):
    """Give each vertex its shade, 0 to 1, and what tints its paint, if anything.
    The shade alone is in the alpha, for a renderer to tell the two apart."""
    colors = data.color_attributes.get(LAYER) or data.color_attributes.new(LAYER, "FLOAT_COLOR", "POINT")
    data.color_attributes.active_color = colors
    color = np.empty((len(data.vertices), 4), np.float32)
    color[:, 3] = seen
    color[:, :3] = color[:, 3:] * tints
    colors.data.foreach_set("color", color.ravel())


def _merged(nodes):
    """One bare mesh of every node's, in the world, to bake on."""
    vertices, corners, sizes, start = [], [], [], 0
    for node in nodes:
        data, matrix = node.data, np.array(rig.world_matrix(node))
        points = _read(data.vertices, "co", 3)
        vertices.append(points @ matrix[:3, :3].T + matrix[:3, 3])
        corners.append(_read(data.loops, "vertex_index", 1, np.int32).ravel() + start)
        sizes.append(_read(data.polygons, "loop_total", 1, np.int32).ravel())
        start += len(points)
    vertices, corners, sizes = map(np.concatenate, (vertices, corners, sizes))
    data = bpy.data.meshes.new("Occlusion")
    data.vertices.add(len(vertices))
    data.vertices.foreach_set("co", vertices.astype(np.float32).ravel())
    data.loops.add(len(corners))
    data.loops.foreach_set("vertex_index", corners)
    data.polygons.add(len(sizes))
    data.polygons.foreach_set("loop_start", np.concatenate([[0], np.cumsum(sizes)[:-1]]).astype(np.int32))
    data.update(calc_edges=True)
    data.shade_smooth()
    data.materials.append(bpy.data.materials.get("Occlusion") or bpy.data.materials.new("Occlusion"))
    data.color_attributes.active_color = data.color_attributes.new(LAYER, "FLOAT_COLOR", "POINT")
    node = bpy.data.objects.new("Occlusion", data)
    bpy.context.scene.collection.objects.link(node)
    return node


def _read(items, attribute, width, kind=np.float32):
    values = np.empty(len(items) * width, kind)
    items.foreach_get(attribute, values)
    return values.reshape(-1, width)
