"""The engines' numbers, on top of what `openings.py` sets.

Along an engine's axis, `along` is metres aft of the nozzle's gimbal. On a
petal, `s` is metres aft of its hinge and `n` metres out from it, at zero.
"""

import numpy as np

from .. import openings

AXIS_X, AXIS_Z = openings.NOZZLE_AXIS
GIMBAL_Y = openings.NOZZLE_GIMBAL_Y
RING_ALONG = GIMBAL_Y - openings.NOZZLE_RING_Y

# How far each part turns, as the reference rig's
PITCH_LIMITS = (-4, 4)
YAW_LIMITS = (-9.5, 9.5)
PETAL_LIMITS = (-5, 20)

# Per level of detail
PETAL_COUNT = (18, 14, 0)
ROUND_SEGMENTS = (72, 40, 26)
# Inside, where it is dark
LINER_SEGMENTS = 44
# Between the travel's ends: where the closed ring of level 2 stands
JOINED_PETAL_DEGREES = 4.0

# The body turns inside the seal on a ball about the gimbal
BALL_RADIUS = 0.470
BALL_INNER_RADIUS = 0.430
LINER_RADIUS = 0.410
RING_SKIN = ((0.10, 0.4592), (0.24, 0.4510), (0.39, 0.4365))
LEAF_START, LEAF_END = 0.375, 0.680
LEAF_RADIUS = (0.4390, 0.4330)

# A petal: its hinge, its outer skin and its inner one
HINGE_ALONG = 0.66
HINGE_RADIUS = 0.422
PETAL_LENGTH = 0.37
PETAL_DROP = 0.169
TIP_THICKNESS = 0.011
CONVERGENT_START = (-0.15, -0.035)
THROAT = (0.15, -0.205)

# The duct narrows to this so that it clears the weapon bay's corner on one
# side and the main wheel well on the other
FAN_RADIUS = 0.35
FAN_Y = openings.ENGINE_FACE_Y

TURBINE_ALONG = -1.05
FLAME_HOLDER_ALONG = -0.537


def turned(s, n, degrees):
    """A petal's point after it opens by an angle: metres aft, metres out."""
    angle = np.radians(degrees)
    return s * np.cos(angle) - n * np.sin(angle), n * np.cos(angle) + s * np.sin(angle)


def radius_at(s, n, degrees):
    """How far from the engine's axis a petal's point stands."""
    return HINGE_RADIUS + turned(s, n, degrees)[1]


def ball_lip():
    """The body's forward lip: between the ball's two skins."""
    return (BALL_RADIUS + BALL_INNER_RADIUS) / 2 - 0.004
