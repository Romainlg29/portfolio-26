"""Whether every moving part goes the way its `positive` says, on both sides."""

import bpy
import numpy as np

from .. import rig


def world_points(node):
    """A mesh's vertices where they stand now."""
    matrix = np.array(rig.world_matrix(node))
    points = np.empty(len(node.data.vertices) * 3, np.float32)
    node.data.vertices.foreach_get("co", points)
    return points.reshape(-1, 3) @ matrix[:3, :3].T + matrix[:3, 3]


def _meshes_under(node):
    return [each for each in node.children_recursive if each.type == "MESH"]


def _travel(control):
    """Where the point farthest from the hinge goes over the first ten degrees."""
    mesh = max(_meshes_under(control), key=lambda each: len(each.data.vertices))
    rig.pose(control, 0)
    before = world_points(mesh)
    matrix = np.array(rig.world_matrix(control))
    offset = before - matrix[:3, 3]
    away = offset - np.outer(offset @ matrix[:3, 0], matrix[:3, 0])
    farthest = np.argmax(np.linalg.norm(away, axis=1))
    rig.pose(control, 10)
    after = world_points(mesh)
    rig.pose(control, control["rest"])
    return after[farthest] - before[farthest]


# A part's way of saying positive, and which way its far edge must go then
DOWN = ("trailing_edge_down", "leading_edge_down", "tilt_down")


def _goes_up(name, positive):
    if positive in DOWN:
        return False
    return any(word in name for word in ("Canopy", "Airbrake", "Gun", "Upper"))


def wrong_senses():
    """The controls that move the wrong way: none, if the rig is right."""
    wrong = []
    for node in bpy.data.objects:
        if not node.name.startswith("CTRL_") or not _meshes_under(node):
            continue
        # The array is a flat disc about its own hinge: no edge tells its sense
        if "Radar" in node.name or node["positive"] not in (*DOWN, "open"):
            continue
        rise = _travel(node)[2]
        if (rise > 0) != _goes_up(node.name, node["positive"]):
            wrong.append((node.name, node["positive"], round(float(rise), 4)))
    return wrong
