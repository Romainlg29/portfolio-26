"""The hoses, brake lines, wires and labels of a main leg.

Each group belongs to the part that carries it: the trunnion's end at the
swivel, the strut's at the boxes and unions, and the fork's hang from there
down, long enough for the leg to stretch.
"""

import numpy as np

from . import dressing, kit, parts
from .main_layout import STRUT_FOOT, STRUT_RADIUS, STRUT_X, on_strut, out_of_strut

BRAKE_LINE_DEGREES = (82, 98)
LOOM_DEGREES = 152
# Round the strut's front outboard side: where, the hose's radius, its band
BUNDLE = ((28, 0.0100, None), (43, 0.0085, kit.RED), (57, 0.0085, kit.BLUE), (69, 0.0070, None))
# Where the same hoses leave the head, which stands off the strut's own axis: far
# enough forward to pass the folding jack once the strut has turned
HEAD_DEGREES = (93, 103, 112, 120)
HEAD_RADIUS = 0.100
CLIPPED_Z = (-0.70, -0.88, -1.045)
BOX_DEGREES, BOX_Z, BOX_SIZE = 48, -1.150, (0.080, 0.092, 0.040)
SWIVEL = np.array((-0.018, 0.112, -0.292))
UNDER_BOX_Z = BOX_Z - BOX_SIZE[0] / 2 - 0.008


def on_trunnion(level):
    """From the well to a swivel on the sleeve, which folds but does not turn."""
    if not level.fair:
        return []
    made = [kit.box((0.120, 0.034, 0.046), "Gear_White", 0.004).tinted((0.6, 0.6, 0.58)).moved(*SWIVEL)]
    if not level.fine:
        return made
    for index, (_, radius, band) in enumerate(BUNDLE):
        x = SWIVEL[0] + (1.5 - index) * 0.027
        path = [(x, 0.118, -0.262), (x, 0.124, -0.18), (x * 1.1, 0.112, -0.08), (x * 1.3, 0.085, 0.0), (x * 1.5, 0.045, 0.072)]
        made.append(dressing.hose(path, radius, level, (1,), [(0, 1, 0)] * 5, band, False))
    return made


def on_strut_front(level):
    """All the turning cylinder carries, from the swivel to the brake's unions."""
    if not level.fair:
        return []
    made = _bundle(level) + _brake_lines(level)
    away = out_of_strut(BOX_DEGREES)
    made.append(dressing.junction_box(on_strut(STRUT_RADIUS + BOX_SIZE[2] / 2 + 0.002, BOX_DEGREES, BOX_Z), away, (0, 0, 1),
                                      BOX_SIZE, level))
    if level.fine:
        made += _loom(level) + _placards()
    return made


def _bundle(level):
    made = []
    for (degrees, radius, band), head in zip(BUNDLE, HEAD_DEGREES):
        if not level.fine and radius < 0.008:
            continue
        near, off = STRUT_RADIUS + radius + 0.005, np.radians(head)
        round_head = np.array((np.cos(off), np.sin(off), 0))
        away = out_of_strut(degrees)
        path = [round_head * (HEAD_RADIUS + 0.012) + (0, 0, -0.330), round_head * (HEAD_RADIUS + 0.020) + (0, 0, -0.45)]
        path += [on_strut(near + 0.010, degrees, -0.60), *(on_strut(near, degrees, z) for z in CLIPPED_Z)]
        # They close up to go into the box
        into = BOX_DEGREES + (degrees - BOX_DEGREES) * 0.75
        path.append(on_strut(STRUT_RADIUS + 0.020, into, BOX_Z + BOX_SIZE[0] / 2 + 0.006))
        made.append(dressing.hose(path, radius, level, (3, 4), [away] * len(path), band, level.fine, 3))
    return made


def _brake_lines(level):
    """Two rigid lines down the strut's front, clipped to it."""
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
        made.append(parts.clipped_line(points, 0.0062, level, out_of_strut(angle), 0.17, band=band))
    return made


def _loom(level):
    r = STRUT_RADIUS
    path = [on_strut(r + out, LOOM_DEGREES, z)
            for out, z in ((0.032, -0.43), (0.016, -0.54), (0.013, -0.80), (0.013, -1.06), (0.028, -1.25), (0.027, -1.34))]
    away = out_of_strut(LOOM_DEGREES)
    return [parts.loom(path, 0.0095, level),
            parts.fitting(path[-1], path[-1] - path[-2], 0.0095, level),
            *(parts.clip(on_strut(r + 0.013, LOOM_DEGREES, z), (0, 0, 1), away, 0.0095, level) for z in (-0.62, -0.84, -1.04))]


def _placards():
    r, up = STRUT_RADIUS + 0.0008, (0, 0, 1)
    return [
        dressing.placard(on_strut(r, degrees, z), out_of_strut(degrees), up, height, width, color, rows)
        for degrees, z, height, width, color, rows in (
            (0, -0.86, 0.085, 0.050, dressing.CREAM, 6), (-24, -0.80, 0.030, 0.044, dressing.WARNING, 2),
            (196, -0.84, 0.075, 0.050, dressing.CREAM, 5), (118, -0.72, 0.028, 0.040, dressing.WARNING, 2),
        )
    ]


def on_fork(level, axle_z):
    """Down past the axle to the brakes, in the wheel's open side."""
    made = _brake_hoses(level, axle_z) + _box_hoses(level, axle_z)
    if level.fine:
        x, z = STRUT_X, axle_z
        made.append(kit.box((0.026, 0.035, 0.05), "Metal_Dark", 0.004).at(kit.along((x - 0.074, -0.005, z + 0.115), (0, 1, 0))))
        made.append(parts.pipe([(x - 0.080, -0.01, z + 0.12), (x - 0.095, -0.03, z + 0.06), (x - 0.080, -0.052, z - 0.02), (0.035, -0.080, z - 0.040)],
                               0.004, level, 0.02))
        made.append(dressing.shackle((x, 0.118, z - 0.010), (1, 0, 0), (0, 0.75, -0.65), 0.040, level))
    return made


def _brake_hoses(level, axle_z):
    made = []
    for index, band in ((0, kit.RED), (1, kit.BLUE)):
        angle, lean = BRAKE_LINE_DEGREES[index], 10 * index
        drop = -STRUT_FOOT + 0.055 + index * 0.035
        path = [
            on_strut(0.109, angle, drop), on_strut(0.120, angle, drop - 0.08), on_strut(0.165, angle + lean, drop - 0.22),
            on_strut(0.145, angle + lean, drop - 0.39), (STRUT_X + 0.030 - 0.02 * index, 0.105 + 0.012 * index, axle_z + 0.105),
            (0.000, 0.110 - 0.03 * index, axle_z + 0.090 + 0.03 * index), (0.036, 0.100 - 0.045 * index, axle_z + 0.092 + 0.032 * index),
        ]
        made.append(dressing.hose(path, 0.0085, level, band=band))
    return made


def _box_hoses(level, axle_z):
    """From the box, round the front of the tyre: the wheel's sensors and the
    second brake circuit."""
    top = STRUT_RADIUS + 0.021
    circuit = [
        on_strut(top, 62, UNDER_BOX_Z), on_strut(top + 0.022, 64, UNDER_BOX_Z - 0.10), on_strut(0.150, 82, -1.47),
        on_strut(0.158, 100, -1.63), on_strut(0.150, 112, axle_z + 0.20), (STRUT_X + 0.010, 0.140, axle_z + 0.06),
        (0.000, 0.146, axle_z + 0.030), (0.040, 0.134, axle_z + 0.035),
    ]
    sensor = [
        on_strut(top, 36, UNDER_BOX_Z), on_strut(top + 0.020, 42, UNDER_BOX_Z - 0.10), on_strut(0.112, 72, -1.45),
        on_strut(0.100, 118, -1.62), on_strut(0.098, 152, axle_z + 0.20), on_strut(0.090, 172, axle_z + 0.12),
    ]
    made = [dressing.hose(circuit, 0.0080, level, band=kit.AMBER)]
    if level.fine:
        made.append(dressing.hose(sensor, 0.0065, level))
    return made
