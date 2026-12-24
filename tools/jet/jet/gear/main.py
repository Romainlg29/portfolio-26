"""The main legs: cranked struts with the wheel close under the fold's axis.

Modelled for the right side in the leg's own frame, with the origin on the
fold's axis, +X outboard, +Y forward and +Z up, and mirrored for the left.

The tyre is wider across than the doors, so it goes through them on edge and
only then turns, until it lies along the belly's flank: 36 degrees, not the
reference's 90, which would want 0.82 m between the duct and the flank.
"""

import numpy as np
from mathutils import Matrix, Vector

from .. import rig
from . import kit, links, parts, wheels

PIVOT = np.array((1.44, -2.55, -0.05))
GROUND_Z = -2.426
# The tyre's outer face has to pass inside the doors' hinge
WHEEL_OUTBOARD = 0.139
# The strut hangs inboard of the axis it turns about, to clear the tyre
STRUT_X = -0.105
AXLE_DROP = -GROUND_Z + PIVOT[2] - wheels.MAIN.axle_height
STOWED_FOLD_DEGREES = 84.0
STOWED_TWIST_DEGREES = 36.0
# How far the strut closes up to fit its well
STOWED_OLEO = -0.30
STRUT_RADIUS = 0.078
PISTON_RADIUS = 0.055
STRUT_FOOT = 1.46
FORK_TOP = -1.80
SCISSOR_ARM = 0.252
# Both outboard, clear of the strut that comes to lie inboard of them
JACK_TOP, JACK_FOOT = np.array((0.118, 0.93, 0.085)), np.array((0.118, 0.085, -0.235))
STAY_TOP, STAY_FOOT = np.array((0.194, 0.76, 0.085)), np.array((0.194, 0.085, -0.235))
# The drag brace: from the well down to a stub on the strut's inboard side.
# Its knee breaks aft, and hangs below the stowed leg
DRAG_TOP, DRAG_FOOT = np.array((-0.245, 0.55, 0.045)), np.array((-0.245, 0.0, -1.20))
DRAG_UPPER_SHARE = 0.51
DRAG_KNEE_WAY = (0, -0.82, -0.57)
# Where round the strut its fittings stand, from outboard towards forward. The
# aft ones open down into the well when stowed, and the uplock's pin is on top
UPLOCK_DEGREES = 126
BRAKE_LINE_DEGREES = (82, 98)
LOOM_DEGREES = 152
SCISSOR_DEGREES = 282
BRACE_DEGREES = 302
# The cross shaft's ends in its bearings, inboard and outboard
SHAFT_ENDS = (-0.262, 0.262)


def out_of_strut(degrees):
    """The way out from the strut's axis."""
    return np.array((np.cos(np.radians(degrees)), np.sin(np.radians(degrees)), 0.0))


def on_strut(radius, degrees, z):
    """A point off the strut's own axis, in the leg's frame."""
    return out_of_strut(degrees) * radius + (STRUT_X, 0, z)


UPLOCK_PIN = on_strut(0.118, UPLOCK_DEGREES, -0.90)
UPPER_SCISSOR, LOWER_SCISSOR = (on_strut(0.112, SCISSOR_DEGREES, z) for z in (-1.36, -1.835))
SCISSOR_WAY, SCISSOR_HINGE = out_of_strut(SCISSOR_DEGREES), out_of_strut(SCISSOR_DEGREES + 90)
BRACE_TOP, BRACE_FOOT = on_strut(0.172, BRACE_DEGREES, -0.500), on_strut(0.118, BRACE_DEGREES, -1.10)
BRACE_HINGE = out_of_strut(BRACE_DEGREES + 90)


def stowed(point):
    """Where a point of the strut, in the leg's frame, is with the gear up."""
    turn = Matrix.Rotation(np.radians(STOWED_FOLD_DEGREES), 3, "X") @ Matrix.Rotation(
        -np.radians(STOWED_TWIST_DEGREES), 3, "Z"
    )
    return PIVOT + np.array(turn @ Vector(point))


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
    twist = rig.control(f"{name}_Twist", pivot, (0, 0, -1), (0, 90), "gear", "stow_rotate", fold, (0, 1, 0))
    if side < 0:
        # The reference has both axes down, and the legs must turn opposite
        # ways: the left hinge's frame is the right one's mirror image
        twist.parent.matrix_basis = twist.parent.matrix_basis @ Matrix.Diagonal((1, -1, 1, 1))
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
    _drag_brace(level, name, letter, world, root, twist)
    if level.fair:
        _jacks(level, name, letter, world, root, mount)


def _scissor(level, name, letter, world, twist, oleo):
    middle = (UPPER_SCISSOR + LOWER_SCISSOR) / 2
    half = np.linalg.norm(UPPER_SCISSOR - LOWER_SCISSOR) / 2
    knee = middle + SCISSOR_WAY * np.sqrt(SCISSOR_ARM**2 - half**2)
    mirror = np.array((1 if letter == "R" else -1, 1, 1))
    upper, lower = links.scissor(
        f"{name}_Scissor", twist, world(UPPER_SCISSOR), oleo, world(LOWER_SCISSOR), world(knee),
        SCISSOR_WAY * mirror, SCISSOR_HINGE * mirror,
    )
    for node, end, suffix in ((upper, True, "Upper"), (lower, False, "")):
        arm = scissor_arm(SCISSOR_ARM, 0.050, 0.030, end, level)
        kit.place(f"GEAR_Main_TorqueLink{suffix}_{letter}", arm.at(rig.world_matrix(node)), node)


def _drag_brace(level, name, letter, world, root, twist):
    """Two arms, all but straight with the leg down, that fold under it."""
    length = np.linalg.norm(DRAG_TOP - DRAG_FOOT)
    # A hair longer than the gap, or the knee could go either way
    upper_length, lower_length = (1.0015 * length * share for share in (DRAG_UPPER_SHARE, 1 - DRAG_UPPER_SHARE))
    along_ = (DRAG_FOOT - DRAG_TOP) / length
    share = (upper_length**2 - lower_length**2 + length**2) / (2 * length)
    out = np.sqrt(upper_length**2 - share**2)
    knee = DRAG_TOP + along_ * share + np.array((0, along_[2], -along_[1])) * out
    upper, lower = links.scissor(
        f"{name}_DragBrace", root, world(DRAG_TOP), twist, world(DRAG_FOOT), world(knee), DRAG_KNEE_WAY
    )
    for node, reach, forked, title in ((upper, upper_length, False, "Upper"), (lower, lower_length, True, "")):
        arm = _drag_arm(reach, forked, level)
        kit.place(f"GEAR_Main_DragBrace{title}_{letter}", arm.at(rig.world_matrix(node)), node)


def _drag_arm(length, forked, level):
    """A channelled arm along Z from its eye at the origin to the knee."""
    eye = 0.036
    start, end = 0.021, length - (0.075 if forked else 0.021)
    middle = (start + end) / 2
    ends, waist = (0.024, 0.050), (0.030, 0.082)
    if not level.fair:
        return kit.beam((0, 0, 0), (0, 0, length), (0, 1, 0), (0.030, 0.066), (0.030, 0.066), "Gear_White", is_closed=True)
    made = [
        kit.beam((0, 0, start), (0, 0, middle), (0, 1, 0), ends, waist, "Gear_White", 0.5),
        kit.beam((0, 0, middle), (0, 0, end), (0, 1, 0), waist, ends, "Gear_White", 0.5),
        _bush((0, 0, 0), eye, 0.017, level),
    ]
    if not forked:
        made.append(_bush((0, 0, length), eye, 0.015, level))
        return kit.join(made)
    # Two cheeks take the other arm's eye between them
    cheek = kit.link((0, 0), eye * 0.95, (0, -0.095), 0.022, level.steps(6))
    for x in (-0.0235, 0.0235):
        turn = np.array([[0, 0, 1.0, x], [1, 0, 0, 0], [0, 1, 0, length], [0, 0, 0, 1]])
        made.append(kit.prism(cheek, 0.012, "Gear_White", bevel=0.003).at(turn))
    made.append(kit.box((0.056, 0.048, 0.030), "Gear_White", 0.005).moved(0, 0, length - 0.085))
    made.append(parts.pin((0, 0, length), (1, 0, 0), 0.062, 0.013, level))
    return kit.join(made)


def _bush(centre, radius, half, level):
    """An eye across X with a bright bearing in it."""
    ring = kit.rounded([(-half, 0.014), (-half, radius), (half, radius), (half, 0.014)], 0.003, level.steps(1))
    bearing = kit.lathe([(-half - 0.001, 0), (-half - 0.001, 0.019), (half + 0.001, 0.019), (half + 0.001, 0)],
                        "Metal_Steel", level.round(16))
    return kit.join([kit.lathe(ring, "Gear_White", level.round(22)), bearing]).at(kit.along(centre, (1, 0, 0)))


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
        bore = 0.010 if level.fine else 0
        knee = [(-half, bore), (-half, r * 0.95), (half, r * 0.95), (half, bore)]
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
            kit.drum((-0.235, 0, 0), (0.235, 0, 0), 0.052),
            kit.drum((0, 0, 0.058), (0, 0, -0.335), 0.095),
            kit.rod((-0.185, 0, -0.01), (-0.06, 0, -0.30), 0.020, 0.023),
            kit.rod((0.185, 0, -0.01), (0.06, 0, -0.30), 0.020, 0.023),
            # Lugs for the jack and the stay, tied by a rib through the sleeve
            kit.rod(JACK_FOOT * (1, 0.35, 1), JACK_FOOT, 0.026, 0.024),
            kit.rod(STAY_FOOT * (1, 0.35, 1), STAY_FOOT, 0.026, 0.024),
            kit.block((0.09, 0.030, -0.235), (0.20, 0.030, 0.050), 0.010),
            # Webs between the shaft and the sleeve
            kit.block((0, 0, -0.10), (0.27, 0.016, 0.17), 0.006),
        ],
        0.026,
    )
    for lug in (JACK_FOOT, STAY_FOOT):
        field = field.cut(kit.block(lug + (0, 0.008, 0), (0.036, 0.07, 0.09), 0.003), 0.003)
    if not level.fair:
        shaft = kit.lathe([(-0.262, 0), (-0.262, 0.052), (0.262, 0.052), (0.262, 0)], "Gear_White", 8)
        sleeve = kit.lathe([(0.058, 0), (0.058, 0.095), (-0.345, 0.095)], "Gear_White", 10)
        return kit.join([shaft.at(kit.along((0, 0, 0), (1, 0, 0))), sleeve])
    made = [kit.casting(field, (-0.26, -0.12, -0.36), (0.26, 0.13, 0.08), 0.0065, level.cast(1300), "Gear_White")]
    for x in (-1, 1):
        made.append(
            kit.lathe(
                [(0, 0.030), (0, 0.062), (0.012, 0.062), (0.014, 0.036), (0.040, 0.036), (0.044, 0.030), (0.044, 0)],
                "Metal_Steel", level.round(20),
            ).at(kit.along((x * 0.234, 0, 0), (x, 0, 0)))
        )
        if level.fine:
            made.append(parts.bolt_circle((x * 0.246, 0, 0), (x, 0, 0), 0.050, 6, 0.005, washer=False))
    made += [parts.pin(lug, (1, 0, 0), 0.062, 0.011, level) for lug in (JACK_FOOT, STAY_FOOT)]
    if level.fine:
        made.append(parts.bolt_circle((0, 0, 0.058), (0, 0, 1), 0.072, 8, 0.007, washer=False))
    return kit.join(made)


def _strut(level):
    """The turning cylinder, forged with its lugs and the crank that carries it."""
    x, r, foot = STRUT_X, STRUT_RADIUS, -STRUT_FOOT
    if not level.fair:
        cylinder = [(-0.40, 0), (-0.40, r), (foot + 0.135, r), (foot + 0.120, 0.0925), (foot, 0.0925), (foot, 0)]
        head = kit.lathe([(-0.345, 0), (-0.345, 0.100), (-0.46, 0.098), (-0.58, 0.040), (-0.58, 0)], "Gear_White", 10)
        stub = kit.lathe([(0, 0.030), (0.150, 0.030), (0.150, 0)], "Gear_White", 6).at(
            kit.along((x, 0, DRAG_FOOT[2]), (-1, 0, 0)))
        return kit.join([kit.lathe(cylinder, "Gear_White", 12).moved(x), head, stub])
    fields = [
        kit.drum((x, 0, -0.375), (x, 0, foot + 0.03), r),
        kit.drum((0, 0, -0.345), (0, 0, -0.470), 0.100),
        kit.drum((x, 0, foot + 0.135), (x, 0, foot), 0.0925),
        # The crank's web, from under the sleeve out to the cylinder
        kit.rod((0.03, 0, -0.44), (x + 0.02, 0, -0.62), 0.058, 0.040),
        # The strut brace's two lugs, aft
        kit.rod(on_strut(0.05, BRACE_DEGREES, BRACE_TOP[2]), BRACE_TOP, 0.036, 0.028),
        kit.rod(on_strut(0.05, BRACE_DEGREES, BRACE_FOOT[2]), BRACE_FOOT, 0.040, 0.027),
        # The scissor's, aft too
        *(kit.rod(UPPER_SCISSOR - SCISSOR_WAY * 0.062 + SCISSOR_HINGE * out, UPPER_SCISSOR + SCISSOR_HINGE * out, 0.024)
          for out in (-0.036, 0.036)),
        # The drag brace's stub, inboard
        kit.rod((x, 0, DRAG_FOOT[2]), (DRAG_FOOT[0] + 0.044, 0, DRAG_FOOT[2]), 0.056, 0.030),
        # The uplock's pin stands on top when stowed
        kit.rod(on_strut(0.05, UPLOCK_DEGREES, UPLOCK_PIN[2]), on_strut(0.106, UPLOCK_DEGREES, UPLOCK_PIN[2]), 0.038, 0.034),
        # A rib down the back between the brace's lugs
        kit.block(on_strut(r, BRACE_DEGREES, -0.80), (0.040, 0.016, 0.60), 0.006, _turned(BRACE_DEGREES)),
    ]
    field = kit.joined(fields, 0.034)
    for lug in (BRACE_TOP, BRACE_FOOT):
        slot = lug + out_of_strut(BRACE_DEGREES) * 0.007
        field = field.cut(kit.block(slot, (0.062, 0.028, 0.09), 0.003, _turned(BRACE_DEGREES)), 0.003)
    # The hook's latch goes between the two halves of the uplock's lug
    gap = kit.block(on_strut(0.125, UPLOCK_DEGREES, UPLOCK_PIN[2]), (0.084, 0.036, 0.10), 0.002, _turned(UPLOCK_DEGREES))
    field = field.cut(gap, 0.002)
    made = [
        kit.casting(field, (-0.235, -0.215, foot - 0.02), (0.11, 0.15, -0.33), 0.0078, level.cast(1900), "Gear_White"),
        parts.spanner_nut((x, 0, foot - 0.012), (0, 0, 1), 0.028, 0.081, level),
    ]
    made += [
        parts.collar((x, 0, foot - 0.030), (0, 0, 1), 0.010, 0.068, level, "Metal_Dark", 0.002, 20),
        parts.pin(UPPER_SCISSOR, SCISSOR_HINGE, 0.02, 0.008, level),
        kit.lathe([(-0.036, 0), (-0.036, 0.0125), (0.036, 0.0125), (0.036, 0)], "Metal_Steel", level.round(14)).at(
            kit.along(UPLOCK_PIN, out_of_strut(UPLOCK_DEGREES - 90))
        ),
        *(parts.collar((x, 0, z), (0, 0, 1), 0.024, r + (0.003 if level.fine else 0.006), level, "Metal_Steel", 0.002)
          for z in (-0.70, -1.05)),
        parts.pin(DRAG_FOOT + (0.006, 0, 0), (1, 0, 0), 0.062, 0.0135, level),
    ]
    made += _strut_lines(level)
    if level.fine:
        made.append(parts.bolt_circle((0, 0, -0.345), (0, 0, 1), 0.089, 10, 0.0055, washer=False))
        made.append(_plate(on_strut(r + 0.0005, 0, -0.86), (1, 0, 0), 0.05, 0.075))
        made.append(_plate(on_strut(r + 0.0005, 45, -0.80), (1, 1, 0), 0.035, 0.03))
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
    """Two brake lines and a wire loom clipped down the strut's front."""
    made = []
    foot = -STRUT_FOOT
    for index, band in ((0, kit.RED), (1, kit.BLUE)):
        angle = BRAKE_LINE_DEGREES[index]
        near, wide = STRUT_RADIUS + 0.016, STRUT_RADIUS + 0.031
        points = [
            on_strut(wide * 1.02, angle, -0.425 - index * 0.03), on_strut(wide, angle, -0.50),
            on_strut(near, angle, -0.55 - index * 0.02), on_strut(near, angle, foot + 0.19 - index * 0.02),
            on_strut(wide, angle, foot + 0.14), on_strut(wide, angle, foot + 0.07 + index * 0.035),
        ]
        away = out_of_strut(angle)
        made.append(parts.clipped_line(points, 0.0058, level, away, 0.17, band=band))
    if level.fine:
        r = STRUT_RADIUS
        path = [on_strut(r + out, LOOM_DEGREES, z)
                for out, z in ((0.030, -0.43), (0.014, -0.54), (0.011, -0.80), (0.011, -1.10), (0.026, -1.31), (0.025, -1.40))]
        away = out_of_strut(LOOM_DEGREES)
        made.append(parts.loom(path, 0.0075, level))
        made += [parts.clip(on_strut(r + 0.011, LOOM_DEGREES, z), (0, 0, 1), away, 0.0075, level) for z in (-0.62, -0.88, -1.22)]
    return made


def _turned(degrees):
    """Turns a block's X to point out of the strut."""
    return Matrix.Rotation(np.radians(degrees), 3, "Z")


def _brace(level):
    """A channelled arm down the strut's back that takes the brake's drag."""
    top, foot, out = BRACE_TOP, BRACE_FOOT, out_of_strut(BRACE_DEGREES)
    if not level.fair:
        # Without its lugs it lies against the strut
        return kit.beam(top - out * 0.075, foot - out * 0.030, out, (0.024, 0.06), (0.024, 0.05), "Gear_White", is_closed=True)
    middle = (top + foot) / 2 + out * 0.012
    made = [
        kit.beam(top + (0, 0, -0.014), middle, out, (0.024, 0.040), (0.026, 0.062), "Gear_White", 0.55),
        kit.beam(middle, foot + (0, 0, 0.014), out, (0.026, 0.062), (0.024, 0.040), "Gear_White", 0.55),
    ]
    for at in (top, foot):
        made.append(parts.pin(at, BRACE_HINGE, 0.066, 0.012, level))
        made.append(kit.lathe([(-0.013, 0.012), (-0.013, 0.026), (0.013, 0.026), (0.013, 0.012)], "Gear_White",
                              level.round(18)).at(kit.along(at, BRACE_HINGE)))
    return kit.join(made)


def _fork(level):
    """The axle's forging, the brake's housing and the hoses that feed it."""
    x, z = STRUT_X, -AXLE_DROP
    axle = kit.along((0, 0, z), (1, 0, 0), (0, 0, 1))
    if not level.fair:
        post = kit.lathe([(FORK_TOP, 0), (FORK_TOP, 0.068), (z - 0.06, 0.068), (z - 0.06, 0)], "Gear_White", 10).moved(x)
        beam = kit.lathe([(x - 0.06, 0), (x - 0.06, 0.062), (0.05, 0.062), (0.05, 0.16), (0.10, 0.16)], "Gear_White", 12)
        return kit.join([post, beam.at(axle)])
    field = kit.joined(
        [
            kit.drum((x, 0, FORK_TOP), (x, 0, z - 0.065), 0.070),
            kit.drum((x - 0.055, 0, z), (0.099, 0, z), 0.063),
            kit.drum((0.038, 0, z), (0.062, 0, z), 0.128, 0.004),
            *(kit.rod(LOWER_SCISSOR - SCISSOR_WAY * 0.062 + SCISSOR_HINGE * out, LOWER_SCISSOR + SCISSOR_HINGE * out, 0.024)
              for out in (-0.036, 0.036)),
            kit.rod((x, 0, z - 0.03), (x, 0, z - 0.095), 0.040, 0.026),
            # A towing eye, forward
            kit.rod((x, 0.04, z - 0.01), (x, 0.108, z - 0.01), 0.038, 0.028),
        ],
        0.032,
    ).cut(kit.drum((x - 0.05, 0.116, z - 0.01), (x + 0.05, 0.116, z - 0.01), 0.012, 0.002), 0.003)
    made = [kit.casting(field, (x - 0.09, -0.15, z - 0.14), (0.12, 0.155, FORK_TOP + 0.02), 0.0070, level.cast(1500), "Gear_White")]
    housing = [(0.062, 0.070), (0.062, 0.152), (0.070, 0.160), (0.092, 0.168), (0.109, 0.168), (0.115, 0.070)]
    made += [
        kit.lathe(housing, "Wheel_Alloy", level.round(34)).at(axle),
        parts.pin(LOWER_SCISSOR, SCISSOR_HINGE, 0.02, 0.008, level),
        kit.lathe([(x - 0.075, 0.030), (x - 0.075, 0.038), (x - 0.055, 0.041)], "Metal_Steel", 14).at(axle),
        kit.lathe([(x - 0.078, 0), (x - 0.078, 0.030), (x - 0.060, 0.030)], "Metal_Steel", 6, crease_degrees=40).at(axle),
    ]
    if level.fine:
        for angle in np.radians(np.arange(8) * 45 + 22.5):
            y, dz = 0.141 * np.cos(angle), 0.141 * np.sin(angle)
            piston = kit.lathe([(0.0, 0.021), (0.034, 0.021), (0.039, 0.014), (0.039, 0)], "Wheel_Alloy", 9)
            made.append(piston.at(kit.along((0.066, y, z + dz), (-1, 0, 0))))
            made.append(parts.bolt((0.0275, y, z + dz), (-1, 0, 0), 0.007, washer=False))
        made.append(parts.bolt_circle((0.038, 0, z), (-1, 0, 0), 0.100, 10, 0.0065, washer=False))
    made += _brake_hoses(level, z)
    return kit.join(made)


def _brake_hoses(level, z):
    """From the strut's lines down past the axle and into the wheel's open side."""
    made = []
    for index, band in ((0, kit.RED), (1, kit.BLUE)):
        angle = BRAKE_LINE_DEGREES[index]
        drop = -STRUT_FOOT + 0.055 + index * 0.035
        lean = 10 * index
        path = [
            on_strut(0.109, angle, drop), on_strut(0.118, angle, drop - 0.07), on_strut(0.165, angle + lean, drop - 0.19),
            on_strut(0.145, angle + lean, drop - 0.33), (STRUT_X + 0.030 - 0.02 * index, 0.105 + 0.012 * index, z + 0.105),
            (0.000, 0.110 - 0.03 * index, z + 0.090 + 0.03 * index), (0.036, 0.100 - 0.045 * index, z + 0.092 + 0.032 * index),
        ]
        made.append(parts.hose(path, 0.0085, level, band))
    if level.fine:
        x = STRUT_X
        made.append(kit.box((0.026, 0.035, 0.05), "Metal_Dark", 0.004).at(kit.along((x - 0.074, -0.005, z + 0.115), (0, 1, 0))))
        made.append(parts.pipe([(x - 0.080, -0.01, z + 0.12), (x - 0.095, -0.03, z + 0.06), (x - 0.080, -0.052, z - 0.02), (0.035, -0.080, z - 0.040)],
                               0.004, level, 0.02))
    return made


def _oleo(level):
    """The bright piston, long enough to stay in its cylinder."""
    foot, r = FORK_TOP - 0.03, PISTON_RADIUS
    profile = [(foot, 0), (foot, r), (-STRUT_FOOT + 0.20, r), (-STRUT_FOOT + 0.20, 0)]
    made = [kit.lathe(profile, "Metal_Chrome", level.round(30))]
    if level.fair:
        made.append(kit.lathe([(FORK_TOP - 0.006, r - 0.001), (FORK_TOP - 0.006, r + 0.012), (FORK_TOP + 0.012, r + 0.012), (FORK_TOP + 0.018, r - 0.001)],
                              "Metal_Steel", level.round(28)))
    return kit.join([made_.moved(STRUT_X) for made_ in made])
