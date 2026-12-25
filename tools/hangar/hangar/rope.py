"""How a heavy cable comes to rest: a chain of points under gravity.

Position based: each step moves the points by their weight, then puts right
their spacing, their stiffness, the floor, and each other's thickness.
"""

from dataclasses import dataclass

import numpy

GRAVITY = 9.81
STEP_SECONDS = 1 / 60
PASSES = 24
DAMPING = 0.94
FLOOR_GRIP = 0.12
# Neighbours this many points apart are held away from each other, which is bending
BEND_SPANS = (2, 4, 8)


@dataclass
class Rope:
    """A path to start from. The first and last `held` points never move."""

    path: numpy.ndarray
    radius: float
    held: int = 3
    stiffness: float = 0.5


def resampled(path, count):
    """A path in equal steps."""
    path = numpy.asarray(path, dtype=float)
    lengths = numpy.linalg.norm(numpy.diff(path, axis=0), axis=1)
    along = numpy.concatenate([[0], numpy.cumsum(lengths)])
    places = numpy.linspace(0, along[-1], count)
    return numpy.stack([numpy.interp(places, along, path[:, i]) for i in range(3)], axis=1)


def _hold_distance(points, weights, span, rest, strength, only_push):
    """Bring points a span apart to their distance, in groups that share none."""
    for start in range(2 * span):
        first = numpy.arange(start, points.shape[1] - span, 2 * span)
        if not len(first):
            continue
        second = first + span
        gap = points[:, second] - points[:, first]
        distance = numpy.linalg.norm(gap, axis=2, keepdims=True)
        error = distance - rest[:, None, None]
        if only_push:
            error = numpy.minimum(error, 0)
        share = weights[:, first] + weights[:, second]
        move = gap / numpy.maximum(distance, 1e-9) * error * strength / numpy.maximum(share, 1)[..., None]
        points[:, first] += move * weights[:, first, None]
        points[:, second] -= move * weights[:, second, None]


def _keep_apart(points, weights, radii):
    """Push the points of different ropes out of each other."""
    ropes, count, _ = points.shape
    flat = points.reshape(-1, 3)
    owner = numpy.repeat(numpy.arange(ropes), count)
    reach = numpy.repeat(radii, count)
    for rope in range(ropes):
        others = numpy.flatnonzero(owner > rope)
        if not len(others):
            continue
        gap = flat[others][None] - points[rope][:, None]
        distance = numpy.linalg.norm(gap, axis=2)
        near = distance < (radii[rope] + reach[others])[None]
        mine, theirs = numpy.nonzero(near)
        if not len(mine):
            continue
        apart = distance[mine, theirs][:, None]
        depth = (radii[rope] + reach[others[theirs]])[:, None] - apart
        push = gap[mine, theirs] / numpy.maximum(apart, 1e-6) * depth * 0.5
        numpy.add.at(points[rope], mine, -push * weights[rope, mine, None] * 0.5)
        numpy.add.at(flat, others[theirs], push * weights.ravel()[others[theirs], None] * 0.5)


def _eased(points, held, passes=30):
    """Without the small kinks the floor's grip leaves in a chain."""
    for _ in range(passes):
        middle = (points[:, :-2] + 2 * points[:, 1:-1] + points[:, 2:]) / 4
        points[:, held:-held] = middle[:, held - 1 : -held + 1]
    return points


def settle(ropes, floor_z, steps=420, slack=1.004):
    """The ropes at rest, all with as many points as the first."""
    points = numpy.stack([rope.path for rope in ropes]).copy()
    radii = numpy.array([rope.radius for rope in ropes])
    stiffness = float(numpy.mean([rope.stiffness for rope in ropes]))
    weights = numpy.ones(points.shape[:2])
    for index, rope in enumerate(ropes):
        weights[index, : rope.held] = weights[index, -rope.held :] = 0
    spacing = numpy.linalg.norm(numpy.diff(points, axis=1), axis=2).mean(axis=1) * slack
    lowest = floor_z + radii[:, None]
    before = points.copy()
    for step in range(steps):
        moved = points + (points - before) * DAMPING * weights[..., None]
        moved[..., 2] -= GRAVITY * STEP_SECONDS**2 * weights
        before, points = points, moved
        for _ in range(PASSES):
            for span in BEND_SPANS:
                _hold_distance(points, weights, span, spacing * span * 0.985, stiffness, True)
            _hold_distance(points, weights, 1, spacing, 1.0, False)
            points[..., 2] = numpy.where(weights > 0, numpy.maximum(points[..., 2], lowest), points[..., 2])
        if step % 4 == 0:
            _keep_apart(points, weights, radii)
        resting = (points[..., 2] <= lowest + 0.002) & (weights > 0)
        slide = points[..., :2] - before[..., :2]
        points[..., :2] = numpy.where(resting[..., None], before[..., :2] + slide * FLOOR_GRIP, points[..., :2])
    return _eased(points, max(rope.held for rope in ropes))
