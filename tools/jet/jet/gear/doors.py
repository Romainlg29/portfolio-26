"""What is on the inside of the doors: pressed frames, hinges, latches, jacks.

The airframe makes each door's skin and nodes. Without them, as when this
module is run alone, stand-ins with the same names take their place.
"""

from itertools import pairwise

import bpy
import numpy as np
from mathutils import Matrix, Vector

from .. import openings, rig
from . import bay_fittings, kit, links, panels, parts
from .liner import PRIMER, skin_z

# name: limits, rest, group
CONTROLS = {
    "NoseGear": ((0, 95), 92, "gear_doors"),
    "NoseGearAft": ((0, 95), 92, "gear_doors"),
    "MainGear": ((0, 105), 102, "gear_doors"),
    "MainGearIn": ((0, 133), 130, "gear_doors"),
    "Bay": ((0, 105), 0, "bay"),
}
HAS_SPLIT_ON_CENTRE = {"NoseGear", "NoseGearAft", "Bay"}
RAIL_HEIGHT = {"NoseGear": 0.020, "NoseGearAft": 0.016, "MainGear": 0.017, "MainGearIn": 0.026, "Bay": 0.030}
RIB_PITCH = {"NoseGear": 0.19, "NoseGearAft": 0.20, "MainGear": 0.26, "MainGearIn": 0.26, "Bay": 0.36}

# The panels between the rails, duller than their worn edges
BACK_TONE = 0.68
# Coarse levels cut the skin's curves short by up to this
PANEL_ERROR = 0.06

# Each jack: where along the door, the lug's reach from the hinge along the
# door and its height off it, and the well's end as (x, z)
JACKS = {
    "NoseGear": (((6.03,), 0.050, 0.060, (0.246, -0.388)),),
    "NoseGearAft": (((5.58,), 0.050, 0.060, (0.262, -0.390)), ((4.47,), 0.050, 0.060, (0.305, -0.450))),
    "MainGear": (((-1.36, -2.86), 0.030, 0.120, (1.700, -0.030)),),
    "MainGearIn": (((-1.36, -2.86), 0.030, 0.100, (1.166, -0.400)),),
    "Bay": (((3.27, 1.10, -0.73, -1.93), 0.050, 0.078, (0.424, -0.560)),),
}
# The bay's hinge arms, between its jacks. Their outline: metres from the hinge
# across the door, and off its back
ARM_STATIONS = (2.95, 2.18, 1.42, 0.55, -0.24, -1.32, -2.30)
ARM_OUTLINE = ((0.012, -0.004), (0.27, -0.004), (0.27, 0.033), (0.11, 0.038), (0.050, 0.060), (0.014, 0.052))
ARM_HOLES = ((0.062, 0.030, 0.012), (0.105, 0.019, 0.009), (0.150, 0.018, 0.008))
ARM_THICKNESS, ARM_TONE = 0.013, 0.62
# The tyre swings past the outer door here with no room for a hinge barrel
TYRE_PASSES = (-1.62, -0.40)
OPEN_DEGREES = {"Bay": 100}


def build(forward, centre, detail):
    level = parts.Level(detail)
    for name in CONTROLS:
        for side, letter in ((1, "R"), (-1, "L")):
            parent = centre if name.startswith("MainGear") else forward
            _door(name, side, letter, parent, level)


def control(name, side, letter, parent):
    """The door's node, made here when the airframe has not."""
    found = bpy.data.objects.get(f"CTRL_Door_{name}_{letter}")
    if found:
        return found
    limits, rest, group = CONTROLS[name]
    hinge = openings.door_hinge(name, side)
    axis = (hinge[1] - hinge[0]) * side
    made = rig.control(f"Door_{name}_{letter}", hinge[0], axis, limits, group, "open", parent, rest=rest)
    rig.pose(made, rest)
    return made


class Leaf:
    """A door's back as a surface: points on it, and off it along its normal."""

    def __init__(self, name, side, panel=None):
        """`panel` is the back the airframe has made for it, as a tree."""
        hinge = openings.door_hinge(name, side)
        self.panel = panel
        self.side = side
        self.front, self.aft = hinge[0], hinge[1]
        self.free_x = 0.0 if name in HAS_SPLIT_ON_CENTRE else openings.MAIN_WELL["split"] * side

    def hinge_x(self, y):
        t = (y - self.front[1]) / (self.aft[1] - self.front[1])
        return self.front[0] + (self.aft[0] - self.front[0]) * t

    def x(self, share, y):
        """From the hinge (0) to the free edge (1)."""
        return self.hinge_x(y) * (1 - share) + self.free_x * share

    def back(self, x, y):
        z = float(skin_z(x, y)) + openings.DOOR_THICKNESS
        if self.panel:
            hit = self.panel.ray_cast(Vector((x, y, z + PANEL_ERROR)), Vector((0, 0, -1)), 2 * PANEL_ERROR)[0]
            z = hit.z if hit else z
        return np.array([x, y, z])

    def normal(self, x, y, step=0.004):
        dx = (skin_z(x + step, y) - skin_z(x - step, y)) / (2 * step)
        dy = (skin_z(x, y + step) - skin_z(x, y - step)) / (2 * step)
        return kit._unit(np.array([-float(dx), -float(dy), 1.0]))

    def rail(self, points, width, height, material=PRIMER):
        """A hat section pressed onto the back along points in plan."""
        points = np.asarray(points, float)
        tangents = kit._unit(np.gradient(points, axis=0))
        rings = []
        for (x, y), (tx, ty) in zip(points, tangents):
            normal = self.normal(x, y)
            forward = np.array([tx, ty, 0.0])
            forward = kit._unit(forward - normal * (forward @ normal))
            across = np.cross(normal, forward)
            base = self.back(x, y) - normal * 0.002
            section = ((-0.5, 0), (-0.36, 1), (0.36, 1), (0.5, 0))
            rings.append([base + across * width * a + normal * (height + 0.002) * b for a, b in section])
        return kit.loft(rings, material, crease_degrees=30)


    def pan(self, shares, ys):
        """A stand-in for the back, when the airframe is not there."""
        rows = [[self.back(x, y) for x in (self.x(share, y) for share in shares)] for y in ys]
        count = len(shares)
        faces = [(k, k + 1, k + count + 1, k + count) for row in range(len(ys) - 1) for k in range(row * count, (row + 1) * count - 1)]
        made = kit.solid(np.array(rows).reshape(-1, 3), faces, PRIMER)
        return made if made.normals[:, 2].mean() > 0 else kit.turned_in(made)


def _door(name, side, letter, parent, level):
    node = control(name, side, letter, parent)
    hinge = node.parent
    back = panels.take(name, letter, node)
    leaf = Leaf(name, side, panels.surface(back) if back else None)
    made = [back.tinted(BACK_TONE)] if back else []
    made += _structure(name, leaf, level)
    lugs = []
    if level.fair:
        for ys, reach, height, anchor in JACKS[name]:
            for y in ys:
                lug, geometry = _lug(leaf, y, reach, height, level)
                made.append(geometry)
                lugs.append((y, lug, anchor))
    inside = kit.place(f"DOOR_{name}Inside_{letter}", kit.join(made), None)
    # Modelled shut, whatever the node's pose is now
    inside.parent = node
    inside.matrix_basis = rig.world_matrix(hinge).inverted()
    for index, (y, lug, anchor) in enumerate(lugs, 1):
        _jack(name, letter, side, index, node, parent, y, lug, anchor, level)


def _structure(name, leaf, level):
    height, pitch = RAIL_HEIGHT[name], RIB_PITCH[name]
    margin = 0.032
    front, aft = leaf.front[1] - margin, leaf.aft[1] + margin
    count = max(round((front - aft) / pitch), 2)
    ys = np.linspace(front, aft, count + 1)
    hinge_share, free_share = 0.09, 0.87
    if name in ("NoseGear", "NoseGearAft"):
        hinge_share, free_share = 0.13, 0.82
    made = []
    for share, width in ((hinge_share, 0.034), (free_share, 0.030)):
        line = np.linspace(front, aft, (6, 6, 2)[level.detail])
        made.append(leaf.rail([(leaf.x(share, y), y) for y in line], width, height))
    shares = np.linspace(hinge_share + 0.05, free_share - 0.04, (3, 3, 2)[level.detail])
    for index, y in enumerate(ys if level.fair else ys[:: len(ys) - 1]):
        width = 0.034 if index in (0, len(ys) - 1) else 0.024
        made.append(leaf.rail([(leaf.x(share, y), y) for share in shares], width, height * 0.92))
    if not leaf.panel:
        made.append(leaf.pan((hinge_share, (hinge_share + free_share) / 2, free_share), ys))
    if not level.fair:
        return made
    for low, high in pairwise(ys):
        # A shallow bead stiffens each bay between the ribs
        middle = (low + high) / 2
        made.append(leaf.rail([(leaf.x(share, middle), middle) for share in (0.30, 0.66)], 0.016, 0.0095))
    if name == "Bay":
        made += bay_fittings.door(leaf, level, ys, ARM_STATIONS)
        made += [_hinge_arm(leaf, y, level) for y in ARM_STATIONS]
    if not level.fine:
        return made + _latches(leaf, ys, height, level)
    for share in (hinge_share, free_share):
        points = [(leaf.x(share, y), y) for y in np.arange(front - 0.02, aft, -0.21)]
        heads = [leaf.back(x, y) + leaf.normal(x, y) * height for x, y in points]
        made.append(kit.dome(heads, [leaf.normal(x, y) for x, y in points], 0.0036, PRIMER))
    made += _knuckles(name, leaf, ys) + _latches(leaf, ys, height, level)
    return made


def _knuckles(name, leaf, ys):
    """Hinge barrels on the hinge line, one at each rib."""
    along = kit._unit(leaf.aft - leaf.front)
    made = []
    for y in (ys[:-1] + ys[1:]) / 2:
        if name == "MainGear" and TYRE_PASSES[0] < y < TYRE_PASSES[1]:
            continue
        x = leaf.hinge_x(y)
        at = np.array([x, y, float(skin_z(x, y)) + 0.030]) - (leaf.side * 0.017 * np.sign(abs(x) - abs(leaf.free_x)), 0, 0)
        made.append(kit.lathe([(-0.035, 0), (-0.035, 0.009), (0.035, 0.009), (0.035, 0)], "Metal_Steel", 5).at(kit.along(at, along)))
    return made


def _hinge_arm(leaf, y, level):
    """A plate on edge from the hinge out over the door: what carries it."""
    x = leaf.hinge_x(y)
    inward = np.sign(leaf.free_x - x)
    foot = leaf.back(x + inward * 0.14, y)
    normal = leaf.normal(x + inward * 0.14, y)
    across = kit._unit(np.cross(normal, (0, 1, 0)))
    across *= inward * np.sign(across[0])
    turn = np.identity(4)
    turn[:3, 0], turn[:3, 1], turn[:3, 2], turn[:3, 3] = across, normal, (0, 1, 0), foot - across * 0.14
    holes = [kit.circle(radius, 7, (out, up)) for out, up, radius in ARM_HOLES] if level.fine else []
    return kit.prism(ARM_OUTLINE, ARM_THICKNESS, PRIMER, holes, bevel=0).at(turn).tinted(ARM_TONE)


def _latches(leaf, ys, height, level):
    """Rollers near the free edge for the latches to pull on."""
    # A finish of their own would be a draw call for each door
    finish = "Metal_Chrome" if level.fine else PRIMER
    made = []
    for y in ys[1:-1][:: max(len(ys) // 3, 1)]:
        x = leaf.x(0.90, y)
        normal = leaf.normal(x, y)
        at = leaf.back(x, y) + normal * (height + 0.008)
        made.append(kit.box((0.018, 0.034, height + 0.016), "Metal_Steel", 0).at(kit.along(leaf.back(x, y) + normal * (height + 0.014) / 2, normal, (1, 0, 0))))
        made.append(kit.lathe([(-0.022, 0), (-0.022, 0.006), (0.022, 0.006), (0.022, 0)], finish, 6).at(kit.along(at, (0, 1, 0))))
    return made


def _lug(leaf, y, reach, height, level):
    """A bracket on the door for a jack's rod. Returns the pin's place too."""
    x_hinge = leaf.hinge_x(y)
    inward = np.sign(leaf.free_x - x_hinge)
    x = x_hinge + inward * reach * 0.8
    base, normal = leaf.back(x, y), leaf.normal(x, y)
    pin = base + normal * (height - openings.DOOR_THICKNESS)
    tall = height - openings.DOOR_THICKNESS
    # The foot reaches away from the hinge, clear of the opening's rim
    cheek = [(-0.012, 0), (0.056, 0), (0.012, tall + 0.010), (-0.012, tall + 0.010)]
    cheek = kit.rounded(cheek, 0.009, 1 if level.fine else 0, closed=True)
    across = kit._unit(np.cross(normal, (0, 1, 0))) * -inward
    made = []
    cheeks = ((-0.0125, 0.005), (0.0125, 0.005)) if level.fine else ((0, 0.018),)
    for offset, thickness in cheeks:
        turn = np.identity(4)
        turn[:3, 0], turn[:3, 1], turn[:3, 2] = across, normal, np.cross(across, normal)
        turn[:3, 3] = base + np.array((0, offset, 0))
        made.append(kit.prism(cheek, thickness, "Metal_Steel", bevel=0).at(turn))
    if level.fine:
        made.append(kit.box((0.068, 0.045, 0.006), "Metal_Steel", 0).at(kit.along(base + normal * 0.002 + across * 0.022, normal, across)))
    return pin, kit.join(made)


def _jack(name, letter, side, index, node, parent, y, pin, anchor, level):
    hinge = rig.world_matrix(node.parent)
    x, z = anchor
    anchor = Vector((x * side, y, z))
    shut = Vector(pin)
    opened = OPEN_DEGREES.get(name, CONTROLS[name][1])
    turn = hinge @ Matrix.Rotation(np.radians(opened), 4, "X") @ hinge.inverted()
    short, long = sorted(((shut - anchor).length, ((turn @ shut) - anchor).length))
    now = rig.world_matrix(node) @ hinge.inverted() @ shut
    title = f"Door_{name}_{letter}_{index:02d}"
    barrel, rod = links.jack(title, parent, anchor, node, now, (0, 1, 0))
    body = short * 0.76
    reach = min(long - body + 0.02, short * 0.95)
    halves = parts.slim_jack(body, reach, 0.0125, level)
    for node_, shape, half in ((barrel, halves[0], ""), (rod, halves[1], "Rod")):
        kit.place(f"BAY_Actuator{half}_{name}_{letter}_{index:02d}", shape.at(rig.world_matrix(node_)), node_)
