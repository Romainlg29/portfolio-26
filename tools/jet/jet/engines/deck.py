"""The heat shield in the tail deck's troughs, under the nozzles."""

import numpy as np

from .. import shape
from . import atlas, finish
from . import numbers as eng
from .nozzle import put
from .surface import Surface

HALF_ANGLE = np.radians(50)
FRONT_Y = eng.GIMBAL_Y - eng.RING_ALONG - 0.025
AFT_MARGIN = 0.13
TEETH = 7
TOOTH = 0.055
LIFT = 0.006
PLATE_UV = atlas.Rect(0.0, 0.0, 1.0, 1.0)


def build(root, side, detail):
    name = "R" if side > 0 else "L"
    put(f"AIRFRAME_NozzleTrough_{name}", _shield(side, detail), root)


def _shield(side, detail):
    """A thin plate that follows the skin, with a toothed aft edge."""
    columns = TEETH * (4, 2, 2)[detail] + 1
    rows = (16, 8, 3)[detail]
    across = np.linspace(-1, 1, columns)
    radius = shape.NACELLE_Z - shape.upper_z(eng.AXIS_X, FRONT_Y)
    x = eng.AXIS_X + radius * np.sin(across * HALF_ANGLE)
    phase = (across + 1) / 2 * TEETH % 1
    tooth = TOOTH * np.abs(2 * phase - 1)
    aft = shape.trailing_edge_y(x) + AFT_MARGIN + tooth
    share = np.linspace(0, 1, rows)[:, None]
    y = FRONT_Y + share * (aft - FRONT_Y)
    x = np.broadcast_to(x, y.shape)
    points = np.stack([side * x, y, shape.upper_z(x, y) + LIFT], axis=-1)
    uv = PLATE_UV.at(0.5 + 0.5 * across[None], (FRONT_Y - y) / 1.45)
    surface = Surface()
    surface.grid(points, uv, (0, 0, 1))
    if detail < 2:
        edges = (
            ((0, slice(None)), (0, 1, 0)),
            ((-1, slice(None)), (0, -1, 0)),
            ((slice(None), 0), (-side, 0, 0)),
            ((slice(None), -1), (side, 0, 0)),
        )
        for edge, facing in edges:
            line = points[edge]
            surface.grid(np.stack([line, line - (0, 0, 2 * LIFT)]), np.stack([uv[edge]] * 2), facing)
    return surface.build("AIRFRAME_NozzleTrough", finish.deck_shield())
