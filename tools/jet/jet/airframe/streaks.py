"""What seeps out of the skin's openings, and is blown aft over the paint."""

import numpy as np

from .. import openings
from .drawing import dense

OPENED_BELOW = ("Bay", "NoseGear", "NoseGearAft", "MainGear", "MainGearIn", "Ladder")


def leaking(upper, random):
    """Places on the aft edges of what opens, where its hinges and jacks seep."""
    names = ("Gun", "Airbrake") if upper else OPENED_BELOW
    for name in names:
        find = openings.well_outline if name in ("Gun", "Airbrake") else openings.door_outline
        outline = dense(np.vstack([find(name), find(name)[:1]]), 0.02)
        aft = outline[outline[:, 1] < np.quantile(outline[:, 1], 0.2)]
        for place in aft[random.integers(0, len(aft), 4)]:
            yield place
            yield place * (-1, 1)


def bleed(drawing, start, upper, random, strength):
    """What seeps from a joint and is blown aft."""
    x, y = start
    for _ in range(random.integers(1, 4)):
        length = random.uniform(0.10, 0.45)
        x0 = x + random.normal(0, 0.03)
        steps = np.linspace(0, 1, 6)
        points = np.stack([x0 + np.cumsum(random.normal(0, 0.004, 6)), y - steps * length], 1)
        for k in range(5):
            value = int(255 * strength * (1 - k / 5) * random.uniform(0.5, 1))
            drawing.line(points[k : k + 2], upper, 0.010 + 0.012 * k / 5, value)
