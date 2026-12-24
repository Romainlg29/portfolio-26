"""The main legs: cantilevered struts with the wheel outboard.

Modelled for the right side in the leg's own frame, with the origin on the
fold's axis, +X outboard, +Y forward and +Z up, and mirrored for the left.
"""

import numpy as np
from mathutils import Vector

from .. import rig
from . import kit, links, parts, wheels

PIVOT = np.array((1.44, -2.55, -0.05))
GROUND_Z = -2.426
WHEEL_OUTBOARD = 0.200
AXLE_DROP = -GROUND_Z + PIVOT[2] - wheels.MAIN.axle_height
# How far the strut closes up to fit its well
STOWED_OLEO = -0.30
STRUT_FOOT = 1.50
UPPER_SCISSOR, LOWER_SCISSOR = np.array((0, 0.098, -1.40)), np.array((0, 0.098, -1.925))
SCISSOR_ARM = 0.272
JACK_TOP, JACK_FOOT = np.array((-0.128, 0.93, 0.085)), np.array((-0.128, 0.085, -0.235))
STAY_TOP, STAY_FOOT = np.array((0.128, 0.76, 0.085)), np.array((0.128, 0.085, -0.235))
UPLOCK_PIN = np.array((-0.112, -0.036, -1.455))
# Where round the strut its lines run, from outboard towards forward
BRAKE_LINE_DEGREES = (135, 154)
LOOM_DEGREES = 172
# The cross shaft's ends in its bearings, inboard and outboard
SHAFT_ENDS = (-0.262, 0.262)
STOWED_FOLD_DEGREES = 90.0


def stowed(point):
    """Where a point of the strut, in the leg's frame, is with the gear up."""
    x, y, z = point
    # The twist takes outboard aft and forward outboard; the fold takes down
    # forward and aft down
    return PIVOT + np.array((y, -z, -x))


def build(root, detail):
    level = parts.Level(detail)
    shapes = _shapes(level)
    for side, letter in ((1, "R"), (-1, "L")):
        _leg(root, level, shapes, side, letter)


def _leg(root, level, shapes, side, letter):
    pivot = PIVOT * (side, 1, 1)

    def world(point):
        return pivot + np.asarray(point) * (side, 1, 1)

    def put(name, key, parent):
        shape = shapes[key]
        shape = shape if side > 0 else shape.mirrored()
        return kit.place(f"GEAR_Main_{name}_{letter}", shape.moved(*pivot), parent)

    name = f"Gear_Main_{letter}"
    fold = rig.control(f"{name}_Fold", pivot, (1, 0, 0), (0, 98), "gear", "retract", root)
    # The left leg turns the other way, so that both brakes stow on top
    twist = rig.control(f"{name}_Twist", pivot, (0, 0, -side), (0, 90), "gear", "stow_rotate", fold, (0, 1, 0))
    oleo = rig.control(f"{name}_Oleo", pivot, (0, 0, -1), (-0.35, 0), "gear", "extend", twist, (0, 1, 0),
                       kind="translation", unit="m")
    wheel = rig.control(f"{name}_Wheel", world((WHEEL_OUTBOARD, 0, -AXLE_DROP)), (-1, 0, 0), (-360, 360),
                        "wheels", "roll_forward", oleo, continuous=True)
    mount = rig.empty(f"MOUNT_{name[:-2]}_Trunnion_{letter}", fold, matrix=rig.frame(pivot, (0, 0, -1), (0, 1, 0)))

    put("Trunnion", "trunnion", mount)
    put("Strut", "strut", twist)
    put("Brace", "brace", twist)
    put("Fork", "fork", oleo)
    put("Oleo", "oleo", oleo)
    put("Tire", "tire", wheel)
    put("Wheel", "wheel", wheel)
    _scissor(level, name, letter, world, twist, oleo)
    if level.fair:
        _jacks(level, name, letter, world, root, mount)


def _scissor(level, name, letter, world, twist, oleo):
    middle = (UPPER_SCISSOR + LOWER_SCISSOR) / 2
    half = np.linalg.norm(UPPER_SCISSOR - LOWER_SCISSOR) / 2
    knee = middle + (0, np.sqrt(SCISSOR_ARM**2 - half**2), 0)
    upper, lower = links.scissor(
        f"{name}_Scissor", twist, world(UPPER_SCISSOR), oleo, world(LOWER_SCISSOR), world(knee), (0, 1, 0)
    )
    for node, end, suffix in ((upper, True, "Upper"), (lower, False, "")):
        arm = scissor_arm(SCISSOR_ARM, 0.050, 0.030, end, level)
        kit.place(f"GEAR_Main_TorqueLink{suffix}_{letter}", arm.at(rig.world_matrix(node)), node)


def scissor_arm(length, root_half, tip_half, forked, level):
    """An A-shaped arm along Z from a wide eye at the origin to a narrow knee."""
    r = 0.021
    outline = kit.rounded(
        [(-root_half, 0), (root_half, 0), (tip_half, length), (-tip_half, length)], 0.006, level.steps(2), closed=True
    )
    window = kit.rounded(
        [(-root_half * 0.55, 0.050), (root_half * 0.55, 0.050), (tip_half * 0.42, length * 0.70), (-tip_half * 0.42, length * 0.70)],
        0.008, level.steps(3), closed=True,
    )
    plate = kit.prism(outline, 0.019, "Gear_White", [window] if level.fair else [], 0.004)
    # The outline's Y runs along the arm's Z
    plate = plate.at(np.array([[1, 0, 0, 0], [0, 0, -1, 0], [0, 1, 0, 0], [0, 0, 0, 1.0]]))
    made = [plate]
    if level.fair:
        eye = [(-root_half * 1.02, 0.6 * r), (-root_half * 1.02, r), (root_half * 1.02, r), (root_half * 1.02, 0.6 * r)]
        made.append(kit.lathe(eye, "Gear_White", level.round(16)).at(kit.along((0, 0, 0), (1, 0, 0))))
        made.append(parts.pin((0, 0, 0), (1, 0, 0), root_half * 2.25, 0.011, level))
        half = tip_half if forked else tip_half * 0.45
        knee = [(-half, 0.010), (-half, r * 0.95), (half, r * 0.95), (half, 0.010)]
        made.append(kit.lathe(knee, "Gear_White", level.round(16)).at(kit.along((0, 0, length), (1, 0, 0))))
    if level.fine and forked:
        made.append(parts.pin((0, 0, length), (1, 0, 0), tip_half * 2.5, 0.010, level))
    return kit.join(made)


def _jacks(level, name, letter, world, root, mount):
    for kind, top, foot, radius, barrel_share, rod_share in (
        ("Jack", JACK_TOP, JACK_FOOT, 0.030, 0.66, 0.62), ("Stay", STAY_TOP, STAY_FOOT, 0.022, 0.60, 0.60)
    ):
        length = np.linalg.norm(top - foot)
        barrel, rod = links.jack(f"{name}_{kind}", root, world(top), mount, world(foot))
        kit.place(
            f"GEAR_Main_{kind}_{letter}",
            parts.jack_barrel(length * barrel_share, radius, level).at(rig.world_matrix(barrel)), barrel,
        )
        kit.place(
            f"GEAR_Main_{kind}Rod_{letter}",
            parts.jack_rod(length * rod_share, radius * 0.55, level).at(rig.world_matrix(rod)), rod,
        )


def _shapes(level):
    outboard = kit.along((WHEEL_OUTBOARD, 0, -AXLE_DROP), (1, 0, 0), (0, 0, 1))
    return {
        "trunnion": _trunnion(level),
        "strut": _strut(level),
        "brace": _brace(level),
        "fork": _fork(level),
        "oleo": _oleo(level),
        "tire": wheels.tire(wheels.MAIN, level).at(outboard),
        "wheel": wheels.wheel(wheels.MAIN, level, brakes=True).at(outboard),
    }


def _trunnion(level):
    """The part that only folds: a cross shaft and the sleeve the strut turns in."""
    field = kit.joined(
        [
            kit.drum((-0.235, 0, 0), (0.235, 0, 0), 0.046),
            kit.drum((0, 0, 0.052), (0, 0, -0.335), 0.082),
            kit.rod((-0.185, 0, -0.01), (-0.06, 0, -0.30), 0.017, 0.020),
            kit.rod((0.185, 0, -0.01), (0.06, 0, -0.30), 0.017, 0.020),
            # Lugs for the jack and the stay, tied by a rib through the sleeve
            kit.rod((-0.128, 0.03, -0.235), (-0.128, 0.085, -0.235), 0.026, 0.024),
            kit.rod((0.128, 0.03, -0.235), (0.128, 0.085, -0.235), 0.026, 0.024),
            kit.block((0, 0.030, -0.235), (0.27, 0.030, 0.050), 0.010),
            # Webs between the shaft and the sleeve
            kit.block((0, 0, -0.10), (0.27, 0.014, 0.17), 0.006),
        ],
        0.026,
    )
    for x in (-0.128, 0.128):
        field = field.cut(kit.block((x, 0.093, -0.235), (0.036, 0.07, 0.09), 0.003), 0.003)
    made = [kit.casting(field, (-0.26, -0.11, -0.36), (0.26, 0.13, 0.08), 0.0065, level.cast(1400), "Gear_White")]
    for x in (-1, 1):
        made.append(
            kit.lathe(
                [(0, 0.030), (0, 0.056), (0.012, 0.056), (0.014, 0.034), (0.040, 0.034), (0.044, 0.030), (0.044, 0)],
                "Metal_Steel", level.round(20),
            ).at(kit.along((x * 0.234, 0, 0), (x, 0, 0)))
        )
        if level.fine:
            made.append(parts.bolt_circle((x * 0.246, 0, 0), (x, 0, 0), 0.045, 6, 0.005, washer=False))
    if level.fair:
        made.append(parts.pin((-0.128, 0.085, -0.235), (1, 0, 0), 0.062, 0.011, level))
        made.append(parts.pin((0.128, 0.085, -0.235), (1, 0, 0), 0.062, 0.011, level))
    if level.fine:
        made.append(parts.bolt_circle((0, 0, 0.052), (0, 0, 1), 0.060, 8, 0.007, washer=False))
    return kit.join(made)


def _strut(level):
    """The turning cylinder, forged with its lugs."""
    foot = -STRUT_FOOT
    fields = [
        kit.drum((0, 0, -0.42), (0, 0, foot + 0.03), 0.066),
        kit.drum((0, 0, -0.345), (0, 0, -0.455), 0.088),
        kit.drum((0, 0, foot + 0.135), (0, 0, foot), 0.079),
        # The brace's two lugs, aft
        kit.rod((0, -0.05, -0.415), (0, -0.165, -0.405), 0.036, 0.028),
        kit.rod((0, -0.05, -1.12), (0, -0.105, -1.12), 0.040, 0.027),
        # The scissor's, forward
        kit.rod((-0.036, 0.05, -1.40), (-0.036, 0.098, -1.40), 0.024),
        kit.rod((0.036, 0.05, -1.40), (0.036, 0.098, -1.40), 0.024),
        # The uplock's pin stands inboard, on top when stowed
        kit.rod(UPLOCK_PIN * (0.45, 0.45, 1), UPLOCK_PIN * (0.90, 0.90, 1), 0.030, 0.018),
        # A rib down the back between the brace's lugs
        kit.block((0, -0.066, -0.78), (0.016, 0.040, 0.66), 0.006),
    ]
    field = kit.joined(fields, 0.032)
    for y, z in ((-0.172, -0.405), (-0.112, -1.12)):
        field = field.cut(kit.block((0, y, z), (0.028, 0.062, 0.09), 0.003), 0.003)
    made = [
        kit.casting(field, (-0.14, -0.215, foot - 0.02), (0.11, 0.14, -0.33), 0.0075, level.cast(1700), "Gear_White"),
        parts.spanner_nut((0, 0, foot - 0.012), (0, 0, 1), 0.028, 0.069, level),
    ]
    if not level.fair:
        return kit.join(made)
    made += [
        parts.collar((0, 0, foot - 0.030), (0, 0, 1), 0.010, 0.058, level, "Metal_Dark", 0.002, 20),
        parts.pin((0, 0.098, -1.40), (1, 0, 0), 0.02, 0.008, level),
        kit.lathe([(-0.012, 0.016), (0.012, 0.016), (0.012, 0)], "Metal_Steel", level.round(14)).at(
            kit.along(UPLOCK_PIN, (0, 1, 0))
        ),
        parts.collar((0, 0, -0.62), (0, 0, 1), 0.022, 0.069, level, "Metal_Steel", 0.002),
        parts.collar((0, 0, -1.02), (0, 0, 1), 0.022, 0.069, level, "Metal_Steel", 0.002),
    ]
    made += _strut_lines(level)
    if level.fine:
        made.append(parts.bolt_circle((0, 0, -0.345), (0, 0, 1), 0.078, 10, 0.0055, washer=False))
        made.append(_plate((0.0665, 0.0, -0.80), (1, 0, 0), 0.05, 0.075))
        made.append(_plate((0.047, 0.047, -0.55), (1, 1, 0), 0.035, 0.03))
    return kit.join(made)


def _plate(position, normal, width, height):
    """A maker's plate held by four rivets."""
    matrix = kit.along(position, normal, (0, 0, 1))
    corners = [(x * height * 0.42, y * width * 0.40, 0.0014) for x in (-1, 1) for y in (-1, 1)]
    return kit.join(
        [
            kit.box((height, width, 0.0025), "Metal_Dark", 0.0008),
            kit.dome(corners, [(0, 0, 1)] * 4, 0.0022, "Metal_Steel", 5),
        ]
    ).at(matrix)


def _strut_lines(level):
    """Two brake lines and a wire loom clipped down the inboard face."""
    made = []
    for index, band in ((0, kit.RED), (1, kit.BLUE)):
        angle = np.radians(BRAKE_LINE_DEGREES[index])
        away = np.array((np.cos(angle), np.sin(angle), 0))
        at, wide = away * 0.082, away * 0.100
        points = [
            (*(wide * 1.02)[:2], -0.395 - index * 0.03), (*wide[:2], -0.47), (*at[:2], -0.51 - index * 0.02),
            (*at[:2], -1.29 - index * 0.02), (*wide[:2], -1.34), (*wide[:2], -1.43 + index * 0.035),
        ]
        made.append(parts.clipped_line(points, 0.0058, level, away, 0.17, band=band))
    if level.fine:
        loom = np.radians(LOOM_DEGREES)
        away = np.array((np.cos(loom), np.sin(loom), 0))
        path = [(*(away * r)[:2], z) for r, z in ((0.099, -0.40), (0.078, -0.50), (0.077, -0.80), (0.077, -1.10), (0.092, -1.35), (0.090, -1.43))]
        made.append(parts.loom(path, 0.0075, level))
        made += [parts.clip((*(away * 0.077)[:2], z), (0, 0, 1), away, 0.0075, level) for z in (-0.62, -0.95, -1.18)]
    return made


def _brace(level):
    """A channelled arm down the back that takes the brake's drag."""
    top, foot = np.array((0, -0.165, -0.405)), np.array((0, -0.105, -1.12))
    if not level.fair:
        return kit.beam(top, foot, (0, 1, 0), (0.024, 0.05), (0.024, 0.045), "Gear_White")
    middle = (top + foot) / 2 + (0, -0.012, 0)
    made = [
        kit.beam(top + (0, 0, -0.02), middle, (0, 1, 0), (0.024, 0.040), (0.026, 0.062), "Gear_White", 0.55),
        kit.beam(middle, foot + (0, 0, 0.02), (0, 1, 0), (0.026, 0.062), (0.024, 0.040), "Gear_White", 0.55),
        parts.pin(top, (1, 0, 0), 0.066, 0.012, level),
        parts.pin(foot, (1, 0, 0), 0.066, 0.012, level),
    ]
    for at in (top, foot):
        made.append(
            kit.lathe(kit.rounded([(-0.013, 0.012), (-0.013, 0.026), (0.013, 0.026), (0.013, 0.012)], 0.003, 1),
                      "Gear_White", level.round(18)).at(kit.along(at, (1, 0, 0)))
        )
    return kit.join(made)


def _fork(level):
    """The axle's forging, the brake's housing and the hoses that feed it."""
    z = -AXLE_DROP
    top = -1.875
    field = kit.joined(
        [
            kit.drum((0, 0, top), (0, 0, z - 0.055), 0.060),
            kit.drum((-0.055, 0, z), (0.10, 0, z), 0.055),
            kit.drum((0.066, 0, z), (0.088, 0, z), 0.098, 0.004),
            kit.rod((-0.036, 0.045, -1.925), (-0.036, 0.098, -1.925), 0.024),
            kit.rod((0.036, 0.045, -1.925), (0.036, 0.098, -1.925), 0.024),
            kit.rod((0, 0, z - 0.03), (0, 0, z - 0.080), 0.034, 0.022),
            # A towing eye, aft
            kit.rod((0, -0.04, z - 0.01), (0, -0.095, z - 0.01), 0.034, 0.026),
        ],
        0.030,
    ).cut(kit.drum((-0.05, -0.103, z - 0.01), (0.05, -0.103, z - 0.01), 0.011, 0.002), 0.003)
    made = [kit.casting(field, (-0.08, -0.14, z - 0.12), (0.115, 0.14, top + 0.02), 0.0062, level.cast(1400), "Gear_White")]
    axle = kit.along((0, 0, z), (1, 0, 0), (0, 0, 1))
    if not level.fair:
        return kit.join(made)
    housing = kit.rounded(
        [(0.088, 0.060), (0.088, 0.120), (0.112, 0.128), (0.135, 0.128), (0.140, 0.060)], 0.004, level.steps(2)
    )
    made += [
        kit.lathe(housing, "Wheel_Alloy", level.round(32)).at(axle),
        parts.pin((0, 0.098, -1.925), (1, 0, 0), 0.02, 0.008, level),
        kit.lathe([(-0.075, 0.026), (-0.075, 0.034), (-0.055, 0.036)], "Metal_Steel", 14).at(axle),
        kit.lathe([(-0.078, 0), (-0.078, 0.026), (-0.060, 0.026)], "Metal_Steel", 6, crease_degrees=40).at(axle),
    ]
    if level.fine:
        for angle in np.radians(np.arange(8) * 45 + 22.5):
            y, dz = 0.108 * np.cos(angle), 0.108 * np.sin(angle)
            piston = kit.lathe(
                [(0.0, 0.017), (0.030, 0.017), (0.034, 0.012), (0.034, 0)], "Wheel_Alloy", 10
            )
            made.append(piston.at(kit.along((0.094, y, z + dz), (-1, 0, 0))))
            made.append(parts.bolt((0.061, y, z + dz), (-1, 0, 0), 0.006, washer=False))
        made.append(parts.bolt_circle((0.066, 0, z), (-1, 0, 0), 0.079, 10, 0.0055, washer=False))
    made += _brake_hoses(level, z)
    return kit.join(made)


def _brake_hoses(level, z):
    made = []
    for index, band in ((0, kit.RED), (1, kit.BLUE)):
        angle = np.radians(BRAKE_LINE_DEGREES[index])
        x, y = 0.100 * np.cos(angle), 0.100 * np.sin(angle)
        drop = -1.445 + index * 0.035
        sign = 1 - 2 * index
        path = [
            (x, y, drop), (x * 1.12, y * 1.1, drop - 0.07), (x * 1.45, y * 1.6 + 0.02 * sign, drop - 0.20),
            (x * 1.30, y * 1.5 + 0.03 * sign, drop - 0.36), (-0.070, 0.052 * sign + 0.012, z + 0.115),
            (-0.012, 0.074 * sign, z + 0.082), (0.055, 0.085 * sign, z + 0.066),
        ]
        made.append(parts.hose(path, 0.0085, level, band))
    if level.fine:
        made.append(kit.box((0.026, 0.035, 0.05), "Metal_Dark", 0.004).at(kit.along((-0.066, -0.005, z + 0.115), (0, 1, 0))))
        made.append(parts.pipe([(-0.074, -0.01, z + 0.12), (-0.09, -0.03, z + 0.06), (-0.075, -0.045, z - 0.02), (0.05, -0.07, z - 0.035)],
                               0.004, level, 0.02))
    return made


def _oleo(level):
    """The bright piston, long enough to stay in its cylinder."""
    profile = [(-1.90, 0), (-1.90, 0.047), (-1.44 if level.fine else -1.46, 0.047), (-1.30, 0.047), (-1.30, 0)]
    made = [kit.lathe(profile, "Metal_Chrome", level.round(30))]
    if level.fair:
        made.append(kit.lathe(kit.rounded([(-1.888, 0.046), (-1.888, 0.058), (-1.868, 0.058), (-1.862, 0.046)], 0.003, 1),
                              "Metal_Steel", level.round(28)))
    return kit.join(made)
