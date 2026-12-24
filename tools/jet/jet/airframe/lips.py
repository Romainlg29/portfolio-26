"""The intakes' lips and the nacelles' ends: where a skin turns inside."""

import numpy as np

from .. import openings, shape
from . import atlas, layout, solids

LIP_SKIN = 0.012
# The skin runs on past the duct's start, so that the two overlap unseen
OVERLAP = 0.02


def _corner_places(dense, side):
    """Where on a dense loop the mouth's four corners A, B, C, D come nearest."""
    corners = openings.INTAKE_MOUTH * (side, 1, 1)
    return np.array([np.argmin(np.linalg.norm(dense - corner, axis=1)) for corner in corners])


def _around(points, side):
    """How far round the mouth each lip point is: 0 at corner A, 1 at B, and on."""
    corners = openings.INTAKE_MOUTH[:, :2] * (side, 1)
    best, place = np.full(len(points), np.inf), np.zeros(len(points))
    for index in range(4):
        start, end = corners[index], corners[(index + 1) % 4]
        run = end - start
        share = np.clip((points - start) @ run / (run @ run), 0, 1)
        away = np.linalg.norm(points - start - share[:, None] * run, axis=1)
        nearer = away < best - 1e-9
        best[nearer], place[nearer] = away[nearer], index + share[nearer]
    return np.mod(place, 4)


def _ring(depth, side, around):
    """The duct's loop at a depth, at the same places round it as the lip."""
    count = 2048
    mouth = openings.intake_loop(0.0, side, count)
    corners = _corner_places(mouth, side)
    unrolled = np.append(corners, corners[0] + count).astype(float)
    unrolled[1:] += count * np.cumsum(np.diff(unrolled) < 0)
    unrolled[-1] = unrolled[0] + count
    at = np.round(np.interp(around, np.arange(5), unrolled)).astype(int) % count
    return openings.intake_loop(depth, side, count)[at]


def _mouth_loop(points, skins, side):
    """The lip's edge all round: the cut in the underside, then the chine."""
    a, b = openings.INTAKE_MOUTH[:2, :2] * (side, 1)
    # A run may start or stop a point early, on the chine
    ends = sorted(np.argmin(np.linalg.norm(points - corner, axis=1)) for corner in (a, b))
    points = points[ends[0] : ends[1] + 1]
    outline = skins.outline
    along = (b - a) / np.linalg.norm(b - a)
    offset = outline - a
    at = offset @ along
    off = np.abs(offset[:, 0] * along[1] - offset[:, 1] * along[0])
    between = (off < 1e-5) & (at > 1e-4) & (at < np.linalg.norm(b - a) - 1e-4)
    chine = outline[between][np.argsort(at[between])]
    # The cut ends on the chine at one corner: carry on from there
    if np.linalg.norm(points[-1] - b) < np.linalg.norm(points[-1] - a):
        chine = chine[::-1]
    z = np.concatenate([shape.lower_z(*points.T), np.full(len(chine), -shape.EDGE_HALF_THICKNESS)])
    return np.column_stack([np.vstack([points, chine]), z])


def add_lip(shell, points, skins):
    """From the mouth's edge back to where the duct takes over."""
    side = 1 if points[:, 0].mean() > 0 else -1
    outer = _mouth_loop(points, skins, side)
    loop = outer[:, :2]
    x, y = loop.T
    around = _around(loop, side)
    # The forebody's flank runs on inside without a lip of its own
    flank = np.clip(np.minimum(around - 3, 4 - around) / 0.05, 0, 1)
    skin = -solids.height_normals(shape.lower_z, loop)
    skin[outer[:, 2] > -0.0075] = -solids.UP
    thickness = LIP_SKIN * (1 - flank)[:, None]
    inner = outer - skin * thickness
    rings = [outer]
    if skins.density.bevel_steps:
        # The lip's edge is an arc from the outer skin to the inner
        ahead = np.array([0, 1.0, 0])
        rings.append(outer - skin * thickness * 0.5 + ahead * thickness * 0.6)
    rings.append(inner)
    depths = (0.09, 0.2, 0.32, openings.INTAKE_DUCT_START, openings.INTAKE_DUCT_START + OVERLAP)
    if not skins.density.bevel_steps:
        depths = depths[2:]
    rings += [_ring(depth, side, around) for depth in depths]
    rings = np.array(rings)
    normals = _smooth_normals(rings)
    base = atlas.uv(x, y, False)
    lengths = np.concatenate([np.zeros((1, len(loop))), np.cumsum(np.linalg.norm(np.diff(rings, axis=0), axis=2), 0)])
    # Unrolled up the plain strip: panel lines of the skin above do not belong
    uvs = np.repeat(base[None], len(rings), 0) - np.stack([np.zeros_like(lengths), lengths], -1) / atlas.metres_across() * 0.3
    split = 2 if skins.density.bevel_steps else 1
    solids.strip(shell, rings[: split + 1], normals[: split + 1], uvs[: split + 1], True)
    solids.strip(shell, rings[split:], normals[split:], uvs[split:], True)


def _smooth_normals(rings):
    """Normals of a tube of rings, facing the tube's own middle."""
    around = np.roll(rings, -1, axis=1) - np.roll(rings, 1, axis=1)
    along = np.gradient(rings, axis=0)
    normals = solids.unit(np.cross(around, along))
    middle = rings.mean(1, keepdims=True)
    if (normals[-3] * (middle[-3] - rings[-3])).sum() < 0:
        normals = -normals
    return normals


def add_nacelle_ends(shell, ahead, aft, skins):
    """The wall each nozzle stands out of, and the shroud round the nozzle."""
    y = shape.NACELLE_END_Y
    count = (64, 40, 20)[skins.detail]
    for side in (1, -1):
        rows = []
        for region, height in ((ahead, shape.nacelle_deck_z), (aft, shape.tail_deck_z)):
            on_line = np.abs(region.points[:, 1] - y) < 1e-6
            x = np.unique(np.round(region.points[on_line, 0] * side, 7))
            x = x[(x > -1e-6) & (x < layout.NACELLE_END_X + 1e-6)]
            rows.append(np.column_stack([x, height(side * x, np.full_like(x, y))]))
        top, floor = rows
        _add_end_wall(shell, top, floor, side, count)
        _add_shroud(shell, side, count, skins)


def _add_end_wall(shell, top, floor, side, count):
    """A flat wall from the deck down to the trough, holed for the nozzle."""
    x0, z0 = openings.NOZZLE_AXIS
    radius = openings.NOZZLE_RING_RADIUS
    round_the_hole = x0 + radius * np.sin(np.linspace(-np.pi / 2, np.pi / 2, count // 2 + 1))
    x = np.unique(np.round(np.concatenate([top[:, 0], floor[:, 0], round_the_hole]), 6))
    high, low = np.interp(x, *top.T), np.interp(x, *floor.T)
    half = np.sqrt(np.maximum(radius**2 - (x - x0) ** 2, 0))
    over, under = np.abs(x - x0) <= radius + 1e-6, np.abs(x - x0) >= radius - 1e-6
    for columns, above, below in (
        (over, high, np.minimum(z0 + half, high)),
        (over, np.maximum(z0 - half, low), low),
        (under & (x < x0), high, low),
        (under & (x > x0), high, low),
    ):
        _add_columns(shell, side * x[columns], above[columns], below[columns])


def _add_columns(shell, x, above, below):
    y = np.full_like(x, shape.NACELLE_END_Y)
    rings = np.array([np.column_stack([x, y, z]) for z in (above, below)])
    uvs = np.array([atlas.uv(x, y + 0.3 * r[:, 2], True) for r in rings])
    facing = np.tile([0, -1.0, 0], (2, len(x), 1))
    solids.strip(shell, rings, facing, uvs, False)


def _add_shroud(shell, side, count, skins):
    """A short cowl of its own round the nozzle, its aft edge in saw teeth."""
    x0, z0 = openings.NOZZLE_AXIS
    teeth = 14
    count = teeth * (6 if skins.detail == 0 else 4 if skins.detail == 1 else 2)
    angles = np.linspace(0, 2 * np.pi, count, endpoint=False)
    phase = (angles / (2 * np.pi) * teeth) % 1
    tooth = 0.09 * (1 - np.abs(2 * phase - 1))
    y0 = shape.NACELLE_END_Y
    profile = (
        (0.532, y0 + 0.03, 0), (0.532, y0 - 0.05, 0), (0.527, y0 - 0.12, 1), (0.522, y0 - 0.14, 1),
        (0.514, y0 - 0.14, 1), (0.510, y0 - 0.05, 0), (openings.NOZZLE_RING_RADIUS, y0 + 0.10, 0),
    )
    rings = np.array(
        [
            np.stack(
                [side * x0 + r * np.sin(angles), y - tooth * share, z0 + r * np.cos(angles)], 1
            )
            for r, y, share in profile
        ]
    )
    radial = np.stack([np.sin(angles), np.zeros(count), np.cos(angles)], 1)
    normals = np.array([radial] * 4 + [-radial] * 3)
    uvs = np.array([atlas.uv(side * x0 + 0.5 * (angles / np.pi - 1), ring[:, 1] + 0.35, True) for ring in rings])
    seam = np.arange(count + 1) % count
    rings, normals, uvs = rings[:, seam], normals[:, seam], uvs[:, seam]
    uvs[:, -1] = atlas.uv(np.full(len(rings), side * x0 + 0.5), rings[:, -1, 1] + 0.35, True)
    solids.strip(shell, rings[:4], normals[:4], uvs[:4], False)
    solids.strip(shell, rings[3:5], np.array([[0, -1.0, 0]] * 2)[:, None].repeat(count + 1, 1), uvs[3:5], False)
    solids.strip(shell, rings[4:], normals[4:], uvs[4:], False)
