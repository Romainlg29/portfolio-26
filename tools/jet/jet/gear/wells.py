"""The nose well and the two main wells."""

import numpy as np

from .. import openings
from . import bay_fittings, kit, liner, main_layout, nose, parts
from .liner import FRAME, Well, skin_z

NOSE = openings.NOSE_WELL
MAIN = openings.MAIN_WELL


def build(forward, centre, detail):
    level = parts.Level(detail)
    kit.place("GEAR_Bay_Nose_C", _nose(level), forward)
    shape = _main(level)
    kit.place("GEAR_Bay_Main_R", shape, centre)
    kit.place("GEAR_Bay_Main_L", shape.mirrored(), centre)


# --- Nose -----------------------------------------------------------------------

NOSE_FRONT, NOSE_AFT = 6.60, 4.32
NOSE_HALF_FRONT, NOSE_HALF_AFT = 0.285, 0.345


def _nose_half(y):
    return np.interp(y, (NOSE_AFT, NOSE_FRONT), (NOSE_HALF_AFT, NOSE_HALF_FRONT))


def _nose(level):
    roof = NOSE["roof_z"]
    corners = [(NOSE_HALF_FRONT, NOSE_FRONT), (NOSE_HALF_AFT, NOSE_AFT)]
    outline = np.array(corners + [(-x, y) for x, y in corners[::-1]])
    well = Well(outline, openings.well_outline("Nose"), roof, level)
    well.shell()
    stations = np.array([6.12, 5.86, 5.60, 5.34, 5.08, 4.82, 4.56])[:: 1 if level.fair else 3]
    for y in stations:
        half = _nose_half(y)
        foot = float(skin_z(half, y)) + 0.055
        line = [(-half, foot), (-half, roof), (half, roof), (half, foot)][::-1]
        well.add(liner.frame(line, 0.028, level, 0.020, 0.075).at(liner.across(y)))
        for side in (-1, 1):
            for offset in (-0.014, 0.014):
                well.add(liner.rivet_line((side * half, y + offset, foot + 0.01), (side * half, y + offset, roof - 0.03), (-side, 0, 0), level, 0.06))
    for side in (-1, 1):
        for drop in (0.14, 0.33):
            a = (side * _nose_half(6.5), 6.5, roof - drop)
            b = (side * _nose_half(4.4), 4.4, roof - drop)
            well.add(liner.stringer(a, b, (-side, 0, 0), level, 0.018, 0.016))
        well.add(liner.stringer((side * 0.17, 6.5, roof), (side * 0.17, 4.4, roof), (0, 0, -1), level, 0.02, 0.018))
        # The leg's bearings
        block = kit.prism(
            kit.rounded([(-0.09, -0.07), (0.09, -0.07), (0.07, 0.04), (0.10, 0.32), (-0.10, 0.32), (-0.07, 0.04)], 0.02, 1 if level.fine else 0, closed=True),
            0.070, FRAME, [kit.circle(0.027, 12)] if level.fine else [], 0.005,
        )
        well.add(block.at(kit.along((side * 0.232, nose.PIVOT[1], nose.PIVOT[2]), (side, 0, 0), (0, side, 0))))
    if level.fair:
        _nose_equipment(well, level)
    return well.mesh()


def _nose_equipment(well, level):
    roof, random = well.roof_z, np.random.default_rng(11)
    top = nose.PIVOT + nose.STAY_TOP
    # What the jack is pinned to
    for x in (-0.024, 0.024):
        well.add(kit.prism(kit.link((0, 0), 0.020, (NOSE_FRONT - top[1], 0.02), 0.045, 4), 0.010, FRAME, bevel=0.002).at(
            kit.along(top + (x, 0, 0), (1, 0, 0), (0, 1, 0))))
    pin = nose.PIVOT + np.array((0, nose.UPLOCK_PIN[2], -nose.UPLOCK_PIN[1]))
    well.add(liner.hook(pin, level))
    well.add(kit.box((0.10, 0.09, abs(roof - pin[2]) - 0.06), FRAME, 0.004).moved(0, pin[1], (roof + pin[2] + 0.06) / 2))
    well.add(liner.crate((0.225, 6.40, roof - 0.045), (0.16, 0.10, 0.07), (0, 0, -1), level))
    well.add(liner.crate((-0.225, 6.38, roof - 0.045), (0.20, 0.10, 0.07), (0, 0, -1), level, plugs=2))
    for side, y, length in ((1, 5.47, 0.16), (-1, 5.21, 0.20), (1, 4.69, 0.18)):
        half = _nose_half(y)
        well.add(liner.crate((side * (half - 0.030), y, roof - 0.235), (length, 0.12, 0.055), (-side, 0, 0), level))
    well.add(liner.manifold((-_nose_half(5.73) + 0.030, 5.73, roof - 0.235), (0.17, 0.07, 0.045), (1, 0, 0), level))
    well.add(liner.bottle((0.245, 5.74, roof - 0.075), (0, 1, 0), 0.20, 0.042, level, foot=(0, 0, 1)))
    well.add(liner.bottle((-_nose_half(4.6) + 0.065, 4.69, roof - 0.075), (0, 1, 0), 0.24, 0.044, level, foot=(0, 0, 1)))
    # Runs along both upper corners
    for side in (-1, 1):
        count = 4 if level.fine else 2
        for index in range(count):
            inset, drop = 0.040 + 0.017 * (index % 2), 0.115 + 0.017 * index
            points = [(side * (_nose_half(y) - inset), y, roof - drop) for y in (6.50, 5.9, 5.2, 4.42)]
            line = parts.pipe if index else parts.loom
            well.add(line(points, 0.0052 if index else 0.009, level))
    # On its walls, between the frames
    well.add(*bay_fittings.well(level, [
        ((side * (_nose_half(y) - 0.0012), y, roof - 0.235), (-side, 0, 0))
        for side, y in ((-1, 5.99), (1, 5.73), (-1, 4.95), (1, 4.95))
    ]))

    def from_run(random_):
        side, y = random_.choice((-1, 1)), random_.uniform(4.65, 6.05)
        return (side * (_nose_half(y) - 0.045), y, roof - 0.14), (0, 0, -1)

    for _ in range(8 if level.fine else 3):
        start = from_run(random)
        side = np.sign(start[0][0])
        y = float(np.clip(start[0][1] + random.uniform(-0.3, 0.3), 4.62, 5.95))
        end = ((side * (_nose_half(y) - 0.024), y, roof - random.uniform(0.28, 0.42)), (-side * 0.4, 0, 0.7))
        well.add(*liner.branches(random, 1, lambda _r, s=start: s, lambda _r, e=end: e, level))


# --- Main ------------------------------------------------------------------------

INNER_X, OUTER_X = MAIN["inner"] - 0.012, 1.838
FRONT_Y, AFT_Y = -0.12, -3.095
# The stowed tyre lies along the flank, its upper edge out over the wing's root
WHEEL_OUTER_X, WHEEL_AFT_Y = 1.950, -1.42
SKIN_CLEARANCE = 0.036
# Lowest over the stowed tyre: nothing may hang from the roof there
WHEEL_ROOF = {"inner": 1.40, "front": -0.42, "aft": -1.34}


def _main_outer(y):
    return WHEEL_OUTER_X if y > WHEEL_AFT_Y else OUTER_X


def _over_wheel(y):
    return WHEEL_ROOF["aft"] < y < WHEEL_ROOF["front"]


def _main(level):
    """The right well; the left is its mirror."""
    roof = MAIN["roof_z"]
    outline = np.array([
        (WHEEL_OUTER_X, FRONT_Y), (WHEEL_OUTER_X, WHEEL_AFT_Y), (OUTER_X, WHEEL_AFT_Y - 0.06), (OUTER_X, AFT_Y),
        (INNER_X, AFT_Y), (INNER_X, FRONT_Y),
    ])
    well = Well(outline, openings.well_outline("Main"), roof, level)
    well.shell()
    stations = np.array([-0.40, -0.68, -0.96, -1.24, -1.56, -1.84, -2.12, -2.34, -2.78, -2.98])[:: 1 if level.fair else 4]
    for y in stations:
        outer = _main_outer(y)
        low_in = float(skin_z(INNER_X, y)) + 0.056
        low_out = float(skin_z(outer, y)) + 0.056
        walls = [(outer, low_out), (outer, roof)], [(WHEEL_ROOF["inner"], roof), (INNER_X, roof), (INNER_X, low_in)]
        lines = walls if _over_wheel(y) else ([*walls[0], *walls[1][1:]],)
        for line in lines:
            well.add(liner.frame(line, 0.024 if y > WHEEL_AFT_Y else 0.030, level, 0.022).at(liner.across(y)))
        for offset in (-0.015, 0.015):
            well.add(liner.rivet_line((INNER_X, y + offset, low_in), (INNER_X, y + offset, roof - 0.04), (1, 0, 0), level, 0.12))
    for z in (-0.62, -0.42):
        well.add(liner.stringer((INNER_X, -0.2, z), (INNER_X, -3.02, z), (1, 0, 0), level, 0.02, 0.016))
    well.add(liner.stringer((1.27, -0.2, roof), (1.27, -3.02, roof), (0, 0, -1), level, 0.022, 0.020))
    well.add(liner.stringer((1.61, -1.44, roof), (1.61, -3.02, roof), (0, 0, -1), level, 0.022, 0.020))
    _bearings(well, level)
    if level.fair:
        _main_ends(well, level)
        _main_equipment(well, level)
    return well.mesh()


def _bearings(well, level):
    """The fittings the leg's cross shaft turns in, and its jacks' clevises."""
    x, y, z = main_layout.PIVOT
    plate = kit.rounded(
        [(-0.10, -0.085), (0.10, -0.085), (0.075, 0.03), (0.13, 0.19), (-0.13, 0.19), (-0.075, 0.03)], 0.022, 1 if level.fine else 0, closed=True
    )
    hole = [kit.circle(0.035, 12)] if level.fine else []
    inner, outer = main_layout.SHAFT_ENDS
    for face, wall in ((x + inner - 0.026, INNER_X), (x + outer + 0.026, OUTER_X)):
        middle = (face + wall) / 2
        well.add(kit.prism(plate, abs(face - wall), FRAME, hole, 0.006).at(kit.along((middle, y, z), (1, 0, 0), (0, 1, 0))))
        if level.fine:
            into = np.sign(x - wall)
            for dy, dz in ((-0.085, -0.065), (0.085, -0.065), (-0.10, 0.155), (0.10, 0.155)):
                well.add(parts.bolt((face, y + dy, z + dz), (into, 0, 0), 0.009))
    if not level.fair:
        return
    for top in (main_layout.JACK_TOP, main_layout.STAY_TOP, main_layout.DRAG_TOP):
        at = main_layout.PIVOT + top
        rise = well.roof_z - at[2]
        for offset in (-0.0285, 0.0285):
            well.add(kit.prism(kit.link((0, 0), 0.021, (0, rise), 0.036, 3 if level.fine else 2), 0.010, FRAME, bevel=0.002).at(
                kit.along(at + (offset, 0, 0), (1, 0, 0), (0, 1, 0))))
        well.add(kit.box((0.09, 0.11, 0.008), FRAME, 0.002).moved(at[0], at[1], well.roof_z - 0.004))


def _main_ends(well, level):
    """Stiffened end walls with their pipes."""
    roof = well.roof_z
    for y, into in ((FRONT_Y, -1), (AFT_Y, 1)):
        for x in (1.26, 1.44, 1.62):
            low = float(skin_z(x, y)) + 0.06
            well.add(liner.stringer((x, y, low), (x, y, roof - 0.02), (0, into, 0), level, 0.02, 0.020))
        for z in (-0.30, -0.02):
            well.add(liner.stringer((INNER_X + 0.02, y, z), (_reach(y, z), y, z), (0, into, 0), level, 0.02, 0.014))


def _reach(y, z):
    """How far outboard something at a height goes before it nears the rising flank."""
    x = np.arange(INNER_X + 0.1, _main_outer(y) - 0.02, 0.005)
    return float(x[skin_z(x, y) < z - SKIN_CLEARANCE].max())


def _main_equipment(well, level):
    roof, random = well.roof_z, np.random.default_rng(5)
    pin = main_layout.stowed(main_layout.UPLOCK_PIN)
    well.add(liner.hook(pin, level))
    well.add(kit.box((0.085, 0.11, max(roof - pin[2] - 0.06, 0.01)), FRAME, 0.003).moved(pin[0], pin[1], (roof + pin[2] + 0.06) / 2))
    # Ahead of the stowed wheel
    well.add(liner.bottle((1.24, -0.22, -0.40), (0, 0, 1), 0.34, 0.062, level, foot=(0, 1, 0)))
    well.add(liner.bottle((1.39, -0.21, -0.36), (0, 0, 1), 0.24, 0.046, level, "Metal_Steel", (0, 1, 0)))
    well.add(liner.crate((1.53, -0.165, -0.17), (0.22, 0.15, 0.075), (0, -1, 0), level, (0, 0, 1), plugs=3))
    well.add(liner.crate((1.55, -0.265, roof - 0.045), (0.17, 0.20, 0.065), (0, 0, -1), level, plugs=3))
    well.add(liner.bottle((1.78, -0.27, roof - 0.070), (1, 0, 0), 0.20, 0.046, level, foot=(0, 0, 1)))
    # Beside it
    well.add(liner.manifold((1.21, -0.86, roof - 0.045), (0.20, 0.08, 0.05), (0, 0, -1), level))
    well.add(liner.crate((1.785, -1.70, roof - 0.040), (0.20, 0.075, 0.060), (0, 0, -1), level))
    # Behind the leg
    well.add(liner.manifold((1.34, AFT_Y + 0.045, -0.16), (0.22, 0.10, 0.05), (0, 1, 0), level, (1, 0, 0)))
    well.add(liner.bottle((1.53, AFT_Y + 0.085, -0.17), (0, 0, 1), 0.26, 0.050, level, foot=(0, -1, 0)))
    well.add(liner.crate((1.36, AFT_Y + 0.05, -0.50), (0.24, 0.17, 0.070), (0, 1, 0), level, (1, 0, 0), plugs=2))
    _main_runs(well, level)
    well.add(*bay_fittings.well(level, [
        ((INNER_X + 0.0012, y, -0.52 if y > -1.3 else -0.36), (1, 0, 0)) for y in (-0.82, -1.70, -2.56)
    ]))
    if level.fine:
        _main_branches(well, level, random)


def _main_runs(well, level):
    """Lines the well's whole length, under the roof and down the inner wall."""
    roof = well.roof_z
    count = 4 if level.fine else 2
    for index in range(count):
        x = INNER_X + 0.022 + index * 0.0135
        z = roof - 0.036 - 0.006 * (index % 2)
        points = [(x, -0.17, -0.10 - 0.05 * index), (x, -0.17, z), (x, -1.30, z), (x, AFT_Y + 0.05, z), (x, AFT_Y + 0.05, -0.05 - 0.04 * index)]
        well.add(parts.pipe(points, (0.0065, 0.0055, 0.006, 0.005)[index], level, 0.035, ends=False,
                            material="Metal_Steel" if index % 2 else "Hydraulic_Line"))
    for index in range(2):
        # Inboard of the stowed tyre, then out beside the leg
        plan = ((1.35, -0.2), (1.35, -0.75), (1.36, -1.25), (1.70, -1.48), (1.70, -2.1), (1.70, -3.0))
        path = [(x + 0.025 * index, y, roof - 0.034 + 0.004 * (k % 2)) for k, (x, y) in enumerate(plan)]
        well.add(parts.loom(path, 0.0095 - 0.002 * index, level))
    if level.fair:
        for index, z in enumerate((-0.10, -0.125, -0.155)):
            x = INNER_X + 0.040
            points = [(x, -1.20 - index * 0.03, roof - 0.05), (x, -1.20 - index * 0.03, z), (x, -2.20, z), (x, -2.24, z - 0.05), (x, -3.0, z - 0.05)]
            well.add(parts.pipe(points, 0.0055, level, 0.03, ends=index == 0, band=kit.RED))
        # A harness along the inner wall, between its two stringers
        for index, (z, material) in enumerate(((-0.475, "Metal_Steel"), (-0.497, "Hydraulic_Line"), (-0.516, "Metal_Steel"), (-0.540, "Metal_Titanium"))):
            x = INNER_X + 0.036
            points = [(x, -0.30, z + 0.18), (x, -0.40 - 0.02 * index, z), (x, -1.30, z), (x, -2.62 + 0.02 * index, z), (x, -2.70 + 0.02 * index, z + 0.2)]
            well.add(parts.pipe(points, (0.0065, 0.009, 0.005, 0.0075)[index], level, 0.05, material, ends=False))
        for y in np.arange(-0.58, -2.6, -0.28):
            well.add(kit.box((0.012, 0.016, 0.095), "Metal_Dark", 0).moved(INNER_X + 0.040, y, -0.507))
        well.add(liner.crate((INNER_X + 0.030, -1.98, -0.27), (0.22, 0.17, 0.055), (1, 0, 0), level, plugs=3))
        # Aft of where the drag brace's stub sweeps past
        well.add(liner.manifold((INNER_X + 0.028, -1.66, -0.30), (0.20, 0.09, 0.045), (1, 0, 0), level))
        for y in (-1.42, -1.70, -1.98, -2.88):
            well.add(kit.box((0.012, 0.014, 0.10), "Metal_Dark", 0.002).moved(INNER_X + 0.044, y, -0.14))


def _main_branches(well, level, random):
    roof = well.roof_z

    def from_roof(r):
        return (r.uniform(1.11, 1.15), r.uniform(-2.95, -1.25), roof - 0.045), (0, 0, -1)

    def on_wall(r):
        return (INNER_X + 0.012, r.uniform(-2.95, -1.25), r.uniform(-0.58, -0.22)), (1, 0, 0)

    def from_front(r):
        return (r.uniform(1.16, 1.66), -0.20, r.uniform(0.0, 0.09)), (0, -0.4, -0.6)

    def on_front(r):
        return (r.uniform(1.16, 1.60), FRONT_Y - 0.004, r.uniform(-0.62, -0.30)), (0, -1, 0)

    def from_aft(r):
        return (r.uniform(1.18, 1.66), AFT_Y + 0.07, r.uniform(0.0, 0.09)), (0, 0.4, -0.6)

    def on_aft(r):
        return (r.uniform(1.16, 1.60), AFT_Y + 0.004, r.uniform(-0.62, -0.25)), (0, 1, 0)

    well.add(*liner.branches(random, 4, from_roof, on_wall, level))
    well.add(*liner.branches(random, 2, from_front, on_front, level))
    well.add(*liner.branches(random, 2, from_aft, on_aft, level))
