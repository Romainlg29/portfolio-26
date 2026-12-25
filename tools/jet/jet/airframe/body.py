"""The skin that never moves, the radome, and the control surfaces' solids."""

import numpy as np

from .. import openings, rig, shape
from . import atlas, lips, solids, tail_deck
from .solids import Shell

PAINT = "Airframe_RAM_Grey"
# How much further out than its nose a surface's cove lies
COVE_CLEARANCE = 0.010
# Deep enough that nothing is seen past a fixed joint's walls
JOINT_DEPTH = 0.03
# A seam's gap ends on the frame behind it
GAP_DEPTH, GAP_FLOOR = 0.012, 0.010
DEPTHS = {"rim": openings.RIM_DEPTH, "sill": openings.RIM_DEPTH, "joint": JOINT_DEPTH, "gap": GAP_DEPTH}
LEDGE_BELOW = 0.012


def mid_height(x, y):
    return 0.5 * (shape.nacelle_deck_z(x, y) + shape.lower_z(x, y))


def _just(height, lift):
    return lambda x, y: height(x, y) + lift


def build_body(skins, parent):
    """The whole fixed skin as one mesh: nothing in it ever moves apart."""
    shell = Shell()
    upper, lower = skins.upper.region(""), skins.lower.region("")
    ahead = upper.select(lambda at: at[:, 1] > shape.NACELLE_END_Y)
    aft = upper.select(lambda at: at[:, 1] <= shape.NACELLE_END_Y)
    solids.add_skin(shell, ahead, shape.nacelle_deck_z, True)
    tail_deck.add(shell, aft, skins.detail)
    solids.add_skin(shell, lower, shape.lower_z, False)
    for points, label, closed in skins.runs(upper):
        _close_upper(shell, skins, points, label, closed)
    _add_gap_floors(shell, skins.upper, _just(shape.nacelle_deck_z, -GAP_FLOOR), True)
    _add_gap_floors(shell, skins.lower, _just(shape.lower_z, GAP_FLOOR), False)
    mouths = []
    for points, label, closed in skins.runs(lower):
        if label in ("rim", "joint", "gap"):
            _rim(shell, skins, points, shape.lower_z, False, DEPTHS[label], closed)
        elif label == "mouth":
            mouths.append(points)
    for points in mouths:
        lips.add_lip(shell, points, skins)
    lips.add_nacelle_ends(shell, ahead, aft, skins)
    return shell.object("AIRFRAME_Skin_C", [PAINT], parent)


def _add_gap_floors(shell, cut, height, upper):
    for name in cut.parts:
        if name.startswith("Gap_"):
            solids.add_skin(shell, cut.region(name), height, upper)


def _close_upper(shell, skins, points, label, closed):
    steps = skins.density.round_steps
    if label == "outline":
        solids.add_outline(shell, _flat(points), shape.upper_z, shape.outline_lower_z, max(steps // 3, 1), closed)
    elif label in ("rim", "joint", "gap", "sill"):
        depth = DEPTHS[label]
        foot = _rim(shell, skins, points, shape.nacelle_deck_z, True, depth, closed)
        if label == "sill":
            _add_ledge(shell, foot + solids.UP * (depth - LEDGE_BELOW))
    else:
        bulge = -1 if label.endswith(":hinge") else 0
        # A cove is hollow and in the dark: fewer steps than the nose in it
        solids.add_web(
            shell, _flat(points), shape.nacelle_deck_z, shape.lower_z, bulge, max(steps - 2, 3), COVE_CLEARANCE
        )


def _add_ledge(shell, foot, width=0.045):
    """The shelf the canopy's seal lies on: no light comes in under the frame."""
    out, _ = solids.outward(foot, True)
    rings = np.array([foot, foot + out * width])
    uvs = np.array([atlas.uv(r[:, 0], r[:, 1], True) for r in rings])
    solids.strip(shell, rings, np.repeat(solids.UP[None], len(foot), 0)[None].repeat(2, 0), uvs, True)


def _rim(shell, skins, points, height, upper, depth, closed, material=0):
    placed = solids.height_position(height)(points[:, 0], points[:, 1])
    normals = solids.height_normals(height, points) * (1 if upper else -1)
    steps = skins.density.bevel_steps
    return solids.add_rim(shell, placed, normals, skins.bevel, depth, upper, closed, steps, material)


def _flat(points):
    return np.column_stack([points, np.zeros(len(points))])


def build_radome(skins, parent):
    """The nose ahead of the radar, one piece."""
    shell = Shell()
    upper, lower = skins.upper.region("Radome"), skins.lower.region("Radome")
    solids.add_skin(shell, upper, shape.nacelle_deck_z, True)
    solids.add_skin(shell, lower, shape.lower_z, False)
    for points, label, closed in skins.runs(upper):
        _close_upper(shell, skins, points, label, closed)
    for points, label, closed in skins.runs(lower):
        if label == "joint":
            _rim(shell, skins, points, shape.lower_z, False, JOINT_DEPTH, closed)
    node = shell.object("AIRFRAME_Radome_C", [PAINT], parent)
    node["hide_to_reveal"] = "SNS_Radar_Array_C"
    return node


def surface_shell(skins, surface, upper_height, lower_height, nose):
    """A control surface as a closed solid between two heights."""
    shell = Shell()
    upper, lower = skins.upper.region(surface.key), skins.lower.region(surface.key)
    solids.add_skin(shell, upper, upper_height, True)
    solids.add_skin(shell, lower, lower_height, False)
    steps = skins.density.round_steps
    for points, label, closed in skins.runs(upper):
        if label == "outline":
            solids.add_outline(shell, _flat(points), upper_height, lower_height, max(steps // 3, 1), closed)
        else:
            bulge = 1 if nose and label.endswith(":hinge") else 0
            solids.add_web(shell, _flat(points), upper_height, lower_height, bulge, steps)
    return shell


LIMITS = {
    "Elevon_Inner": ((-30, 30), "elevons", "trailing_edge_down"),
    "Elevon_Outer": ((-30, 30), "elevons", "trailing_edge_down"),
    "LEFlap_Inner": ((-3, 25), "le_flaps", "leading_edge_down"),
    "LEFlap_Outer": ((-3, 25), "le_flaps", "leading_edge_down"),
}


def _hinge_line(surface, height):
    ends = surface.hinge
    return np.column_stack([ends, height(ends[:, 0], ends[:, 1])])


def _axis(hinge, turns_down_aft):
    """The hinge's X, so that a positive angle takes what lies aft of it down
    (or, for a leading edge, what lies ahead of it down)."""
    along = hinge[1] - hinge[0]
    # About +X a point ahead goes up and one aft goes down
    toward_right = along[0] > 0
    return along if toward_right == turns_down_aft else -along


def build_surfaces(skins, wings):
    """Elevons, leading-edge flaps and split drag rudders."""
    for surface in skins.surfaces:
        parent = wings[surface.side]
        if surface.name == "DragRudder":
            _build_drag_rudder(skins, surface, parent)
            continue
        limits, group, positive = LIMITS[surface.name]
        hinge = _hinge_line(surface, mid_height)
        axis = _axis(hinge, positive == "trailing_edge_down")
        origin = hinge[0]
        control = rig.control(surface.key, origin, axis, limits, group, positive, parent=parent)
        shell = surface_shell(skins, surface, shape.nacelle_deck_z, shape.lower_z, nose=True)
        shell.object(f"CS_{surface.key}", [PAINT], control)


SPLIT = 0.0015


def _build_drag_rudder(skins, surface, parent):
    letter = "R" if surface.side > 0 else "L"
    halves = (
        ("Upper", shape.nacelle_deck_z, _just(mid_height, SPLIT), shape.nacelle_deck_z, False),
        ("Lower", _just(mid_height, -SPLIT), shape.lower_z, shape.lower_z, True),
    )
    for half, top, bottom, skin, goes_down in halves:
        hinge = _hinge_line(surface, skin)
        axis = _axis(hinge, goes_down)
        control = rig.control(
            f"DragRudder_{half}_{letter}", hinge[0], axis, (0, 50), "drag_rudders", "open", parent=parent
        )
        shell = surface_shell(skins, surface, top, bottom, nose=False)
        shell.object(f"CS_DragRudder_{half}_{letter}", [PAINT], control)
