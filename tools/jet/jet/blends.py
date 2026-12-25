"""How heights and lines are eased into one another."""

import numpy as np


def smooth_step(low, high, value):
    t = np.clip((value - low) / (high - low), 0, 1)
    return t * t * t * (t * (6 * t - 15) + 10)


def soft_max(a, b, radius):
    """The larger of two heights, with a fillet of this radius between them."""
    blend = np.maximum(radius - np.abs(a - b), 0) / radius
    return np.maximum(a, b) + blend**3 * radius / 6


def soft_min(a, b, radius):
    return -soft_max(-a, -b, radius)


def distance_inside(x, y, start, end):
    """How far a point is to the right of a line, metres."""
    (x0, y0), (x1, y1) = start, end
    length = np.hypot(x1 - x0, y1 - y0)
    return ((x - x0) * (y1 - y0) - (y - y0) * (x1 - x0)) / length
