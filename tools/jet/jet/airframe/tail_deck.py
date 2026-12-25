"""The skin aft of the nacelles, folded: every face has normals of its own, so
that light breaks along straight lines and nowhere else."""

import numpy as np

from .. import shape, tail
from . import atlas, solids


def brow_rows(detail):
    """How far beside the brow the vertices run: a broken edge close up."""
    return (-tail.BROW_HALF_WIDTH, tail.BROW_HALF_WIDTH) if detail == 0 else (0.0,)


def lines(detail):
    """The folds, right half, as lines the sheet must have edges on."""
    yield tail.line_points()
    yield from tail.brow_lines(brow_rows(detail), (25, 13, 5)[detail])


def _bank_z(x, y):
    return tail.bank_z(np.asarray(x, float), np.asarray(y, float), shape.nacelle_deck_z, shape.lower_z)


def add(shell, region, detail):
    """The deck's faces, each split from its neighbours."""
    half = max(brow_rows(detail))

    def outboard(at):
        x, y = at.T
        closing = np.clip((y - tail.LINE[0, 1]) / 0.10, 0, 1)
        return (np.abs(x) - tail.brow_x(y)) / np.maximum(closing, 1e-6)

    def in_tooth(at):
        return (tail.ahead_of_line(*at.T) < 0) & (outboard(at) < -half)

    solids.add_skin(shell, region.select(lambda at: outboard(at) > half), shape.nacelle_deck_z, True)
    solids.add_skin(shell, region.select(lambda at: (outboard(at) < -half) & ~in_tooth(at)), _bank_z, True)
    _add_teeth(shell, region.select(in_tooth))
    if half:
        _add_brow(shell, region.select(lambda at: np.abs(outboard(at)) <= half))


def _add_brow(shell, region):
    """The broken edge: half way between the faces it lies between."""
    x, y = region.points.T
    lean = [solids.height_normals(each, region.points) for each in (shape.nacelle_deck_z, _bank_z)]
    points = np.column_stack([x, y, shape.tail_deck_z(x, y)])
    shell.add(points, lean[0] + lean[1], atlas.uv(x, y, True), region.triangles)


def _add_teeth(shell, region):
    corners = region.points[region.triangles]
    middle = corners.mean(1)
    which = tail.tooth_at(*middle.T) + 100 * (middle[:, 0] < 0)
    for tooth in np.unique(which):
        used, triangles = np.unique(region.triangles[which == tooth], return_inverse=True)
        x, y = region.points[used].T
        points = np.column_stack([x, y, shape.tail_deck_z(x, y)])
        shell.add(points, np.tile(_flat_normal(points), (len(points), 1)), atlas.uv(x, y, True), triangles.reshape(-1, 3))


def _flat_normal(points):
    """The upward normal of the plane nearest to some points."""
    normal = np.linalg.svd(points - points.mean(0))[2][-1]
    return normal * np.sign(normal[2])
