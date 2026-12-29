"""The weapon bay: its lining, six launchers and what they hang from."""

import numpy as np

from .. import openings, rig
from . import bay_fittings, bay_walls, kit, liner, parts
from .liner import FRAME, Well, skin_z

BAY = openings.WEAPON_BAY
HALF_WIDTH = BAY["half_width"] + 0.012
FRONT_Y, AFT_Y = BAY["front"] + 0.095, BAY["aft"] - 0.095
STORE_KINDS = "aam_long_range,aam_short_range,gbu_small"
# Each hardpoint: a store's lugs hang from here
HARDPOINTS = {
    1: (0.31, 1.95, -0.34), 2: (0.0, 2.05, -0.52), 3: (-0.31, 1.95, -0.34),
    4: (0.31, -1.05, -0.34), 5: (0.0, -0.95, -0.52), 6: (-0.31, -1.05, -0.34),
}
ARM_TOP_Z = -0.08
RAIL_LENGTH = 1.30


def build(forward, detail):
    level = parts.Level(detail)
    kit.place("BAY_Interior_C", _lining(level), forward)
    if level.fair:
        kit.place("BAY_Piping_C", _piping(level), forward)
    rails = {}
    for index, point in HARDPOINTS.items():
        rig.empty(f"HINGE_Bay_Arm_C_{index:02d}", forward, matrix=rig.frame((*point[:2], ARM_TOP_Z), (0, 0, -1), (0, 1, 0)))
        node = rig.empty(
            f"HP_Bay_C_{index:02d}", forward, point,
            {"hp_id": f"bay_{index:02d}", "hp_kind": "bay", "has_pylon": False, "pylon_object": "",
             "loaded_store": "", "store_kinds": STORE_KINDS},
        )
        drop = BAY["roof_z"] - point[2]
        if drop not in rails:
            rails[drop] = _launcher(drop, level)
        kit.place(f"BAY_Rail_C_{index:02d}", rails[drop].moved(*point), node)


def _lining(level):
    roof = BAY["roof_z"]
    outline = np.array([(HALF_WIDTH, FRONT_Y), (HALF_WIDTH, AFT_Y), (-HALF_WIDTH, AFT_Y), (-HALF_WIDTH, FRONT_Y)])
    well = Well(outline, openings.well_outline("Bay"), roof, level, 0.025)
    well.shell()
    stations = np.linspace(FRONT_Y - 0.24, AFT_Y + 0.24, 15)[:: 1 if level.fair else 7]
    for y in stations:
        foot = float(skin_z(HALF_WIDTH, y)) + 0.055
        # Deep under the roof, shallow down the walls beside the stores
        line = [(HALF_WIDTH, roof), (-HALF_WIDTH, roof)]
        well.add(liner.frame(line, 0.042, level, 0.026, 0.085, FRAME).at(liner.across(y)))
        for side in (-1, 1) if level.fair else ():
            wall = [(side * HALF_WIDTH, foot), (side * HALF_WIDTH, roof)][:: side]
            well.add(liner.frame(wall, 0.016, level, 0.026, 0, FRAME).at(liner.across(y)))
            well.add(liner.rivet_line((side * HALF_WIDTH, y + 0.018, foot), (side * HALF_WIDTH, y + 0.018, roof - 0.04), (-side, 0, 0), level, 0.09))
    for side in (-1, 1):
        for z in (-0.34, -0.60):
            well.add(liner.stringer((side * HALF_WIDTH, FRONT_Y - 0.03, z), (side * HALF_WIDTH, AFT_Y + 0.03, z), (-side, 0, 0), level, 0.018, 0.013))
        # Keel beams carry the launchers
        keel = kit.box((0.055, FRONT_Y - AFT_Y - 0.06, 0.055), FRAME, 0.005 if level.fair else 0)
        well.add(keel.moved(side * 0.155, (FRONT_Y + AFT_Y) / 2, roof - 0.030))
    if level.fair:
        _ends(well, level)
        _equipment(well, level)
        well.add(*bay_walls.boxes(level))
        well.add(*bay_fittings.walls(level), *bay_fittings.lamps(level))
    return well.mesh()


def _ends(well, level):
    roof = well.roof_z
    for y, into in ((FRONT_Y, -1), (AFT_Y, 1)):
        low = float(skin_z(0, y)) + 0.06
        for x in (-0.30, -0.10, 0.10, 0.30):
            well.add(liner.stringer((x, y, low), (x, y, roof - 0.02), (0, into, 0), level, 0.02, 0.022))
        well.add(liner.stringer((-0.43, y, -0.46), (0.43, y, -0.46), (0, into, 0), level, 0.02, 0.016))
        well.add(liner.crate((0.20, y + into * 0.035, -0.30), (0.17, 0.16, 0.06), (0, into, 0), level, (1, 0, 0), plugs=3))
        well.add(liner.manifold((-0.20, y + into * 0.030, -0.30), (0.18, 0.08, 0.05), (0, into, 0), level, (1, 0, 0)))


def _equipment(well, level):
    roof = well.roof_z
    for x, y, length in ((0.30, 0.62, 0.24), (-0.30, 0.52, 0.20), (0.0, 0.52, 0.26), (0.30, -2.19, 0.20), (0.0, 3.36, 0.22)):
        well.add(liner.crate((x, y, roof - 0.045), (length, 0.15, 0.075), (0, 0, -1), level, plugs=3))
    for side in (-1, 1):
        well.add(liner.manifold((side * 0.30, 0.28, roof - 0.045), (0.18, 0.09, 0.05), (0, 0, -1), level))
        well.add(liner.bottle((side * 0.30, 3.45, roof - 0.075), (0, 1, 0), 0.30, 0.045, level, foot=(0, 0, 1)))


def _piping(level):
    """Lines along both upper corners and the walls, and the drops to the launchers."""
    roof = BAY["roof_z"]
    made = bay_walls.lines(level)
    for side in (-1, 1):
        for index in range(5 if level.fine else 2):
            x = side * (HALF_WIDTH - 0.028 - 0.017 * (index % 3))
            z = roof - 0.062 - 0.019 * (index // 3) - 0.005 * index
            points = [(x, FRONT_Y - 0.05, z - 0.16), (x, FRONT_Y - 0.05, z), (x, 0.4, z), (x, AFT_Y + 0.05, z), (x, AFT_Y + 0.05, z - 0.12)]
            material = ("Metal_Steel", "Metal_Chrome", "Metal_Steel")[index % 3]
            made.append(parts.pipe(points, (0.008, 0.0055, 0.0065, 0.005, 0.0055)[index], level, 0.03, material, ends=False))
        path = [(side * 0.235, y, roof - 0.052 - 0.006 * (k % 2)) for k, y in enumerate(np.linspace(FRONT_Y - 0.1, AFT_Y + 0.1, 8))]
        made.append(parts.loom(path, 0.010, level))
        if level.fine:
            for y in np.linspace(FRONT_Y - 0.4, AFT_Y + 0.4, 12):
                made.append(kit.box((0.056, 0.012, 0.045), "Metal_Dark", 0).moved(side * (HALF_WIDTH - 0.045), y, roof - 0.072))
    if level.fair:
        for index, (x, y, z) in HARDPOINTS.items():
            side = 1 if x > 0 else -1
            start = np.array((side * 0.235, y - 0.55, roof - 0.05))
            end = np.array((x, y - 0.40, z + 0.095))
            a, b, band = start, end, (kit.AMBER, kit.RED, kit.BLUE)[index % 3]
            made.append(parts.hose([a, a + (0, 0.03, -0.035), (a + b) / 2 + (0, 0.05, -0.01), b + (0, 0.03, 0.04), b], 0.0062, level, band, 5))
    return kit.join(made)


def _launcher(drop, level):
    """An ejector beam about its hardpoint, with the struts it hangs on."""
    half = RAIL_LENGTH / 2
    section = [(-0.028, 0.012), (0.028, 0.012), (0.036, 0.022), (0.036, 0.062), (0.024, 0.078), (-0.024, 0.078), (-0.036, 0.062), (-0.036, 0.022)]
    ends = ((half, 0.55), (half - 0.09, 1.0), (-half + 0.09, 1.0), (-half, 0.55))
    rings = [[(x * k, y, 0.078 - (0.078 - z) * k) for x, z in section] for y, k in ends]
    made = [kit.loft(rings, "Metal_Dark")]
    top = drop - 0.004
    spread = 0.155 if drop > 0.3 else 0.0
    for y in (-0.36, 0.36):
        for side in (-1, 1):
            # Out to the keel beams from the middle; up beside them at the sides
            head = np.array((side * spread if spread else side * 0.055, y + 0.05 * np.sign(y), top - 0.052 * bool(spread)))
            foot = np.array((side * 0.026, y, 0.060))
            made.append(kit.beam(foot, head, (0, 1, 0), (0.016, 0.045), (0.016, 0.060), FRAME, 0.4) if level.fine
                        else kit.tube([foot, head], 0.014, FRAME, 4))
        if level.fair:
            made.append(parts.pin((0, y, 0.058), (1, 0, 0), 0.080, 0.009, parts.Level(1)))
    if not level.fair:
        return kit.join(made)
    for y in (-0.18, 0.18):
        # Hooks for the store's lugs, and the pistons that push it away
        made.append(kit.box((0.020, 0.050, 0.030), "Metal_Steel", 0).moved(0, y, 0.0155))
        made.append(kit.lathe([(-0.002, 0), (-0.002, 0.018), (0.004, 0.018), (0.004, 0.011), (0.03, 0.011)], "Metal_Steel", 9).moved(0, y * 1.75, 0))
    for y in (-0.18, 0.18) if not level.fine else ():
        for side in (-1, 1):
            brace = kit.box((0.040, 0.020, 0.008), "Metal_Steel", 0)
            made.append(brace.at(kit.along((side * 0.044, y, 0.018), (side * 0.7, 0, 0.7), (side * 0.7, 0, -0.7))))
    if level.fine:
        for y in (-0.18, 0.18):
            for side in (-1, 1):
                # Sway braces
                made.append(kit.box((0.040, 0.020, 0.008), "Metal_Steel", 0).at(kit.along((side * 0.044, y, 0.018), (side * 0.7, 0, 0.7), (side * 0.7, 0, -0.7))))
                made.append(kit.lathe([(-0.018, 0), (-0.018, 0.010), (-0.012, 0.010), (-0.012, 0.004), (0.016, 0.004)], "Metal_Steel", 6).at(kit.along((side * 0.056, y, 0.002), (side * 0.35, 0, 1))))
        for y in (-0.5, 0.0, 0.5):
            for side in (-1, 1):
                made.append(parts.bolt((side * 0.036, y, 0.042), (side, 0, 0), 0.006, washer=False))
        made.append(kit.box((0.05, 0.10, 0.016), "Metal_Dark", 0.003).moved(0, 0, 0.084))
    return kit.join(made)
