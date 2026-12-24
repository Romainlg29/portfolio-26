"""Where the cockpit's main surfaces stand. Metres, the aircraft's frame."""

import numpy as np
from mathutils import Matrix

from .. import openings, shape
from .solids import basis

EYE = (0.0, 3.74, 1.0)

# --- The hole in the skin and the ledge the canopy's frame closes on ----------
# Below the rim the airframe builds round the hole
LEDGE_DROP = openings.RIM_DEPTH + 0.004
# Nothing above the ledge comes nearer the hole's edge than the frame's bar
CLEAR_OF_FRAME = openings.CANOPY_BAR_WIDTH + 0.006
FRONT_Y = float(openings.CANOPY_SILL[0, 1])
AFT_Y = float(openings.CANOPY_SILL[-1, 1])

# --- Tub --------------------------------------------------------------------
FLOOR_Z = -0.135
FIREWALL_Y = 5.20
CONSOLE_Z = 0.398
CONSOLE_INNER_X = 0.240
CONSOLE_AFT_Y = 3.40
# Where the consoles start to climb to the main panel
RISE_START = (4.185, CONSOLE_Z)
RISE_END = (4.352, 0.484)

# --- Main panel: a cylinder about the pilot's eye ------------------------------
SCREEN_RADIUS = 0.725
SCREEN_SIZE = (0.80, 0.24)
SCREEN_CENTRE_Z = 0.625

# --- Seat: its frame has X right, Y forward out of the backrest, Z up the back -
SEAT_ORIGIN = (0.0, 3.70, 0.25)
SEAT_LEAN_DEGREES = 17.0


def clear_half_width(y):
    """How far from the centre line things above the ledge may stand."""
    return np.maximum(openings.sill_half_width(y) - CLEAR_OF_FRAME, 0.0)


def ledge_z(y):
    """The ledge's height along the hole's edge."""
    y = np.clip(y, AFT_Y, FRONT_Y)
    return shape.upper_z(openings.sill_half_width(y), y) - LEDGE_DROP


def on_cylinder(across, height, radius=SCREEN_RADIUS):
    """A point on the main panel, `across` metres along the screen's arc."""
    angle = np.asarray(across, float) / SCREEN_RADIUS
    return np.stack(
        np.broadcast_arrays(EYE[0] + radius * np.sin(angle), EYE[1] + radius * np.cos(angle), height),
        -1,
    )


def seat_matrix():
    lean = np.radians(SEAT_LEAN_DEGREES)
    forward = (0, np.cos(lean), np.sin(lean))
    return basis(SEAT_ORIGIN, (1, 0, 0), forward)


def console_matrix(x, y, z=CONSOLE_Z):
    """A flat panel's frame on a console: Y forward, Z up."""
    return Matrix.Translation((x, y, z))


def rise_matrix(x, along):
    """A panel's frame on the climb to the main panel, `along` metres up it."""
    (y0, z0), (y1, z1) = RISE_START, RISE_END
    direction = np.array([0, y1 - y0, z1 - z0]) / np.hypot(y1 - y0, z1 - z0)
    return basis(np.array([x, y0, z0]) + direction * along, (1, 0, 0), direction)


RISE_LENGTH = float(np.hypot(RISE_END[0] - RISE_START[0], RISE_END[1] - RISE_START[1]))


def pod_knob_matrix(side):
    """The face of a knob's housing at the pod's end: turned from the eye to
    face aft and a little inboard, as the reference's knobs do."""
    corner = pod_matrix() @ Matrix.Translation((side * 0.176, 0.004, 0.024))
    out = np.array([-0.30 * side, -0.94, 0.17])
    return basis(corner.translation, np.cross((0, 0, 1), out), (0, 0, 1))


def pod_matrix():
    """The small panel below the main screen, tipped to face the eye."""
    middle = np.array([0.0, 4.374, 0.424])
    towards = np.array(EYE) - middle
    towards /= np.linalg.norm(towards)
    # A little flatter than square to the eye: its lower edge clears the knees
    up = np.cross(towards, (1, 0, 0))
    return basis(middle, (1, 0, 0), up)
