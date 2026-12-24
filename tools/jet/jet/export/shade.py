"""How much of the open the skin and the legs see past the whole jet, baked
into their vertices: what a renderer with no light of its own cannot trace."""

import bpy
import numpy as np

from .. import rig
from ..cockpit import occlusion

# The cockpit shades itself, and its glass would shut it in the dark
SHADED = ("airframe", "gear")
IN_THE_WAY = (*SHADED, "engines")

REACH_METERS = 2.5
SAMPLES = 96
DARKEST = 0.06

# A vertex tucked in a seam would darken the whole of a long triangle, so what
# is seen halfway along an edge this long has its say
LONG_METERS = 0.03
PROBE_METERS = 0.001
OWN_WEIGHT = 0.05
FITTING_STEPS = 60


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
    shaded = [node for node in nodes if owners[node.name] in SHADED]
    edges = [_long_edges(node) for node in shaded]
    probes = [_probes(node, each) for node, each in zip(shaded, edges)]
    seen = occlusion.sky_seen([*shaded, *probes, *(node for node in nodes if node not in shaded)], SAMPLES, REACH_METERS)
    # A mesh two nodes share has one shade: what it sees on average
    seen_by_mesh = {}
    for node, each, own, halfway in zip(shaded, edges, seen, seen[len(shaded):]):
        fitted = _fitted(node, each, own, halfway.reshape(-1, 3).mean(axis=1))
        seen_by_mesh.setdefault(node.data, []).append(fitted)
    for probe in probes:
        bpy.data.meshes.remove(probe.data)
    for data, each in seen_by_mesh.items():
        own, tints = _read(data)
        occlusion.paint(data, own * np.clip(np.mean(each, axis=0), DARKEST, 1), tints)


def _points(node):
    """The vertices and their normals, in the world."""
    count = len(node.data.vertices)
    places, normals = np.empty(count * 3, np.float32), np.empty(count * 3, np.float32)
    node.data.vertices.foreach_get("co", places)
    node.data.vertices.foreach_get("normal", normals)
    matrix = np.array(rig.world_matrix(node))
    turned = normals.reshape(-1, 3) @ np.linalg.inv(matrix[:3, :3])
    return places.reshape(-1, 3) @ matrix[:3, :3].T + matrix[:3, 3], turned


def _long_edges(node):
    """The two ends of each edge that is long, by index."""
    ends = np.empty(len(node.data.edges) * 2, np.int32)
    node.data.edges.foreach_get("vertices", ends)
    ends = ends.reshape(-1, 2)
    places, _ = _points(node)
    return ends[np.linalg.norm(places[ends[:, 0]] - places[ends[:, 1]], axis=1) > LONG_METERS]


def _probes(node, ends):
    """A speck of a triangle lying halfway along each edge."""
    places, normals = _points(node)
    normal = normals[ends].sum(axis=1)
    normal /= np.maximum(np.linalg.norm(normal, axis=1, keepdims=True), 1e-9)
    along = places[ends[:, 1]] - places[ends[:, 0]]
    along -= normal * (along * normal).sum(axis=1, keepdims=True)
    along /= np.maximum(np.linalg.norm(along, axis=1, keepdims=True), 1e-9)
    across = np.cross(normal, along)
    middle = places[ends].mean(axis=1) + normal * PROBE_METERS
    corners = [middle + PROBE_METERS * each for each in (along, across - along, -across)]
    data = bpy.data.meshes.new("Probes")
    data.from_pydata(np.stack(corners, axis=1).reshape(-1, 3), [], np.arange(len(ends) * 3).reshape(-1, 3))
    probe = bpy.data.objects.new("Probes", data)
    bpy.context.scene.collection.objects.link(probe)
    return probe


def _fitted(node, ends, own, halfway):
    """The shade of each vertex that comes closest, once spread over the edges,
    to what is seen along them. Found by steps down the slope of the error."""
    places, _ = _points(node)
    length = np.linalg.norm(places[ends[:, 0]] - places[ends[:, 1]], axis=1)
    weight = np.bincount(ends.ravel(), np.repeat(length, 2), len(own)) + OWN_WEIGHT
    shade = own.copy()
    for _ in range(FITTING_STEPS):
        missing = np.repeat((halfway - shade[ends].mean(axis=1)) * length, 2)
        pull = np.bincount(ends.ravel(), missing, len(own)) + (own - shade) * OWN_WEIGHT
        shade += pull / weight
    return shade


def _read(data):
    """The shade and the tint a mesh has already: white with none."""
    colors = data.color_attributes.get(occlusion.LAYER)
    if colors is None:
        return 1.0, 1.0
    color = np.empty(len(data.vertices) * 4, np.float32)
    colors.data.foreach_get("color", color)
    color = color.reshape(-1, 4)
    return color[:, 3], color[:, :3] / np.maximum(color[:, 3:], 1e-6)
