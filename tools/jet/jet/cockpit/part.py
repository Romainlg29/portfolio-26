"""One node's mesh, gathered from many solids of many materials."""

import bpy
import numpy as np

from .. import rig
from . import legends, materials
from .solids import project

SHADE = "Shade"
SHARP_DEGREES = 50


class Part:
    """Solids that move together, joined into one mesh when finished."""

    # Every mesh made since the last bake, for the shading to go over
    finished = []

    def __init__(self):
        self.solids = []

    def add(self, solid, material, cell=None):
        """Put a solid in, in world coordinates. `cell` names its place in the
        legends' atlas, its UVs being metres from the cell's middle."""
        uvs = solid.uvs or project(solid.vertices, solid.faces)
        if material in materials.ATLASED:
            uvs = legends.place(uvs, cell or "plain")
        else:
            size = materials.TILE_METERS
            uvs = [corner / size for corner in uvs]
        self.solids.append((solid.vertices, solid.faces, uvs, material))
        return self

    def add_exact(self, solid, material):
        """Put a solid in with its UVs as they are."""
        self.solids.append((solid.vertices, solid.faces, solid.uvs, material))
        return self

    def finish(self, name, parent, extras=None, shaded=True):
        """The node, with its materials, UVs and normals. What is not `shaded`
        still shadows the rest."""
        slots = sorted({material for *_, material in self.solids})
        vertices = np.vstack([solid[0] for solid in self.solids])
        faces, uvs, face_slots, start = [], [], [], 0
        for own, own_faces, own_uvs, material in self.solids:
            faces += [tuple(int(index) + start for index in face) for face in own_faces]
            uvs += own_uvs
            face_slots += [slots.index(material)] * len(own_faces)
            start += len(own)
        materials.prepare(slots)
        node = rig.mesh(name, vertices, faces, slots, parent, face_slots)
        self._unwrap(node.data, uvs)
        _weigh_normals(node)
        for key, value in (extras or {}).items():
            node[key] = value
        if shaded:
            Part.finished.append(node)
        return node

    @staticmethod
    def _unwrap(data, uvs):
        corners = np.vstack(uvs).astype(np.float32)
        layer = data.uv_layers.new(name="UVMap")
        if len(layer.uv) != len(corners):
            raise ValueError(f"{data.name}: a face was dropped as invalid")
        layer.uv.foreach_set("vector", corners.ravel())


def _weigh_normals(node):
    """Let the large faces keep flat, so that a bevel of one step looks round."""
    data = node.data
    data.set_sharp_from_angle(angle=np.radians(SHARP_DEGREES))
    modifier = node.modifiers.new("Weighted", "WEIGHTED_NORMAL")
    modifier.keep_sharp = True
    modifier.weight = 80
    graph = bpy.context.evaluated_depsgraph_get()
    weighted = bpy.data.meshes.new_from_object(node.evaluated_get(graph))
    name = data.name
    node.modifiers.clear()
    node.data = weighted
    bpy.data.meshes.remove(data)
    weighted.name = name


def shade(samples):
    """Bake how much light each vertex of the cockpit can see into the vertex
    colours the materials are multiplied by. The canopy is taken as open, and
    nothing outside the cockpit counts.

    All in one mesh: the renderer starts anew for each it is given.
    """
    nodes, Part.finished = Part.finished, []
    stand_in = _merged(nodes)
    scene = bpy.context.scene
    others = [node for node in scene.objects if node is not stand_in and not node.hide_render]
    kept = (scene.render.engine, scene.cycles.samples, scene.world)
    world = bpy.data.worlds.new("Occlusion")
    world.light_settings.distance = 0.30
    for node in others:
        node.hide_render = True
    scene.render.engine, scene.cycles.samples, scene.world = "CYCLES", samples, world
    scene.render.threads_mode, scene.render.threads = "FIXED", 2
    bpy.ops.object.select_all(action="DESELECT")
    stand_in.select_set(True)
    bpy.context.view_layer.objects.active = stand_in
    bpy.ops.object.bake(type="AO", target="VERTEX_COLORS")
    _hand_out(stand_in.data, nodes)
    for node in others:
        node.hide_render = False
    scene.render.engine, scene.cycles.samples, scene.world = kept
    bpy.data.worlds.remove(world)
    bpy.data.meshes.remove(stand_in.data)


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
    data.color_attributes.active_color = data.color_attributes.new(SHADE, "FLOAT_COLOR", "POINT")
    node = bpy.data.objects.new("Occlusion", data)
    bpy.context.scene.collection.objects.link(node)
    return node


def _read(items, attribute, width, kind=np.float32):
    values = np.empty(len(items) * width, kind)
    items.foreach_get(attribute, values)
    return values.reshape(-1, width)


def _hand_out(baked, nodes):
    """Give each node its own stretch of the baked colours."""
    seen = _read(baked.color_attributes[SHADE].data, "color", 4)
    # Keep the deepest corners off pure black
    seen[:, :3] = 0.18 + 0.82 * np.clip(seen[:, :1], 0, 1)
    seen[:, 3] = 1
    start = 0
    for node in nodes:
        count = len(node.data.vertices)
        colors = node.data.color_attributes.new(SHADE, "FLOAT_COLOR", "POINT")
        node.data.color_attributes.active_color = colors
        colors.data.foreach_set("color", seen[start : start + count].ravel())
        start += count
