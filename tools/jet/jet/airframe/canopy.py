"""The canopy: one frame with a bow, two panes, on an aft hinge."""

import numpy as np

from .. import openings, rig, shape
from . import atlas, layout, sheet, solids
from .solids import Shell, unit

GLASS = "Canopy_Glass_Gold"
SEAL = "Cockpit_Rubber"
LINER = "Cockpit_Interior"
GLASS_THICKNESS = 0.014
FRAME_DEPTH = 0.034
SEAL_GAP = 0.004
BOW_HALF_WIDTH = 0.030
FRONT_Y, AFT_Y = 5.994, openings.CANOPY_SILL[-1, 1] + SEAL_GAP


def _point(share, y, lift=0.0):
    """The canopy's skin, drawn in from the sill by the seal's gap."""
    placed = shape.canopy_point(share, y)
    half = np.maximum(shape.canopy_point(np.ones_like(share), y)[..., 0], 1e-3)
    placed[..., 0] *= np.maximum(half - SEAL_GAP, 0.3 * half) / half
    if lift:
        placed = placed + _normal(share, y) * lift
    return placed


def _normal(share, y):
    step = 2e-3
    ahead, behind = np.minimum(share + step, 1), np.maximum(share - step, -1)
    across = _point(ahead, y) - _point(behind, y)
    along = _point(share, y + step) - _point(share, y - step)
    return unit(np.cross(across, along))


def _bar_share(y):
    """The share across at which the sill's bar gives way to glass."""
    shares = np.linspace(0, 1, 200)
    out = []
    for each in np.atleast_1d(y):
        section = _point(shares, np.full(200, each))
        length = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(section, axis=0), axis=1))])
        out.append(np.interp(length[-1] - openings.CANOPY_BAR_WIDTH, length, shares))
    return np.array(out)


def _bow(share):
    """The bow's station: it leans back towards its crown."""
    return openings.CANOPY_BOW_Y + 0.10 * np.abs(share) ** 1.6


def _aft_edge(share):
    return 2.93 + 0.30 * np.abs(share) ** 1.4


def _solve_edge(edge):
    """Where an edge across meets the sill's bar: its share and station."""
    share = 0.9
    for _ in range(12):
        share = float(_bar_share(edge(share))[0])
    return share


def panes(count):
    """The windscreen's and the aft pane's outlines as (share, y)."""
    windscreen_foot = _solve_edge(lambda s: _bow(s) + BOW_HALF_WIDTH)
    shares = np.linspace(-windscreen_foot, windscreen_foot, count)
    aft_line = np.stack([shares, _bow(shares) + BOW_HALF_WIDTH], 1)
    y = np.linspace(aft_line[-1, 1], 5.90, count)[1:]
    bar = _bar_share(y)
    side = np.stack([bar, y], 1)[bar > 0.12]
    tip = np.array([[0.0, side[-1, 1] + 0.02]])
    windscreen = np.vstack([aft_line, side, tip, side[::-1] * (-1, 1)])
    front_foot = _solve_edge(lambda s: _bow(s) - BOW_HALF_WIDTH)
    back_foot = _solve_edge(_aft_edge)
    shares = np.linspace(-back_foot, back_foot, count)
    back = np.stack([shares, _aft_edge(shares)], 1)
    y = np.linspace(_aft_edge(back_foot), _bow(front_foot) - BOW_HALF_WIDTH, count)[1:-1]
    side = np.stack([_bar_share(y), y], 1)
    shares = np.linspace(front_foot, -front_foot, count)
    front = np.stack([shares, _bow(shares) - BOW_HALF_WIDTH], 1)
    return windscreen, np.vstack([back, side, front, side[::-1] * (-1, 1)])


def _sheet(skins):
    count = (40, 20, 9)[skins.detail]
    y = np.linspace(FRONT_Y, AFT_Y, count * 2)
    edge = np.vstack([np.stack([np.ones_like(y), y], 1), np.stack([-np.ones_like(y), y[::-1]], 1)])
    across = np.linspace(-1, 1, count)[1:-1]
    foot = np.stack([across[::-1], np.full(count - 2, AFT_Y)], 1)
    head = np.stack([across, np.full(count - 2, FRONT_Y)], 1)
    outline = np.vstack([edge[: len(y)], foot, edge[len(y) :], head])
    glass = dict(zip(("Windscreen", "Aft"), panes(count)))
    tolerance, _, smallest = skins.density.cells
    return sheet.Sheet(
        _point, outline, glass, list(glass.values()), [], (tolerance * 0.8, 0.25, max(smallest, 0.03)), lambda p: np.abs(p[:, 0]) > 1
    )


def _uv(points):
    return atlas.uv(points[:, 0], points[:, 1], True)


def _add_layer(shell, region, lift, outward, material):
    share, y = region.points.T
    points = _point(share, y, lift)
    normals = _normal(share, y) * outward
    shell.add(points, normals, _uv(points), region.triangles, material)


def _add_edges(shell, region, top, bevel, depth, steps, materials):
    """Walls along the canopy's own normals round a piece of it.

    `materials` are the wall's at the sill and at the glass.
    """
    for chain in region.boundary():
        share, y = region.points[chain].T
        normals = _normal(share, y)
        points = _point(share, y, top)
        run = np.roll(points, -1, axis=0) - np.roll(points, 1, axis=0)
        out = unit(np.cross(unit(run), normals))
        rings, facings = [], []
        for angle in np.linspace(0, np.pi / 2, steps + 1) if bevel else [np.pi / 2]:
            rings.append(points + out * bevel * np.sin(angle) - normals * bevel * (1 - np.cos(angle)))
            facings.append(normals * np.cos(angle) + out * np.sin(angle))
        wall = np.array([rings[-1], points + out * bevel - normals * depth])
        at_sill = np.abs(share).max() > 0.999
        uvs = _uv(points)
        if bevel:
            solids.strip(shell, np.array(rings), np.array(facings), np.repeat(uvs[None], len(rings), 0), True, 0)
        solids.strip(shell, wall, np.array([out, out]), np.repeat(uvs[None], 2, 0), True, materials[0 if at_sill else 1])


def build(skins, parent):
    """`CTRL_Canopy_C` with its frame and glass, shut."""
    hinge = rig.control(
        "Canopy_C", openings.CANOPY_HINGE, (1, 0, 0), (0, openings.CANOPY_OPEN_DEGREES), "canopy", "open", parent=parent
    )
    made = _sheet(skins)
    steps = skins.density.bevel_steps
    frame = Shell()
    region = made.region("")
    _add_layer(frame, region, 0.0, 1, 0)
    _add_layer(frame, region, -FRAME_DEPTH, -1, 1)
    _add_edges(frame, region, 0.0, layout.BEVEL if steps else 0.0, FRAME_DEPTH, steps, (0, 2))
    frame.object("CANOPY_Frame_C", ["Airframe_RAM_Grey", LINER, SEAL], hinge)
    glass = Shell()
    # Set a little under the frame, as a pane bedded in its seal is
    top = -0.003
    for name in ("Windscreen", "Aft"):
        pane = made.region(name)
        _add_layer(glass, pane, top, 1, 0)
        _add_layer(glass, pane, top - GLASS_THICKNESS, -1, 0)
        _add_edges(glass, pane, top, 0.0, GLASS_THICKNESS, 0, (0, 0))
    glass.object("CANOPY_Glass_C", [GLASS], hinge)
    return hinge
