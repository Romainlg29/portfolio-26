"""Every door: a skin with thickness on its hinge, posed at rest."""

import numpy as np

from .. import openings, rig, shape
from . import atlas, solids
from .body import PAINT, _rim
from .solids import Shell

INSIDE = "Bay_Primer"
# name: limits, rest, group
DOORS = {
    "NoseGear": ((0, 95), 92, "gear_doors"),
    "NoseGearAft": ((0, 95), 92, "gear_doors"),
    "MainGear": ((0, 105), 102, "gear_doors"),
    "MainGearIn": ((0, 133), 130, "gear_doors"),
    "Bay": ((0, 105), 0, "bay"),
}


def door_shell(skins, region, height, upper, thickness=openings.DOOR_THICKNESS):
    """A panel cut from a skin: beveled edges, walls and a flat back."""
    shell = Shell()
    solids.add_skin(shell, region, height, upper)
    for points, _, closed in skins.runs(region):
        _rim(shell, skins, points, height, upper, thickness, closed)
    into = -thickness if upper else thickness
    back = lambda x, y: height(x, y) + into  # noqa: E731
    solids.add_skin(shell, region, back, not upper, 1)
    return shell


def _opening_axis(hinge, door_middle, down):
    """The hinge's X, about which a positive angle swings the door out."""
    along = solids.unit((hinge[1] - hinge[0])[None])[0]
    swing = np.cross(along, door_middle - hinge[0])
    return along if (swing[2] < 0) == down else -along


def _hang(skins, name, letter, sheet, height, upper, limits, rest, group, parent, control_name=None):
    region = sheet.region(f"{name}_{letter}" if name != "Gun" else "Gun")
    hinge = openings.door_hinge(name, 1 if letter == "R" else -1)
    x, y = region.points.mean(0)
    middle = np.array([x, y, float(height(x, y))])
    axis = _opening_axis(hinge, middle, down=not upper)
    control = rig.control(
        control_name or f"Door_{name}_{letter}", hinge[0], axis, limits, group, "open", parent=parent, rest=rest
    )
    # A skin this steep shows the back over the top: thinner there, and painted
    steep = name == "Ladder"
    shell = door_shell(skins, region, height, upper, 0.006 if steep else openings.DOOR_THICKNESS)
    shell.object(f"DOOR_{name}_{letter}", [PAINT, PAINT if steep else INSIDE], control)
    rig.pose(control, rest)
    return control


def build_doors(skins, forward, centre):
    """The gear's, the bay's, the gun's and the ladder's doors."""
    for name, (limits, rest, group) in DOORS.items():
        parent = centre if name.startswith("MainGear") else forward
        for letter in ("L", "R"):
            _hang(skins, name, letter, skins.lower, shape.lower_z, False, limits, rest, group, parent)
    _hang(skins, "Gun", "R", skins.upper, shape.nacelle_deck_z, True, (0, 115), 0, "gun", forward, "Gun_Door_R")
    _hang(skins, "Ladder", "L", skins.lower, shape.lower_z, False, (0, 100), 0, "ladder", forward)
    # Painted, not primed: on a side this steep the gap shows the pocket's wall
    pocket = skins.lower.region("Ladder_L")
    _build_well("AIRFRAME_LadderWell_L", pocket, shape.lower_z, False, 0.09, forward, PAINT)


def build_airbrakes(skins, wings):
    """A panel on each wing's back, over a shallow primed well."""
    for brake in skins.airbrakes:
        letter = "R" if brake.side > 0 else "L"
        region = skins.upper.region(brake.key)
        hinge = np.column_stack([brake.hinge, shape.nacelle_deck_z(*brake.hinge.T)])
        x, y = region.points.mean(0)
        axis = _opening_axis(hinge, np.array([x, y, 0.0]), down=False)
        control = rig.control(
            f"Airbrake_Wing_{letter}", hinge[0], axis, (0, 60), "airbrake", "open", parent=wings[brake.side]
        )
        shell = door_shell(skins, region, shape.nacelle_deck_z, True)
        shell.object(f"CS_Airbrake_Wing_{letter}", [PAINT, INSIDE], control)
        depth = openings.AIRBRAKE["depth"]
        _build_well(f"AIRFRAME_AirbrakeWell_{letter}", region, shape.nacelle_deck_z, True, depth, wings[brake.side])


def _build_well(name, region, height, upper, depth, parent, material=INSIDE):
    """A shallow pocket behind a panel: its floor, and walls up to the rim."""
    shell = Shell()
    into = -1 if upper else 1

    def floor(x, y):
        deep = height(x, y) + into * depth
        return np.maximum(deep, shape.lower_z(x, y) + 0.03) if upper else deep

    solids.add_skin(shell, region, floor, upper)
    chain = region.points[region.boundary()[0]]
    ring = np.column_stack([chain, np.zeros(len(chain))])
    out, _ = solids.outward(ring, True)
    # Behind the skin's own rim, and over it by a little
    wide = ring + out * 0.012
    low, high, edge = wide.copy(), wide.copy(), ring.copy()
    low[:, 2] = edge[:, 2] = floor(*chain.T)
    high[:, 2] = height(*wide[:, :2].T) + into * 0.012
    uvs = atlas.uv(*chain.T, upper)[None].repeat(2, 0)
    solids.strip(shell, np.array([low, high]), np.array([-out, -out]), uvs, True)
    facing = np.repeat(-into * solids.UP[None], len(chain), 0)
    solids.strip(shell, np.array([edge, low]), np.array([facing, facing]), uvs, True)
    shell.object(name, [material], parent)
