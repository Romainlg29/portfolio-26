"""One node's mesh, gathered from many solids of many materials."""

import bpy
import numpy as np

from .. import rig
from . import legends, materials, occlusion
from .solids import project

SHARP_DEGREES = 50
WHITE = np.ones(3)


class Part:
    """Solids that move together, joined into one mesh when finished."""

    # Every mesh made since the last bake, for the shading to go over
    finished = []
    # Whether materials alike are made one, for fewer draw calls
    is_merged = False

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
        tint = WHITE
        if Part.is_merged:
            material, tint = materials.merged(material)
        self.solids.append((solid.vertices, solid.faces, uvs, material, tint))
        return self

    def add_exact(self, solid, material):
        """Put a solid in with its UVs as they are."""
        self.solids.append((solid.vertices, solid.faces, solid.uvs, material, WHITE))
        return self

    def finish(self, name, parent, extras=None, shaded=True):
        """The node, with its materials, UVs and normals. What is not `shaded`
        still shadows the rest."""
        if Part.is_merged and parent.name.startswith("CTRL_"):
            self.solids = [
                (*rest, *materials.merged_moving(*look)) for *rest, look in map(_with_look, self.solids)
            ]
        slots = sorted({material for *_, material, _ in self.solids})
        vertices = np.vstack([solid[0] for solid in self.solids])
        faces, uvs, face_slots, start = [], [], [], 0
        for own, own_faces, own_uvs, material, _ in self.solids:
            faces += [tuple(int(index) + start for index in face) for face in own_faces]
            uvs += own_uvs
            face_slots += [slots.index(material)] * len(own_faces)
            start += len(own)
        materials.prepare(slots, Part.is_merged)
        node = rig.mesh(name, vertices, faces, slots, parent, face_slots)
        self._unwrap(node.data, uvs)
        _weigh_normals(node)
        for key, value in (extras or {}).items():
            node[key] = value
        if shaded:
            Part.finished.append(
                (node, np.vstack([np.tile(tint, (len(own), 1)) for own, *_, tint in self.solids]))
            )
        return node

    @staticmethod
    def _unwrap(data, uvs):
        corners = np.vstack(uvs).astype(np.float32)
        layer = data.uv_layers.new(name="UVMap")
        if len(layer.uv) != len(corners):
            raise ValueError(f"{data.name}: a face was dropped as invalid")
        layer.uv.foreach_set("vector", corners.ravel())


def _with_look(solid):
    """A solid's material and tint, apart from its shape."""
    return *solid[:3], solid[3:]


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
    """Bake what each vertex of the cockpit sees of the open, the canopy taken
    as off, into the colours its materials are multiplied by."""
    finished, Part.finished = Part.finished, []
    seen = occlusion.sky_seen([node for node, _ in finished], samples, 0.30)
    for (node, tint), share in zip(finished, seen):
        # Keep the deepest corners off pure black
        occlusion.paint(node.data, (0.18 + 0.82 * share)[:, None] * tint)
