"""How a hose hangs from the jet's belly and lands on the floor.

Its weight makes a catenary, whose bend is tightest where it lands: there its
radius is its sideways pull over its weight. Its plug points straight down, and
being stiff the hose needs a hand's width to turn into that.
"""

import math
from dataclasses import dataclass

import numpy

STIFF_METERS = 0.13
STEP_METERS = 0.01


@dataclass(frozen=True)
class Hang:
    """`floor_radius` is its tightest bend, `heading` its way out in degrees.

    A heading is 0 towards the jet's nose and 90 towards its left wing.
    """

    floor_radius: float
    heading: float


def _profile(length, floor_radius):
    """How far along the floor and how high each step is, from where it lands."""
    along = numpy.linspace(0, length, max(2, round(length / STEP_METERS)))
    left_over = math.pi / 2 - math.atan(length / floor_radius)
    slope = numpy.arctan(along / floor_radius) + left_over * numpy.exp((along - length) / STIFF_METERS)
    steps = numpy.diff(along)
    middle = (slope[1:] + slope[:-1]) / 2
    out = numpy.concatenate([[0], numpy.cumsum(numpy.cos(middle) * steps)])
    up = numpy.concatenate([[0], numpy.cumsum(numpy.sin(middle) * steps)])
    return out, up


def _length_for(height, floor_radius):
    low, high = height, height * 4
    for _ in range(40):
        middle = (low + high) / 2
        is_short = _profile(middle, floor_radius)[1][-1] < height
        low, high = (middle, high) if is_short else (low, middle)
    return high


def _way_out(heading):
    turn = math.radians(heading)
    return numpy.array((-math.sin(turn), math.cos(turn), 0.0))


def hanging(plug, lowest, hang):
    """From where it lands, its middle at `lowest`, up into its plug."""
    plug = numpy.asarray(plug, dtype=float)
    height = plug[2] - lowest
    out, up = _profile(_length_for(height, hang.floor_radius), hang.floor_radius)
    points = plug + (out[-1] - out)[:, None] * _way_out(hang.heading)
    points[:, 2] = lowest + up
    return points


def lying(run, landing, heading, steps=80):
    """Over the floor from a run's end to where the hose lands, without a corner."""
    start, before = run[-1], run[-4]
    leaving = (start - before) / numpy.linalg.norm(start - before)
    reach = numpy.linalg.norm(landing - start) * 0.42
    corners = numpy.stack([start, start + leaving * reach, landing + _way_out(heading) * reach, landing])
    share = numpy.linspace(0, 1, steps)[:, None]
    weights = numpy.hstack([
        (1 - share) ** 3, 3 * share * (1 - share) ** 2, 3 * share**2 * (1 - share), share**3,
    ])
    return weights @ corners


def tightest_bend(points):
    """The smallest radius of the circles through points a few steps apart."""
    a, b, c = points[:-8], points[4:-4], points[8:]
    sides = [numpy.linalg.norm(p - q, axis=1) for p, q in ((a, b), (b, c), (a, c))]
    area = numpy.linalg.norm(numpy.cross(b - a, c - a), axis=1) / 2
    return float((sides[0] * sides[1] * sides[2] / numpy.maximum(4 * area, 1e-9)).min())
