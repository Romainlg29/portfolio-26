"""Where everything stands: metres, Blender's frame, the jet's origin at zero.

+Y is the jet's nose, +Z up, +X its right wing. glTF is (x, z, -y).
"""

import math

from mathutils import Matrix, Vector

FLOOR_Z = -2.426

# The room. The jet stands left of its middle, tail to the doors.
CENTER_X = 2.6
HALF_WIDTH = 21.0
WEST_X, EAST_X = CENTER_X - HALF_WIDTH, CENTER_X + HALF_WIDTH
DOORS_Y, BACK_Y = -22.0, 31.0
EAVES_HEIGHT = 12.4
RIDGE_HEIGHT = 14.6

DOOR_LEAF_WIDTH = 9.0
DOOR_HEIGHT = 11.8
# Each leaf slides this far: 1.2 m of daylight between the two
DOOR_TRAVEL = 0.6

# Both rows are on the jet's far side of the visitor, so its near side is dark
STRIP_ROWS_X = (0.5, 4.4)
STRIP_HEIGHT = 6.7
STRIP_WIDTH = 0.16
STRIP_LENGTH = 2.3
STRIP_PITCH = 2.42
STRIP_COUNT = 10
STRIP_FIRST_Y = 3.6

# Flat belly between the weapon bay's door and the main gear's inner door
PANEL_X, PANEL_Y = -0.80, 0.15
PANEL_SIZE = (0.62, 0.54)

# The exhaust tunnel behind the nozzles, on the jet's axis: where its mouth is,
# how wide it is there and at its end, and how far apart its ribs are
TUNNEL_Y, TUNNEL_Z = -12.2, 0.05
TUNNEL_RADIUS, TUNNEL_END_RADIUS = 1.75, 1.18
TUNNEL_LENGTH = 6.1
TUNNEL_RIB_PITCH = 0.7

# The first thing a visitor sees: the jet's axis runs away to the right
VIEW_YAW = math.radians(27.6)
VIEW_FORWARD = Vector((math.sin(VIEW_YAW), -math.cos(VIEW_YAW), 0))
VIEW_RIGHT = Vector((-math.cos(VIEW_YAW), -math.sin(VIEW_YAW), 0))
VIEW_EYE = Vector((-7.4, 20.0, FLOOR_Z + 1.42))


def from_view(right, forward, height=0.0):
    """A point given from where the visitor stands, its height above the floor."""
    point = VIEW_EYE + VIEW_RIGHT * right + VIEW_FORWARD * forward
    return Vector((point.x, point.y, FLOOR_Z + height))


def facing(origin, turn_degrees=0.0):
    """A frame on the floor: +Y away from the visitor, +X to their right.

    Positive turns are to the left, seen from above.
    """
    away = math.atan2(-VIEW_FORWARD.x, VIEW_FORWARD.y)
    turn = Matrix.Rotation(away + math.radians(turn_degrees), 4, "Z")
    return Matrix.Translation(origin) @ turn


# One dim fitting beyond the desk, above every view: it draws the desk's edges
OVERHEAD = from_view(-0.35, 4.3, 4.9)
OVERHEAD_SIZE = (1.5, 0.14)

DESK_HEIGHT = 0.75
DESK_WIDTH, DESK_DEPTH = 1.86, 0.80
DESK_TURN = 20.0
DESK = facing(from_view(-0.44, 2.95), DESK_TURN)
