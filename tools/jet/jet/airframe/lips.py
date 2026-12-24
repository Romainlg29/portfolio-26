"""The intakes' lips and the nacelles' ends: where a skin turns inside."""

import numpy as np

from .. import openings, shape
from . import atlas, layout, solids

# The lips are plates this thick, their edges broken by a small bevel. The
# teeth's roots are this far ahead of where the inside is a smooth ring
LIP_THICKNESS = 0.020
LIP_BEVEL = 0.004
TEETH_END = 0.030


def _corner_places(dense, side):
    """Where on a dense loop the mouth's four corners A, B, C, D come nearest."""
    corners = openings.INTAKE_MOUTH * (side, 1, 1)
    return np.array([np.argmin(np.linalg.norm(dense - corner, axis=1)) for corner in corners])


def _around(points, side):
    """How far round the mouth each lip point is: 0 at corner A, 1 at B, and on."""
    corners = openings.INTAKE_MOUTH[:, :2] * (side, 1)
    on_chine = points[:, 2] > -0.0075
    best, place = np.full(len(points), np.inf), np.zeros(len(points))
    for index in range(4):
        start, end = corners[index], corners[(index + 1) % 4]
        run, offset = end - start, points[:, :2] - start
        # A tooth stands straight ahead of its root: its place is its span's
        share = offset[:, 0] / run[0] if index in (1, 2) else offset @ run / (run @ run)
        share = np.clip(share, 0, 1)
        away = np.linalg.norm(offset - share[:, None] * run, axis=1)
        belongs = on_chine == (index == 0)
        if index == 3:
            # The forebody's side is a clean line, whatever tooth comes near it
            belongs &= away < 2e-3
        away = np.where(belongs, away, away + 10)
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
    # Straight, so more points than the outline has open no crack
    count = max(int(np.linalg.norm(b - a) / skins.density.longest_edge), 2)
    chine = np.vstack([outline[between], a + np.linspace(0, 1, count + 1)[1:-1, None] * (b - a)])
    chine = chine[np.argsort((chine - a) @ along)]
    # The cut ends on the chine at one corner: carry on from there
    if np.linalg.norm(points[-1] - b) < np.linalg.norm(points[-1] - a):
        chine = chine[::-1]
    z = np.concatenate([shape.lower_z(*points.T), np.full(len(chine), -shape.EDGE_HALF_THICKNESS)])
    return np.column_stack([np.vstack([points, chine]), z])


def add_lip(shell, points, skins):
    """From the mouth's edge back to the ring the duct is welded to."""
    side = 1 if points[:, 0].mean() > 0 else -1
    outer = _mouth_loop(points, skins, side)
    around = _around(outer, side)
    skin = -solids.height_normals(shape.lower_z, outer[:, :2])
    on_chine = outer[:, 2] > -0.0075
    skin[on_chine] = -solids.UP
    # Only the outer and the lower lip are plates: the roof's edge is the
    # chine's, and the forebody's flank runs on inside
    plate = np.clip(np.minimum(around - 1, 3 - around) / 0.05, 0, 1)[:, None]
    inner = outer - skin * LIP_THICKNESS * plate
    _add_plate_edge(shell, outer, skin, plate, LIP_BEVEL if skins.density.bevel_steps else 0.0)
    smooth = inner - np.outer(_tooth_advance(outer, side) + TEETH_END * plate[:, 0], (0, 1, 0))
    _add_flat(shell, np.array([inner, smooth]), -skin)
    depths = (0.12, 0.22, 0.34)[0 if skins.detail == 0 else skins.detail :]
    rings = np.array([smooth] + [_ring(depth, side, around) for depth in depths])
    normals = _smooth_normals(rings)
    _add_flat(shell, rings, normals)
    _weld(shell, rings[-1], normals[-1], around, side, skins.detail)


def _tooth_advance(points, side):
    """How far a point of the lip's edge stands ahead of its teeth's roots."""
    advance = np.zeros(len(points))
    corners = openings.INTAKE_MOUTH[:, :2] * (side, 1)
    around = _around(points, side)
    for index in (1, 2):
        (x0, y0), (x1, y1) = corners[index], corners[index + 1]
        on = (around > index) & (around < index + 1)
        root = y0 + (points[:, 0] - x0) * (y1 - y0) / (x1 - x0)
        advance = np.where(on, np.maximum(points[:, 1] - root, 0), advance)
    return advance


def _add_plate_edge(shell, outer, skin, plate, bevel):
    """The teeth's edge: flat, with its two corners broken. Every stretch has
    vertices of its own, or the light would run round the teeth's points."""
    after, before = np.roll(outer, -1, axis=0), np.roll(outer, 1, axis=0)
    ahead = _edge_normals(after - outer, skin)
    behind = _edge_normals(outer - before, skin)
    mitre = solids.unit(ahead + behind)
    out = mitre / np.maximum((mitre * ahead).sum(1), 0.5)[:, None]
    strips = ((0, 1, 1.0), (1, 2, 0.0), (2, 3, -1.0)) if bevel else ((1, 2, 0.0),)
    bevel, thick = bevel * plate, LIP_THICKNESS * plate
    rows = np.array(
        [outer, outer + out * bevel - skin * bevel, outer + out * bevel - skin * (thick - bevel), outer - skin * thick]
    )
    for low, high, lean in strips:
        quads = np.stack([rows[low], np.roll(rows[low], -1, 0), np.roll(rows[high], -1, 0), rows[high]], 1)
        facing = solids.unit(ahead + lean * skin)[:, None].repeat(4, 1)
        keep = (plate[:, 0] + np.roll(plate[:, 0], -1)) > 0
        _add_quads(shell, quads[keep], facing[keep])


def _edge_normals(run, skin):
    """Out of the plate, square to a stretch of its edge."""
    normal = solids.unit(np.cross(run, skin))
    return np.where(normal[:, 1:2] < 0, -normal, normal)


def _add_quads(shell, quads, facing):
    corners = quads.reshape(-1, 3)
    faces = np.arange(len(corners)).reshape(-1, 4)
    shell.add(corners, facing.reshape(-1, 3), _plain(corners), faces)


def _add_flat(shell, rings, normals):
    if normals.ndim == 2:
        normals = np.repeat(normals[None], len(rings), 0)
    uvs = _plain(rings.reshape(-1, 3)).reshape(*rings.shape[:2], 2)
    solids.strip(shell, rings, normals, uvs, True)


def _plain(points):
    """A place in the atlas without panel lines, by where a point stands."""
    low, high = atlas.plain_strip()
    across = (points[:, 2] + np.abs(points[:, 0])) / atlas.metres_across()
    along = points[:, 1] / atlas.metres_across()
    return np.stack([0.3 + across, np.clip((low + high) / 2 - 0.18 + along, low + 0.002, high)], 1)


def _weld(shell, last, normals, around, side, detail):
    """A band from the lip's own vertices to the ring's, which are fewer."""
    ring = openings.intake_ring(side, detail)
    dense = openings.intake_loop(openings.INTAKE_DUCT_START + openings.INTAKE_LIP_LAP, side, 2048)
    nearest = np.linalg.norm(dense[None] - ring[:, None], axis=2).argmin(1)
    corners = _corner_places(openings.intake_loop(0.0, side, 2048), side).astype(float)
    corners = np.append(corners, corners[0] + 2048)
    corners[1:4] += 2048 * (corners[1:4] < corners[0])
    at = np.interp((nearest - corners[0]) % 2048 + corners[0], corners, np.arange(5)) % 4
    if side * (np.roll(np.unwrap(around, period=4), -1) - np.unwrap(around, period=4))[:-1].sum() * side < 0:
        last, normals, around = last[::-1], normals[::-1], around[::-1]
    first, start = np.argmin(around), np.argmin(at)
    last, normals, around = (np.roll(each, -first, axis=0) for each in (last, normals, around))
    ring, at = np.roll(ring, -start, axis=0), np.roll(at, -start)
    if (at[1:] < at[:-1]).sum() > len(at) / 2:
        ring, at = np.roll(ring[::-1], 1, axis=0), np.roll(at[::-1], 1)
    ring_normals = normals[np.abs(at[:, None] - around[None]).argmin(1)]
    count, other = len(last), len(ring)
    faces, i, j = [], 0, 0
    while i < count or j < other:
        next_i = around[i + 1] if i + 1 < count else 4 + around[0] if i < count else 9
        next_j = at[j + 1] if j + 1 < other else 4 + at[0] if j < other else 9
        if next_i <= next_j:
            faces.append((i % count, (i + 1) % count, count + j % other))
            i += 1
        else:
            faces.append((i % count, count + (j + 1) % other, count + j % other))
            j += 1
    points = np.vstack([last, ring])
    shell.add(points, np.vstack([normals, ring_normals]), _plain(points), faces)


def _smooth_normals(rings):
    """Normals of a tube of rings, facing the tube's own middle."""
    around = np.roll(rings, -1, axis=1) - np.roll(rings, 1, axis=1)
    along = np.gradient(rings, axis=0)
    normals = solids.unit(np.cross(around, along))
    middle = rings.mean(1, keepdims=True)
    if (normals * (middle - rings)).sum() < 0:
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
