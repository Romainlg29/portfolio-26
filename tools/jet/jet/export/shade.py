"""How much of the open the skin and the legs see past the whole jet, baked
into their vertices: what a renderer with no light of its own cannot trace."""

import bpy
import numpy as np

from ..cockpit import occlusion

# The cockpit shades itself, and its glass would shut it in the dark
SHADED = ("airframe", "gear")
IN_THE_WAY = (*SHADED, "engines")

REACH_METERS = 2.5
SAMPLES = 96
DARKEST = 0.06


def bake(owners):
    """Darken what the owners by node name say is shaded, over its own shade."""
    nodes = [
        node
        for name, owner in owners.items()
        if owner in IN_THE_WAY and (node := bpy.data.objects.get(name)) and node.type == "MESH"
    ]
    # Joined with a mesh that has a shade, one without would be black
    for data in {node.data for node in bpy.context.scene.objects if node.type == "MESH"}:
        occlusion.paint(data, *_read(data))
    # A mesh two nodes share has one shade: what it sees on average
    seen_by_mesh = {}
    for node, seen in zip(nodes, occlusion.sky_seen(nodes, SAMPLES, REACH_METERS)):
        if owners[node.name] in SHADED:
            seen_by_mesh.setdefault(node.data, []).append(seen)
    for data, each in seen_by_mesh.items():
        own, tints = _read(data)
        occlusion.paint(data, own * np.maximum(np.mean(each, axis=0), DARKEST), tints)


def _read(data):
    """The shade and the tint a mesh has already: white with none."""
    colors = data.color_attributes.get(occlusion.LAYER)
    if colors is None:
        return 1.0, 1.0
    color = np.empty(len(data.vertices) * 4, np.float32)
    colors.data.foreach_get("color", color)
    color = color.reshape(-1, 4)
    return color[:, 3], color[:, :3] / np.maximum(color[:, 3:], 1e-6)
