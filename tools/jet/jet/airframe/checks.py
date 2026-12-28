"""Whether every moving part goes the way its `positive` says, on both sides."""

import bpy
import numpy as np

from .. import openings, rig, shape
from . import drawing, markings, panels, sheet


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


def doors_in_skin():
    """How deep each door goes into the skin beside its opening as it swings:
    metres, for those past a millimetre."""
    found = []
    for name, side, height, sign in _doors():
        letter = "R" if side > 0 else "L"
        control = bpy.data.objects["CTRL_Gun_Door_R" if name == "Gun" else f"CTRL_{name}_{letter}"]
        well = {"NoseGear": "Nose", "NoseGearAft": "Nose", "MainGear": "Main", "MainGearIn": "Main"}
        short = {"Gun": "Gun", "Airbrake_Wing": "Airbrake"}.get(name, name.removeprefix("Door_"))
        hole = openings.well_outline(well.get(short, short), side)
        hole = sheet.offset_polygon(hole, 0.006)
        deepest = 0.0
        for share in np.linspace(0.1, 1, 10):
            rig.pose(control, share * control["max"])
            for mesh in _meshes_under(control):
                if not mesh.name.startswith(("DOOR_", "CS_")):
                    continue
                x, y, z = world_points(mesh).T
                beside = ~sheet.inside(hole, np.column_stack([x, y])) & shape.inside_outline(x, y)
                inside = np.where(beside, (height(x, y) - z) * sign, -1)
                deepest = max(deepest, float(inside[np.abs(inside) < 0.2].max(initial=0)))
        rig.pose(control, control["rest"])
        if deepest > 1e-3:
            found.append((control.name, round(deepest, 4)))
    return found


def _doors():
    for side in (1, -1):
        for name in ("NoseGear", "NoseGearAft", "MainGear", "MainGearIn", "Bay"):
            yield f"Door_{name}", side, shape.lower_z, -1
        yield "Airbrake_Wing", side, shape.nacelle_deck_z, 1
    yield "Gun", 1, shape.nacelle_deck_z, 1


# A part's way of saying positive, and which way its far edge must go then
DOWN = ("trailing_edge_down", "leading_edge_down", "tilt_down")


def _goes_up(name, positive):
    if positive in DOWN:
        return False
    return any(word in name for word in ("Canopy", "Airbrake", "Gun", "Upper"))


def crossed_covers():
    """The flush windows and antennas that lie across a door, a moving part or a
    real gap: each hangs from one part of the skin."""
    from . import fittings

    covers = [
        (name, upper, outline * 1.10 + (x, y))
        for name, x, y, upper, _, _, outline in (*fittings._windows(), *fittings._antennas())
    ]
    covers += [
        (f"aerial at {outline.mean(0).round(2)}", upper, outline)
        for upper in (True, False)
        for outline in markings.aerials(upper)
    ]
    found = []
    for name, upper, outline in covers:
        # The centre line is only where the two halves of the drawing meet
        gaps = [cut for cut in panels.cuts(upper) if np.abs(cut[:, 0]).max() > 0]
        edge = drawing.dense(np.vstack([outline, outline[:1]]), 0.01)
        for gap in (*gaps, *(panels.mirrored(gap) for gap in gaps)):
            line = drawing.dense(gap, 0.005)
            if sheet.inside(outline, line).any() or np.linalg.norm(edge[:, None] - line, axis=-1).min() < 0.01:
                found.append(name)
                break
    return found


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
