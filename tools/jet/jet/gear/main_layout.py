"""Where everything on a main leg stands, in the leg's own frame.

The right side's, with the origin on the fold's axis, +X outboard, +Y forward
and +Z up.
"""

import numpy as np
from mathutils import Matrix, Vector

from . import wheels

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
PISTON_RADIUS = 0.061
STRUT_FOOT = 1.40
FORK_TOP = -1.80
SCISSOR_ARM = 0.288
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
UPPER_SCISSOR, LOWER_SCISSOR = (on_strut(0.112, SCISSOR_DEGREES, z) for z in (-1.295, -1.835))
SCISSOR_WAY, SCISSOR_HINGE = out_of_strut(SCISSOR_DEGREES), out_of_strut(SCISSOR_DEGREES + 90)
BRACE_TOP, BRACE_FOOT = on_strut(0.172, BRACE_DEGREES, -0.500), on_strut(0.118, BRACE_DEGREES, -1.10)
BRACE_HINGE = out_of_strut(BRACE_DEGREES + 90)


def stowed(point):
    """Where a point of the strut, in the leg's frame, is with the gear up."""
    turn = Matrix.Rotation(np.radians(STOWED_FOLD_DEGREES), 3, "X") @ Matrix.Rotation(
        -np.radians(STOWED_TWIST_DEGREES), 3, "Z"
    )
    return PIVOT + np.array(turn @ Vector(point))


def turned(degrees):
    """Turns a block's X to point out of the strut."""
    return Matrix.Rotation(np.radians(degrees), 3, "Z")
