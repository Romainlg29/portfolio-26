"""How much of the open the skin sees past the whole jet, baked into its
vertices: what a renderer with no light of its own cannot trace."""

import re

import bmesh
import bpy
import numpy as np

from .. import openings, rig, shape, tail
from ..airframe import sheet
from ..cockpit import occlusion

# The cockpit and the gear shade themselves, in colours of their own
SHADED = ("airframe",)
IN_THE_WAY = (*SHADED, "gear", "engines")
# A hand high at most: the skin's few vertices would spread their shade far
SMALL_ON_SKIN = re.compile(r"^(SNS|LIGHT)_")
# Sheets laid on the skin, by their paint, as coarse levels join them to other
# parts: what is under them would be black, and show past them as a torn stain
LAID_ON_SKIN = ("Engine_Soot", "Engine_Deck")

REACH_METERS = 2.5
SAMPLES = 96
DARKEST = 0.06
# A door is shaded shut, but its edges and its opening's are only seen once it
# stands open
DARKEST_DOOR, DARKEST_RIM = 0.80, 0.40
# The same of the canopy's frame, whose inside is seen when it stands open
DARKEST_CANOPY = 0.80
RIM_MARGIN_METERS = 0.008

# A vertex tucked in a seam would darken the whole of a long triangle, so what
# is seen halfway along an edge this long has its say
LONG_METERS = 0.03
PROBE_METERS = 0.001
OWN_WEIGHT = 0.05
FITTING_STEPS = 60
# Few rays make each vertex a little too dark or too light: where a surface is
# as flat as this, its neighbours tell which
FLAT_COSINE = 0.985
CALMING_STEPS = 3
# How far the shade is blurred across the tail deck
DECK_BLUR_METERS = 0.15
# And under the wing, outboard of here: its flat skin has nothing near it to
# darken it, so what its few long triangles do show there is smudges
WING_BLUR_METERS, WING_ROOT_X = 0.40, 2.10
UNDER_WING = re.compile(r"^(AIRFRAME_Skin_C|CS_(Elevon|LEFlap|DragRudder))")


def bake(owners):
    """Darken what the owners by node name say is shaded, over its own shade."""
    nodes = [
        node
        for name, owner in owners.items()
        if owner in IN_THE_WAY and (node := bpy.data.objects.get(name)) and _casts_shade(node)
    ]
    # Joined with a mesh that has a shade, one without would be black
    for data in {node.data for node in bpy.context.scene.objects if node.type == "MESH"}:
        occlusion.paint(data, *_read(data))
    shaded = [node for node in nodes if owners[node.name] in SHADED]
    edges = [_long_edges(node) for node in shaded]
    probes = [_probes(node, each) for node, each in zip(shaded, edges)]
    others = [_without_sheets(node) for node in nodes if node not in shaded]
    seen = occlusion.sky_seen([*shaded, *probes, *others], SAMPLES, REACH_METERS)
    # A mesh two nodes share has one shade: what it sees on average
    seen_by_mesh = {}
    for node, each, own, halfway in zip(shaded, edges, seen, seen[len(shaded):]):
        fitted = _calmed(node, _fitted(node, each, own, halfway.reshape(-1, 3).mean(axis=1)))
        if node.name == "AIRFRAME_Skin_C":
            fitted = _evened_on_deck(node, fitted)
        if UNDER_WING.match(node.name):
            fitted = _evened_under_wing(node, fitted)
        seen_by_mesh.setdefault(node.data, []).append(fitted)
    for made in {*probes, *others} - set(nodes):
        bpy.data.meshes.remove(made.data)
    for data, each in seen_by_mesh.items():
        own, tints = _read(data)
        occlusion.paint(data, own * np.clip(np.mean(each, axis=0), _darkest(data), 1), tints)


def _casts_shade(node):
    """Not a part that is away until the page shows it, as a pylon is."""
    is_away = node.get("visible_default", True) is False
    return node.type == "MESH" and not is_away and not SMALL_ON_SKIN.match(node.name)


def _without_sheets(node):
    """The node, or a stand-in with none of what is laid on the skin."""
    laid = [index for index, each in enumerate(node.data.materials) if each and each.name in LAID_ON_SKIN]
    if not laid:
        return node
    work = bmesh.new()
    work.from_mesh(node.data)
    bmesh.ops.delete(work, geom=[face for face in work.faces if face.material_index in laid], context="FACES")
    data = bpy.data.meshes.new("Casting")
    work.to_mesh(data)
    work.free()
    made = bpy.data.objects.new("Casting", data)
    bpy.context.scene.collection.objects.link(made)
    made.matrix_world = rig.world_matrix(node)
    return made


def _darkest(data):
    """The least light each vertex of a mesh modelled where it stands may have."""
    if data.name.startswith("DOOR_"):
        return DARKEST_DOOR
    if data.name.startswith("CANOPY_"):
        return DARKEST_CANOPY
    if data.name != "AIRFRAME_Skin_C":
        return DARKEST
    places = np.empty(len(data.vertices) * 3)
    data.vertices.foreach_get("co", places)
    places = places.reshape(-1, 3)
    is_rim = np.zeros(len(places), bool)
    for name, side in (("Nose", 1), ("Bay", 1), ("Main", 1), ("Main", -1)):
        hole = sheet.offset_polygon(openings.well_outline(name, side), RIM_MARGIN_METERS)
        is_rim |= sheet.inside(hole, places[:, :2])
    is_rim &= places[:, 2] < shape.lower_z(*places[:, :2].T) + 2 * openings.RIM_DEPTH
    return np.where(is_rim, DARKEST_RIM, DARKEST)


def _points(node):
    """The vertices and their normals, in the world."""
    count = len(node.data.vertices)
    places, normals = np.empty(count * 3, np.float32), np.empty(count * 3, np.float32)
    node.data.vertices.foreach_get("co", places)
    node.data.vertices.foreach_get("normal", normals)
    matrix = np.array(rig.world_matrix(node))
    turned = normals.reshape(-1, 3) @ np.linalg.inv(matrix[:3, :3])
    return places.reshape(-1, 3) @ matrix[:3, :3].T + matrix[:3, 3], turned


def _edges(node):
    """The two ends of each edge, by index."""
    ends = np.empty(len(node.data.edges) * 2, np.int32)
    node.data.edges.foreach_get("vertices", ends)
    return ends.reshape(-1, 2)


def _long_edges(node):
    ends = _edges(node)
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
    # Beyond all that is seen along its edges it would only make up for others
    least, most = np.full(len(own), np.inf), np.full(len(own), -np.inf)
    np.minimum.at(least, ends.ravel(), np.repeat(halfway, 2))
    np.maximum.at(most, ends.ravel(), np.repeat(halfway, 2))
    return np.where(np.isfinite(least), np.clip(shade, least, most), shade)


def _calmed(node, shade):
    """The shade without what differs from vertex to vertex by chance."""
    ends = _edges(node)
    _, normals = _points(node)
    normals /= np.maximum(np.linalg.norm(normals, axis=1, keepdims=True), 1e-9)
    ends = ends[(normals[ends[:, 0]] * normals[ends[:, 1]]).sum(axis=1) > FLAT_COSINE]
    count = np.bincount(ends.ravel(), minlength=len(shade))
    for _ in range(CALMING_STEPS):
        total = np.bincount(ends.ravel(), shade[ends[:, ::-1]].ravel(), len(shade))
        shade = np.where(count, 0.5 * shade + 0.5 * total / np.maximum(count, 1), shade)
    return shade


def _evened_on_deck(node, shade):
    """The tail deck's shade as a blur of what lies round each vertex: between
    a few of them it would run down the deck in streaks."""
    places, normals = _points(node)
    normals /= np.maximum(np.linalg.norm(normals, axis=1, keepdims=True), 1e-9)
    on_deck = (places[:, 1] < shape.NACELLE_END_Y - 1e-3) & (np.abs(places[:, 0]) < tail.LINE[0, 0])
    return _evened(node, shade, places, normals, on_deck & (normals[:, 2] > 0.3), DECK_BLUR_METERS)


def _evened_under_wing(node, shade):
    places, normals = _points(node)
    normals /= np.maximum(np.linalg.norm(normals, axis=1, keepdims=True), 1e-9)
    is_under = (np.abs(places[:, 0]) > WING_ROOT_X) & (normals[:, 2] < -0.8)
    return _evened(node, shade, places, normals, is_under, WING_BLUR_METERS)


def _evened(node, shade, places, normals, wanted, blur_meters):
    """The shade of the vertices wanted, each the mean of those within a blur."""
    chosen = np.flatnonzero(wanted)
    places, normals, own = places[chosen], normals[chosen], shade[chosen]
    share = _areas(node)[chosen]
    evened = shade.copy()
    for part in np.array_split(np.arange(len(chosen)), len(chosen) // 500 + 1):
        away = np.linalg.norm(places[part, None] - places[None], axis=2)
        weight = np.exp(-((away / blur_meters) ** 2)) * share
        # A bank's shade stays on its own side of the brow
        weight *= np.clip(normals[part] @ normals.T, 0, 1) ** 4
        evened[chosen[part]] = weight @ own / weight.sum(axis=1)
    return evened


def _areas(node):
    """About how much skin each vertex stands for."""
    ends = _edges(node)
    places, _ = _points(node)
    squared = ((places[ends[:, 0]] - places[ends[:, 1]]) ** 2).sum(axis=1)
    return np.bincount(ends.ravel(), np.repeat(squared, 2), len(places)) + 1e-9


def _read(data):
    """The shade and the tint a mesh has already: white with none."""
    colors = data.color_attributes.get(occlusion.LAYER)
    if colors is None:
        return 1.0, 1.0
    color = np.empty(len(data.vertices) * 4, np.float32)
    colors.data.foreach_get("color", color)
    color = color.reshape(-1, 4)
    return color[:, 3], color[:, :3] / np.maximum(color[:, 3:], 1e-6)
