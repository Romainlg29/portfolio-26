"""The gun: a single barrel in a cradle that rises through the right shoulder."""

import numpy as np

from .. import openings, rig, shape
from . import kit, liner, links, parts
from .liner import FRAME, PRIMER

RAISE = (1.392, 2.375)
RAISE_WAY = np.array((0.50, 0.08, 0.86))
TRAVEL = 0.16
# The barrel's axis below the skin, which slopes outboard over a shallow bay
AXIS_BELOW_SKIN = 0.078
MUZZLE_Y, BREECH_Y = 2.675, 2.095
# The tray's floor, below the axis, and how it leans with the skin
FLOOR_BELOW_AXIS, FLOOR_LEAN = 0.052, -0.20
# The two folding arms the cradle rises on: where, and how long each half is
ARM_STATIONS, ARM_LENGTH = (2.24, 2.46), 0.098


def build(forward, detail):
    level = parts.Level(detail)
    x, y = RAISE
    axis_z = float(shape.upper_z(x, y)) - AXIS_BELOW_SKIN
    lift = rig.control("Gun_Raise_R", (x, y, axis_z), RAISE_WAY, (0, TRAVEL), "gun", "raise", forward, (0, 1, 0),
                       kind="translation", unit="m")
    kit.place("GUN_Barrel_R", _gun(level).moved(x, 0, axis_z), lift)
    rig.empty("FX_Gun_Muzzle_R", lift, extras={"fx_kind": "gun_muzzle", "rate_rpm_hint": 2500},
              matrix=kit.along((x, MUZZLE_Y + 0.008, axis_z), (0, 1, 0), (1, 0, 0)))
    kit.place("GUN_Well_R", _well(level, axis_z), forward)
    if level.fair:
        _lifting_arms(level, forward, lift, axis_z)


def _floor_z(x, axis_z):
    return axis_z - FLOOR_BELOW_AXIS + FLOOR_LEAN * (np.asarray(x, float) - RAISE[0])


def _lifting_arms(level, forward, lift, axis_z):
    """Scissor arms between the tray's floor and the cradle, all but flat when down."""
    x = RAISE[0]
    for index, y in enumerate(ARM_STATIONS, 1):
        low = np.array((x, y, float(_floor_z(x, axis_z)) + 0.007))
        high = np.array((x, y, axis_z - 0.030))
        middle = (low + high) / 2
        knee = middle + (0, np.sqrt(ARM_LENGTH**2 - np.sum((middle - low) ** 2)), 0)
        nodes = links.scissor(f"Gun_Arm_R_{index:02d}", forward, low, lift, high, knee, (0, 1, 0))
        for node, end, side in zip(nodes, ("Lower", "Upper"), (-1, 1)):
            # Side by side, or the two would lie in one another
            arm = kit.box((0.010, 0.012, ARM_LENGTH + 0.010), "Metal_Titanium", 0.002).moved(side * 0.0055, 0, ARM_LENGTH / 2)
            pin = kit.lathe([(-0.013, 0), (-0.013, 0.0045), (0.013, 0.0045), (0.013, 0)], "Metal_Steel", 6)
            made = kit.join([arm, pin.at(kit.along((0, 0, 0), (1, 0, 0)))])
            kit.place(f"GUN_Arm{end}_R_{index:02d}", made.at(rig.world_matrix(node)), node)


def _gun(level):
    barrel = kit.lathe(
        [(BREECH_Y + 0.05, 0), (BREECH_Y + 0.05, 0.021), (2.36, 0.021), (2.37, 0.0165), (2.585, 0.0145), (2.590, 0.0195),
         (MUZZLE_Y - 0.004, 0.0195), (MUZZLE_Y, 0.0175), (MUZZLE_Y, 0.0095), (MUZZLE_Y - 0.06, 0.0095), (MUZZLE_Y - 0.06, 0)],
        "Metal_Dark", level.round(22),
    ).at(kit.along((0, 0, 0), (0, 1, 0)))
    made = [barrel, kit.box((0.050, 0.17, 0.040), "Metal_Dark", 0.006 if level.fair else 0).moved(0, 2.19, -0.004)]
    if not level.fair:
        return kit.join(made)
    for y in np.arange(5) * 0.017 + 2.602:
        # The brake's slots
        for side in (-1, 1):
            made.append(kit.box((0.003, 0.008, 0.016), "Metal_Steel", 0).moved(side * 0.0185, y, 0))
    for y in (2.285, 2.44):
        made.append(parts.collar((0, y, 0), (0, 1, 0), 0.020, 0.0255, level, "Metal_Steel", 0.002, 20))
        made.append(kit.box((0.070, 0.018, 0.012), "Metal_Titanium", 0.002).moved(0, y, -0.026))
    for side in (-1, 1):
        made.append(kit.box((0.008, 0.40, 0.014), "Metal_Titanium", 0.002).moved(side * 0.034, 2.29, -0.026))
    if level.fine:
        made.append(parts.hose([(-0.020, 2.12, 0.004), (-0.029, 2.18, 0.010), (-0.028, 2.27, -0.010), (-0.030, 2.36, -0.018)], 0.005, level, kit.AMBER, 7))
        for y in (2.13, 2.19, 2.25):
            for side in (-1, 1):
                made.append(parts.bolt((side * 0.025, y, 0.002), (side, 0, 0), 0.0045, washer=False))
    return kit.join(made)


def _well(level, axis_z):
    """A shallow primed tray over the intake's duct, meeting the rim under the skin."""
    outline = kit._wound(openings.well_outline("Gun"), True)
    outline = kit.inset(outline, -openings.FILL_OVERLAP)
    steps = level.steps(3)
    share = np.arange(steps) / steps
    ring = (outline[:, None] + (np.roll(outline, -1, 0) - outline)[:, None] * share[None, :, None]).reshape(-1, 2)
    top = shape.upper_z(ring[:, 0], ring[:, 1]) - openings.RIM_DEPTH + 0.008
    floor = np.minimum(_floor_z(ring[:, 0], axis_z), top - 0.004)
    made = [
        kit.turned_in(kit.loft([np.column_stack([ring, floor]), np.column_stack([ring, top])], PRIMER, (False, False))),
        _tray_floor(ring, floor),
    ]
    if level.fair:
        made += _tray_structure(level, axis_z)
    if level.fine:
        made += _tray_lines(level, axis_z)
    return kit.join(made)


def _tray_floor(ring, floor):
    sheet = kit.sheet(ring, PRIMER)
    # The sheet keeps the ring's own order, wound the same way
    return kit.solid(np.column_stack([sheet.vertices[:, :2], floor]), sheet.corners.reshape(-1, 3), PRIMER)


def _tray_structure(level, axis_z):
    """Pressed ribs across the floor and a rail along each side of it."""
    inner, outer = openings.GUN["inner"] - 0.004, openings.GUN["outer"] + 0.004
    lean = kit._unit(np.array((-FLOOR_LEAN, 0.0, 1.0)))
    made = []

    def on_floor(x, y):
        return np.array((x, y, float(_floor_z(x, axis_z))))

    for y in (2.13, 2.205, 2.395, 2.59, 2.665):
        rib = liner.stringer(on_floor(inner, y), on_floor(outer, y), lean, level, 0.018, 0.013, FRAME)
        made.append(rib)
        made.append(liner.rivet_line(on_floor(inner + 0.01, y - 0.010), on_floor(outer - 0.01, y - 0.010), lean, level, 0.030, 0.0026))
    for x in (inner + 0.012, outer - 0.030):
        made.append(liner.stringer(on_floor(x, 2.08), on_floor(x, 2.70), lean, level, 0.014, 0.010, FRAME))
    for y in ARM_STATIONS:
        # What the lifting arms are pinned to
        made.append(kit.box((0.040, 0.030, 0.010), "Metal_Steel", 0.0015).at(kit.along(on_floor(RAISE[0], y) + lean * 0.003, lean, (1, 0, 0))))
    return made


def _tray_lines(level, axis_z):
    """The firing lead, a purge line and a junction box, all outboard of the barrel."""
    def at(x, y, above):
        return (x, y, float(_floor_z(x, axis_z)) + above)

    return [
        parts.pipe([at(1.468, 2.10, 0.018), at(1.468, 2.30, 0.018), at(1.468, 2.50, 0.018), at(1.485, 2.60, 0.018)], 0.0048, level, 0.02, band=kit.BLUE),
        parts.loom([at(1.482, 2.10, 0.019), at(1.482, 2.25, 0.018), at(1.482, 2.42, 0.019), at(1.482, 2.49, 0.018)], 0.0050, level),
        kit.box((0.034, 0.070, 0.020), FRAME, 0.003).moved(*at(1.500, 2.535, 0.012)),
        kit.box((0.022, 0.030, 0.0015), "Metal_Dark", 0).moved(*at(1.500, 2.535, 0.0225)),
        # The case chute's mouth, in the floor beside the breech
        kit.box((0.040, 0.100, 0.010), "Metal_Dark", 0.002).moved(*at(1.345, 2.21, 0.002)),
    ]
