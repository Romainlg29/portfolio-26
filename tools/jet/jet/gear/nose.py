"""The nose leg: twin wheels on a steered strut that folds aft.

Modelled in the leg's own frame, with the origin on the fold's axis, +X to the
right, +Y forward and +Z up.
"""

import numpy as np

from .. import rig
from . import kit, links, parts, wheels
from .main import scissor_arm

PIVOT = np.array((0.0, 6.35, -0.50))
GROUND_Z = -2.426
WHEEL_APART = 0.107
AXLE_DROP = -GROUND_Z + PIVOT[2] - wheels.NOSE.axle_height
STOWED_OLEO = -0.15
STRUT_FOOT = 1.00
UPPER_SCISSOR, LOWER_SCISSOR = np.array((0, -0.082, -0.955)), np.array((0, -0.076, -1.375))
SCISSOR_ARM = 0.222
# Low ahead of the shaft, so that it passes under it as the leg folds
STAY_TOP, STAY_FOOT = np.array((0.0, 0.152, -0.076)), np.array((0.0, 0.130, -0.470))
LAMPS = {"Landing": (0.056, 30), "Taxi": (-0.056, 12)}
LAMP_FORWARD, LAMP_DROP = 0.128, 0.80
UPLOCK_PIN = np.array((0, -0.102, -0.80))


def build(root, detail):
    level = parts.Level(detail)
    fold = rig.control("Gear_Nose_C_Fold", PIVOT, (-1, 0, 0), (0, 90), "gear", "retract", root)
    steer = rig.control("Gear_Nose_C_Steer", PIVOT, (0, 0, 1), (-60, 60), "gear", "turn_left", fold, (0, 1, 0))
    oleo = rig.control("Gear_Nose_C_Oleo", PIVOT, (0, 0, -1), (-0.15, 0), "gear", "extend", steer, (0, 1, 0),
                       kind="translation", unit="m")
    wheel = rig.control("Gear_Nose_Wheel_C", PIVOT - (0, 0, AXLE_DROP), (-1, 0, 0), (-360, 360), "wheels",
                        "roll_forward", oleo, continuous=True)

    def put(name, shape, parent):
        return kit.place(f"GEAR_Nose_{name}_C", shape.moved(*PIVOT), parent)

    put("Strut", _strut(level), fold)
    put("Brace", _brace(level), fold)
    put("Collar", _collar(level), steer)
    put("Oleo", _oleo(level), oleo)
    tires, hubs = [], []
    for side in (1, -1):
        outboard = kit.along((side * WHEEL_APART, 0, -AXLE_DROP), (side, 0, 0), (0, 0, 1))
        tires.append(wheels.tire(wheels.NOSE, level).at(outboard))
        hubs.append(wheels.wheel(wheels.NOSE, level, brakes=False).at(outboard))
    put("Tire", kit.join(tires), wheel)
    put("Wheel", kit.join(hubs), wheel)
    _scissor(level, steer, oleo)
    _lamps(level, fold)
    if level.fair:
        _stay(level, root, fold)


def _scissor(level, steer, oleo):
    apart = np.linalg.norm(UPPER_SCISSOR - LOWER_SCISSOR)
    knee = (UPPER_SCISSOR + LOWER_SCISSOR) / 2 - (0, np.sqrt(SCISSOR_ARM**2 - apart**2 / 4), 0)
    upper, lower = links.scissor(
        "Gear_Nose_C_Scissor", steer, PIVOT + UPPER_SCISSOR, oleo, PIVOT + LOWER_SCISSOR, PIVOT + knee, (0, -1, 0)
    )
    for node, end, suffix in ((upper, True, "Upper"), (lower, False, "")):
        arm = scissor_arm(SCISSOR_ARM, 0.034, 0.022, end, level)
        kit.place(f"GEAR_Nose_TorqueLink{suffix}_C", arm.at(rig.world_matrix(node)), node)


def _stay(level, root, fold):
    """The jack ahead of the leg that folds it."""
    length = np.linalg.norm(STAY_TOP - STAY_FOOT)
    barrel, rod = links.jack("Gear_Nose_C_Stay", root, PIVOT + STAY_TOP, fold, PIVOT + STAY_FOOT)
    kit.place("GEAR_Nose_Stay_C", parts.jack_barrel(length * 0.72, 0.021, level).at(rig.world_matrix(barrel)), barrel)
    kit.place("GEAR_Nose_StayRod_C", parts.jack_rod(length * 0.86, 0.0115, level).at(rig.world_matrix(rod)), rod)


def _strut(level):
    """The folding cylinder with its cross shaft, forged in one."""
    foot = -STRUT_FOOT
    if not level.fair:
        shaft = kit.lathe([(-0.19, 0), (-0.19, 0.038), (0.19, 0.038), (0.19, 0)], "Gear_White", 8)
        cylinder = [(0.044, 0), (0.044, 0.055), (-0.44, 0.051), (-0.50, 0.062), (-0.56, 0.051), (-0.76, 0.051), (-0.77, 0.061),
                    (-0.895, 0.061), (-0.895, 0)]
        return kit.join([shaft.at(kit.along((0, 0, 0), (1, 0, 0))), kit.lathe(cylinder, "Gear_White", 10)])
    field = kit.joined(
        [
            kit.drum((-0.165, 0, 0), (0.165, 0, 0), 0.036),
            kit.drum((0, 0, 0.044), (0, 0, -0.16), 0.055),
            kit.drum((0, 0, -0.1), (0, 0, foot + 0.12), 0.049),
            kit.drum((0, 0, -0.455), (0, 0, -0.545), 0.062),
            kit.drum((0, 0, -0.765), (0, 0, -0.865), 0.061),
            # The stay's lug, forward
            kit.rod(STAY_FOOT * (1, 0.4, 1), STAY_FOOT, 0.032, 0.022),
            # The brace's lugs, one each side
            kit.rod((-0.075, 0, -0.50), (0.075, 0, -0.50), 0.026),
            # The uplock's pin, aft, on top when stowed
            kit.rod((0, -0.03, -0.80), UPLOCK_PIN, 0.034, 0.031),
            kit.block((0, 0.048, -0.31), (0.014, 0.030, 0.30), 0.005),
        ],
        0.028,
    ).cut(kit.block(STAY_FOOT + (0, 0.009, 0), (0.026, 0.066, 0.08), 0.003), 0.003)
    # The hook's latch goes between the two halves of the uplock's lug
    field = field.cut(kit.block(UPLOCK_PIN - (0, 0.005, 0), (0.036, 0.100, 0.09), 0.002), 0.002)
    made = [kit.casting(field, (-0.19, -0.142, foot + 0.1), (0.19, 0.135, 0.07), 0.0062, level.cast(1600), "Gear_White")]
    if not level.fair:
        return kit.join(made)
    for x in (-1, 1):
        made.append(
            kit.lathe([(0, 0.024), (0, 0.044), (0.010, 0.044), (0.012, 0.026), (0.030, 0.026), (0.030, 0)],
                      "Metal_Steel", level.round(18)).at(kit.along((x * 0.164, 0, 0), (x, 0, 0)))
        )
    made += [
        kit.lathe([(-0.033, 0), (-0.033, 0.011), (0.033, 0.011), (0.033, 0)], "Metal_Steel", 10).at(
            kit.along(UPLOCK_PIN, (1, 0, 0))
        ),
        parts.collar((0, 0, -0.645), (0, 0, 1), 0.018, 0.052, level, "Metal_Steel", 0.002),
        parts.collar((0, 0, -0.28), (0, 0, 1), 0.018, 0.052, level, "Metal_Steel", 0.002),
        parts.pin(STAY_FOOT, (1, 0, 0), 0.050, 0.0100, level),
    ]
    made += _steering_jacks(level) + _lines(level)
    return kit.join(made)


def _steering_jacks(level):
    """Two short rams that push the collar round, across the leg's front."""
    made = []
    for side in (-1, 1):
        body = kit.lathe(
            kit.rounded([(-0.052, 0), (-0.052, 0.0215), (0.048, 0.0215), (0.048, 0.016), (0.056, 0.016), (0.056, 0)], 0.003, 1),
            "Gear_White", level.round(16),
        )
        made.append(body.at(kit.along((side * 0.066, -0.028, -0.876), (0, 1, 0))))
        if level.fine:
            made.append(kit.lathe([(-0.060, 0), (-0.060, 0.011), (-0.050, 0.011)], "Metal_Steel", 6, crease_degrees=40).at(
                kit.along((side * 0.066, -0.028, -0.876), (0, 1, 0))))
            made.append(
                parts.pipe(
                    [(side * 0.066, -0.055, -0.856), (side * 0.066, -0.055, -0.80), (side * 0.050, -0.052, -0.74), (side * 0.036, -0.045, -0.70)],
                    0.0042, level, 0.02, band=kit.RED if side > 0 else kit.BLUE,
                )
            )
    made.append(kit.box((0.150, 0.030, 0.040), "Gear_White", 0.006).moved(0, -0.028, -0.876))
    return made


def _lines(level):
    """Hydraulic lines and the lamps' loom down the back of the leg."""
    made = []
    for index, band in ((0, kit.RED), (1, kit.BLUE)):
        x = -0.022 + index * 0.044
        points = [(x * 2.6, -0.105, 0.03), (x * 1.6, -0.080, -0.06), (x, -0.074, -0.12), (x, -0.074, -0.18), (x, -0.057, -0.24),
                  (x, -0.057, -0.42), (x, -0.074, -0.46), (x, -0.074, -0.55), (x, -0.057, -0.59), (x, -0.055, -0.70)]
        made.append(parts.clipped_line(points, 0.0052, level, (0, -1, 0), 0.13, band=band))
    if level.fine:
        a = np.radians(140)
        way = np.array((np.cos(a), np.sin(a), 0))
        path = [(*(way * r)[:2], z) for r, z in ((0.066, -0.10), (0.056, -0.20), (0.055, -0.42), (0.072, -0.50), (0.056, -0.60), (0.066, -0.72), (0.080, -0.775))]
        made.append(parts.loom(path, 0.0065, level))
        made += [parts.clip((*(way * 0.0555)[:2], z), (0, 0, 1), way, 0.0065, level) for z in (-0.32, -0.64)]
        made.append(kit.box((0.05, 0.034, 0.0025), "Metal_Dark", 0.0008).at(kit.along((-0.050, 0, -0.38), (-1, 0, 0), (0, 0, 1))))
    return made


def _brace(level):
    """Two channelled arms from the cross shaft's ends to the strut's waist."""
    made = []
    for side in (-1, 1):
        top, foot = np.array((side * 0.146, 0, -0.012)), np.array((side * 0.078, 0, -0.50))
        made.append(kit.beam(top, foot, (0, 1, 0), (0.022, 0.050), (0.018, 0.040), "Gear_White", 0.5))
        if level.fair:
            made.append(parts.pin(foot, (1, 0, 0), 0.030, 0.012, level))
            made.append(parts.collar(top + (0, 0, 0.012), (1, 0, 0), 0.030, 0.046, level, lip=0.004, sides=22))
            made.append(parts.collar(foot, (1, 0, 0), 0.022, 0.026, level, lip=0.003, sides=18))
    return kit.join(made)


def _collar(level):
    """The steered sleeve round the strut's foot, with the scissor's lug."""
    foot = -STRUT_FOOT
    if not level.fair:
        sleeve = [(-0.895, 0), (-0.895, 0.066), (foot, 0.066), (foot - 0.02, 0.054), (foot - 0.02, 0)]
        lug = kit.box((0.066, 0.070, 0.044), "Gear_White", 0).moved(0, -0.064, UPPER_SCISSOR[2])
        return kit.join([kit.lathe(sleeve, "Gear_White", 10), lug])
    field = kit.joined(
        [
            kit.drum((0, 0, -0.900), (0, 0, foot), 0.064),
            kit.rod((-0.024, -0.04, -0.955), (-0.024, -0.082, -0.955), 0.020),
            kit.rod((0.024, -0.04, -0.955), (0.024, -0.082, -0.955), 0.020),
            kit.rod((-0.05, 0.0, -0.925), (-0.092, 0.0, -0.925), 0.020, 0.015),
            kit.rod((0.05, 0.0, -0.925), (0.092, 0.0, -0.925), 0.020, 0.015),
        ],
        0.022,
    )
    made = [kit.casting(field, (-0.12, -0.115, foot - 0.01), (0.12, 0.08, -0.89), 0.0055, level.cast(800), "Gear_White")]
    if level.fair:
        made += [
            parts.spanner_nut((0, 0, foot - 0.010), (0, 0, 1), 0.024, 0.056, level),
            parts.collar((0, 0, foot - 0.026), (0, 0, 1), 0.010, 0.046, level, "Metal_Dark", 0.002, 20),
            parts.pin((0, -0.082, -0.955), (1, 0, 0), 0.018, 0.007, level),
        ]
    if level.fine:
        for side in (-1, 1):
            made.append(parts.pin((side * 0.090, 0, -0.925), (0, 0, 1), 0.034, 0.007, level))
    return kit.join(made)


def _oleo(level):
    """The bright piston and the axle forged on its foot."""
    z = -AXLE_DROP
    if not level.fair:
        post = kit.lathe([(-1.325, 0), (-1.325, 0.041), (z - 0.030, 0.041), (z - 0.030, 0)], "Gear_White", 8)
        axle = kit.lathe([(-0.088, 0.034), (0.088, 0.034)], "Gear_White", 8).at(kit.along((0, 0, z), (1, 0, 0)))
        lug = kit.box((0.060, 0.060, 0.040), "Gear_White", 0).moved(0, -0.056, LOWER_SCISSOR[2])
        piston = kit.lathe([(-1.34, 0.0335), (-0.86, 0.0335)], "Metal_Chrome", 9)
        return kit.join([post, axle, lug, piston])
    field = kit.joined(
        [
            kit.drum((0, 0, -1.325), (0, 0, z - 0.030), 0.038),
            kit.drum((-0.088, 0, z), (0.088, 0, z), 0.032),
            kit.rod((-0.022, -0.03, -1.375), (-0.022, -0.076, -1.375), 0.019),
            kit.rod((0.022, -0.03, -1.375), (0.022, -0.076, -1.375), 0.019),
            kit.rod((0, 0.02, z), (0, 0.075, z), 0.026, 0.018),
        ],
        0.024,
    ).cut(kit.drum((-0.05, 0.078, z), (0.05, 0.078, z), 0.008, 0.002), 0.002)
    made = [
        kit.casting(field, (-0.10, -0.11, z - 0.05), (0.10, 0.11, -1.31), 0.005, level.cast(1000), "Gear_White"),
        kit.lathe([(-1.34, 0), (-1.34, 0.0335), (-0.86, 0.0335), (-0.86, 0)], "Metal_Chrome", level.round(26)),
    ]
    if level.fair:
        made += [
            parts.collar((0, 0, -1.322), (0, 0, 1), 0.014, 0.043, level, "Metal_Steel", 0.002),
            parts.pin((0, -0.076, -1.375), (1, 0, 0), 0.018, 0.007, level),
        ]
    if level.fine:
        for side in (-1, 1):
            made.append(parts.collar((side * 0.062, 0, z), (1, 0, 0), 0.020, 0.036, level, "Metal_Steel", 0.002, 18))
    return kit.join(made)


def _lamps(level, fold):
    """Both lamps on one bracket, each lens facing forward."""
    made = []
    for name, (x, intensity) in LAMPS.items():
        at = np.array((x, LAMP_FORWARD, -LAMP_DROP))
        made.append(_lamp(level).at(kit.along(at, (0, 1, 0))))
        extras = {"light_type": name.lower(), "color": "#fff4e0", "intensity_hint": intensity}
        # A lamp shines along its own -Z in glTF, which is forward unturned
        node = rig.empty(f"LIGHT_{name}_C", fold, PIVOT + at, {**extras, "anchor": f"LIGHT_{name}_C_Anchor"})
        rig.empty(f"LIGHT_{name}_C_Anchor", node, PIVOT + at + (0, 0.02, 0), extras)
    bracket = kit.beam((0, 0.048, -LAMP_DROP), (0, 0.092, -LAMP_DROP), (0, 0, 1), (0.05, 0.05), (0.15, 0.036), "Gear_White", 0.3, is_closed=True)
    made.append(bracket)
    kit.place("GEAR_Nose_Lamps_C", kit.join(made).moved(*PIVOT), fold)


def _lamp(level):
    """A sealed lamp about its lens's centre, shining along +Z."""
    r = 0.046
    sides = level.round(26)
    if not level.fair:
        return kit.join(
            [kit.lathe([(-0.04, 0), (-0.02, r), (0, r)], "Metal_Dark", 8), kit.lathe([(0, r), (0.003, 0)], "Light_White", 8)]
        )
    shell = kit.rounded(
        [(-0.050, 0), (-0.050, 0.018), (-0.034, 0.030), (-0.022, r * 0.94), (-0.010, r * 0.94), (-0.010, r), (0.006, r), (0.006, r * 0.90)],
        0.003, 1,
    )
    lens = kit.lathe([(0.001, r * 0.91), (0.004, r * 0.6), (0.0065, 0)], "Light_White", sides)
    reflector = kit.lathe([(-0.028, 0.0), (-0.024, r * 0.42), (-0.001, r * 0.90)], "Metal_Chrome", sides)
    made = [kit.lathe(shell, "Metal_Dark", sides), lens]
    if level.fine:
        made.append(kit.turned_in(reflector))
        made.append(parts.bolt_circle((0, 0, -0.002), (0, 0, 1), r * 1.02, 4, 0.0045, start=0.8, washer=False))
    return kit.join(made)
