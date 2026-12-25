"""The canopy: one frame with a bow and a skirt, two panes, on an aft hinge."""

import bpy
import numpy as np

from .. import openings, rig, shape
from . import atlas, layout, sheet, solids
from .solids import Shell, unit

# Each side of a pane is a layer of its own, seen only from its own side: the
# dark one from outside, the clear one from the pilot's seat
GLASS_ALPHA = {"Canopy_Glass_Gold": 0.5, "Canopy_Glass_Inner": 0.05}
PAINT = "Airframe_RAM_Grey"
SEAL = "Cockpit_Rubber"
LINER = "Canopy_Frame"
BOLT = "Metal_Steel"
GLASS_THICKNESS = 0.014
FRAME_DEPTH = 0.034
SEAL_GAP = 0.004
BOW_HALF_WIDTH = 0.047
# The pane lies this far under the frame, whose edge round it is broken
GLASS_BED, GLASS_BEVEL = 0.007, 0.005
# The apron the frame lies on the body with: how far it reaches past the sill,
# all along it, and its corners behind, where it is cut back to the spine
SKIRT_WIDTH, SKIRT_SAMPLES = 0.085, 40
SKIRT_CORNER = np.array([(0.722, 2.815), (0.703, 2.780), (0.664, 2.765)])
SKIRT_LIFT, SKIRT_THICKNESS, SKIRT_BEVEL = 0.0070, 0.006, 0.003
# On its underside, seen once it stands open: a bead of seal, a doubler with a
# step, and its bolts between them. Metres past the sill, and proud of it
UNDER_SEAL, UNDER_DOUBLER = (0.010, 0.024, 0.006), (0.052, 0.074, 0.003)
BOLTS_AT, BOLT_PITCH, BOLT_RADIUS, BOLT_HEIGHT = 0.038, 0.070, 0.0046, 0.0014
# Rows of vertices along the skirt, this far outside the sill: its inner edge
# is in the dark inside the frame, and the dark would run out over the skirt
SKIRT_ROWS = (0.004, 0.022, 0.050)
# Seconds, degrees
OPENING = ((0.0, 0.0), (0.25, 2.0), (2.0, openings.CANOPY_OPEN_DEGREES))
FRAMES_PER_SECOND = 30
FRONT_Y, AFT_Y = 5.994, openings.CANOPY_SILL[-1, 1] + SEAL_GAP


def _beside_sill(distance):
    """The right half of a line this far outside the sill, from the front."""
    sill = openings.CANOPY_SILL[:-1]
    along = np.gradient(sill, axis=0)
    # It crosses the centre line square
    along[0] = (1, 0)
    points = sill + unit(np.column_stack([-along[:, 1], along[:, 0]])) * distance
    points = points[(points[:, 1] > SKIRT_CORNER[0, 1] + 0.02) & (np.arange(len(points)) % 2 == 0)]
    return _smoothed(points)


def _smoothed(points):
    """Points evenly along the parabolas through each three of some others."""
    run = np.r_[0, np.cumsum(np.linalg.norm(np.diff(points, axis=0), axis=1))]
    slopes = np.gradient(points, run, axis=0)
    slopes[0] = (1, 0)
    at = np.linspace(0, run[-1], SKIRT_SAMPLES)
    index = np.clip(np.searchsorted(run, at, side="right") - 1, 0, len(run) - 2)
    length = (run[index + 1] - run[index])[:, None]
    t = ((at - run[index])[:, None]) / length
    return (
        points[index] * (1 + 2 * t) * (1 - t) ** 2 + slopes[index] * length * t * (1 - t) ** 2
        + points[index + 1] * t**2 * (3 - 2 * t) - slopes[index + 1] * length * t**2 * (1 - t)
    )


SKIRT = np.vstack([_beside_sill(SKIRT_WIDTH), SKIRT_CORNER])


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


def bow_y(share):
    """The bow's station: it leans back towards its crown."""
    return openings.CANOPY_BOW_Y + 0.10 * np.abs(share) ** 1.6


def half_width_at(share, y):
    """The canopy's x at a share across it, from the crest."""
    return _point(np.asarray(share, float), np.asarray(y, float))[..., 0]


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
    windscreen_foot = _solve_edge(lambda s: bow_y(s) + BOW_HALF_WIDTH)
    shares = np.linspace(-windscreen_foot, windscreen_foot, count)
    aft_line = np.stack([shares, bow_y(shares) + BOW_HALF_WIDTH], 1)
    y = np.linspace(aft_line[-1, 1], 5.90, count)[1:]
    bar = _bar_share(y)
    side = np.stack([bar, y], 1)[bar > 0.12]
    tip = np.array([[0.0, side[-1, 1] + 0.02]])
    windscreen = np.vstack([aft_line, side, tip, side[::-1] * (-1, 1)])
    front_foot = _solve_edge(lambda s: bow_y(s) - BOW_HALF_WIDTH)
    back_foot = _solve_edge(_aft_edge)
    shares = np.linspace(-back_foot, back_foot, count)
    back = np.stack([shares, _aft_edge(shares)], 1)
    y = np.linspace(_aft_edge(back_foot), bow_y(front_foot) - BOW_HALF_WIDTH, count)[1:-1]
    side = np.stack([_bar_share(y), y], 1)
    shares = np.linspace(front_foot, -front_foot, count)
    front = np.stack([shares, bow_y(shares) - BOW_HALF_WIDTH], 1)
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


def _add_edges(shell, region, top, bevels, depth, steps, materials):
    """Walls along the canopy's own normals round a piece of it.

    `bevels` and `materials` are the wall's at the sill and at the glass.
    """
    for chain in region.boundary():
        share, y = region.points[chain].T
        at_glass = int(np.abs(share).max() < 0.999)
        bevel = bevels[at_glass]
        normals = _normal(share, y)
        points = _point(share, y, top)
        run = np.roll(points, -1, axis=0) - np.roll(points, 1, axis=0)
        out = unit(np.cross(unit(run), normals))
        rings, facings = [], []
        for angle in np.linspace(0, np.pi / 2, steps + 1) if bevel else [np.pi / 2]:
            rings.append(points + out * bevel * np.sin(angle) - normals * bevel * (1 - np.cos(angle)))
            facings.append(normals * np.cos(angle) + out * np.sin(angle))
        wall = np.array([rings[-1], points + out * bevel - normals * (depth - bevel)])
        uvs = _uv(points)
        if bevel:
            solids.strip(shell, np.array(rings), np.array(facings), np.repeat(uvs[None], len(rings), 0), True, 0)
        solids.strip(shell, wall, np.array([out, out]), np.repeat(uvs[None], 2, 0), True, materials[at_glass])
        if bevel:
            # Broken on the inside too, where it is lit once the canopy is open
            broken = np.array([wall[1], points - normals * depth])
            facing = np.repeat(unit(out - normals)[None], 2, 0)
            solids.strip(shell, broken, facing, np.repeat(uvs[None], 2, 0), True, 1)


def glass_material(name):
    """A pane's layer: see-through, and only there from its own side."""
    made = rig.material(name)
    made.node_tree.nodes["Principled BSDF"].inputs["Alpha"].default_value = GLASS_ALPHA[name]
    made.surface_render_method = "BLENDED"
    made.use_backface_culling = True
    return made


def skirt_outline(inside=0.0):
    """The skirt's edge, clockwise from above, or a line this far inside it."""
    loop = np.vstack([SKIRT, SKIRT[1:][::-1] * (-1, 1)])
    return sheet.offset_polygon(loop, -inside) if inside else loop


def _skirt_rows(sill_y):
    """The rows beside the frame, both sides, clear of the skirt's own edge."""
    right = openings.CANOPY_SILL[1:-1]
    y = np.linspace(sill_y[0] - 0.06, SKIRT[-1, 1] + 0.05, 60)
    for outside in SKIRT_ROWS:
        x = np.interp(-y, -right[:, 1], right[:, 0]) + outside
        yield np.column_stack([x, y])
        yield np.column_stack([-x, y])
    # Ahead of the glass, or a long triangle would dip into the round back there
    for across, tip in ((-0.07, SKIRT[0, 1] - 0.03), (0.0, SKIRT[0, 1] - 0.02), (0.07, SKIRT[0, 1] - 0.03)):
        y = np.linspace(tip, sill_y[0] - 0.02, 5)
        yield np.column_stack([np.full(5, across), y])


def _build_skirt(skins, frame):
    """A thin apron over the body's skin round the sill, cornered, in one piece
    with the frame: it hides the joint and rises with the canopy."""
    sill_y = openings.CANOPY_SILL[1:-1, 1]
    # Its inner edge ends inside the frame's own section
    inner = np.column_stack([np.maximum(openings.CANOPY_SILL[1:-1, 0] - 0.014, 0.004), sill_y])
    hole = np.vstack([inner, inner[::-1] * (-1, 1)])
    hole[0, 1] = hole[-1, 1] = sill_y[0] - 0.03
    # Open behind, where the spine comes to the canopy's edge
    hole = hole[(hole[:, 1] > SKIRT[-1, 1] + 0.012)]
    loop = skirt_outline()
    right = hole[hole[:, 0] > 0][::-1]
    outline = np.vstack([loop[: len(SKIRT)], right, right[::-1] * (-1, 1), loop[len(SKIRT) :]])
    tolerance, largest, smallest = skins.density.cells
    position = solids.height_position(shape.nacelle_deck_z)
    outline = sheet.sample_edges(outline, [shape.nacelle_deck_z], tolerance, skins.density.longest_edge * 1.5)
    rows = list(_skirt_rows(sill_y))
    made = sheet.Sheet(position, outline, {}, [], rows, (tolerance, largest, smallest * 2), lambda p: p[:, 0] > 9)
    region = made.region("")
    top = lambda x, y: shape.nacelle_deck_z(x, y) + SKIRT_LIFT
    back = lambda x, y: top(x, y) - SKIRT_THICKNESS
    solids.add_skin(frame, region, top, True)
    solids.add_skin(frame, region, back, False, 1)
    points = region.points[region.boundary()[0]]
    placed, normals = np.column_stack([points, top(*points.T)]), solids.height_normals(top, points)
    steps = min(skins.density.bevel_steps, 2)
    solids.add_rim(frame, placed, normals, SKIRT_BEVEL if steps else 0.0, SKIRT_THICKNESS, True, True, steps)
    if skins.detail == 0:
        _dress_underside(frame, back)


def _dress_underside(frame, back):
    """What makes a plate of the apron's underside: its seal, doubler and bolts."""
    for (inner, outer, proud), bevel, material in ((UNDER_SEAL, 0.004, 2), (UNDER_DOUBLER, 0.001, 1)):
        for side in (1, -1):
            _add_bead(frame, back, (inner, outer), proud, bevel, side, material)
    line = _beside_sill(BOLTS_AT)
    run = np.r_[0, np.cumsum(np.linalg.norm(np.diff(line, axis=0), axis=1))]
    at = np.arange(BOLT_PITCH / 2, run[-1], BOLT_PITCH)
    right = np.column_stack([np.interp(at, run, line[:, axis]) for axis in (0, 1)])
    for x, y in np.vstack([right, right * (-1, 1)]):
        _add_bolt(frame, np.array([x, y, back(x, y)]), solids.height_normals(back, np.array([[x, y]]))[0])


def _add_bead(frame, back, edges, proud, bevel, side, material):
    """A flat bead with broken corners, hanging from a height along the sill."""
    inner, outer = edges
    section = ((inner, 0), (inner, proud - bevel), (inner + bevel, proud), (outer - bevel, proud), (outer, proud - bevel), (outer, 0))
    rings = []
    for distance, down in section:
        line = _beside_sill(distance) * (side, 1)
        rings.append(np.column_stack([line, back(*line.T) - down]))
    rings = np.array(rings)
    uvs = np.array([_uv(ring) for ring in rings])
    for one, two in zip(range(len(rings)), range(1, len(rings))):
        pair = rings[[one, two]]
        across, along = pair[1] - pair[0], np.gradient(pair[0], axis=0)
        facing = unit(np.cross(along, across)) * side
        solids.strip(frame, pair, np.array([facing, facing]), uvs[[one, two]], False, material)


def _add_bolt(frame, place, up, sides=8):
    """A bolt's flat head, seen from below."""
    across = unit(np.cross(up, (0, 1, 0)))
    angles = np.linspace(0, 2 * np.pi, sides, endpoint=False)[:, None]
    ring = np.cos(angles) * across + np.sin(angles) * np.cross(up, across)
    foot, head = place + ring * BOLT_RADIUS, place + ring * BOLT_RADIUS * 0.85 - up * BOLT_HEIGHT
    uvs = _uv(np.array([foot, head]).reshape(-1, 3)).reshape(2, sides, 2)
    solids.strip(frame, np.array([foot, head]), np.array([ring, ring]), uvs, True, 3)
    faces = np.stack([np.zeros(sides - 2, int), np.arange(1, sides - 1), np.arange(2, sides)], 1)
    frame.add(head, np.repeat(-up[None], sides, 0), uvs[1], faces, 3)


def _key_opening(control):
    """`ANIM_Canopy_Open`, as the gear's clips are keyed."""
    action = bpy.data.actions.new("ANIM_Canopy_Open")
    action.use_fake_user = True
    data = control.animation_data_create()
    data.action = action
    data.action_slot = action.slots.new("OBJECT", control.name)
    control.rotation_mode = "XYZ"
    curve = action.fcurve_ensure_for_datablock(control, "rotation_euler", index=0)
    curve.keyframe_points.add(len(OPENING))
    for key, (second, degrees) in zip(curve.keyframe_points, OPENING):
        key.co = (1 + second * FRAMES_PER_SECOND, np.radians(degrees))
        key.interpolation = "BEZIER"
        key.handle_left_type = key.handle_right_type = "AUTO_CLAMPED"
    curve.update()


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
    bevels = (layout.BEVEL, GLASS_BEVEL) if steps else (0.0, 0.0)
    _add_edges(frame, region, 0.0, bevels, FRAME_DEPTH, steps, (0, 2))
    if skins.detail < 2:
        _build_skirt(skins, frame)
    frame.object("CANOPY_Frame_C", [PAINT, LINER, SEAL, BOLT], hinge)
    glass = Shell()
    for name in ("Windscreen", "Aft"):
        pane = made.region(name)
        _add_layer(glass, pane, -GLASS_BED, 1, 0)
        _add_layer(glass, pane, -GLASS_BED - GLASS_THICKNESS, -1, 1)
    for name in GLASS_ALPHA:
        glass_material(name)
    glass.object("CANOPY_Glass_C", list(GLASS_ALPHA), hinge)
    _key_opening(hinge)
    return hinge
