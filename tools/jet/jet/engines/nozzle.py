"""The thrust-vectoring nozzle: its seal, its gimbal, its body and petals."""

import bpy
import numpy as np

from .. import rig
from . import atlas, finish, petal
from . import numbers as eng
from .surface import Surface


def axis_frame(side):
    """Points about an engine's axis, from metres aft, radius and angle."""

    def frame(along, radius, angle):
        along, radius, angle = np.broadcast_arrays(along, radius, angle)
        return np.stack(
            [
                side * eng.AXIS_X + radius * np.cos(angle),
                eng.GIMBAL_Y - along,
                eng.AXIS_Z + radius * np.sin(angle),
            ],
            axis=-1,
        )

    return frame


def away(side, sign=1.0):
    """Which way out is on a wall about the axis: outward, or in with -1."""

    def facing(centers):
        out = centers - np.array([side * eng.AXIS_X, 0, eng.AXIS_Z])
        out[:, 1] = 0
        return sign * out

    return facing


def ball(radius, start, end, count):
    """A profile on the ball the body turns by."""
    along = np.linspace(start, end, count)
    return np.stack([along, np.sqrt(radius**2 - along**2)], axis=1)


def put(name, data, parent, at_node=False):
    """An object of a mesh in world coordinates, or in its parent's own."""
    node = bpy.data.objects.new(name, data)
    bpy.context.scene.collection.objects.link(node)
    node.parent = parent
    if parent and not at_node:
        node.matrix_basis = rig.world_matrix(parent).inverted()
    return node


def build(root, side, detail):
    """One nozzle under the aft body."""
    name = "R" if side > 0 else "L"
    segments = eng.ROUND_SEGMENTS[detail]
    put(f"AIRFRAME_NozzleSeal_{name}", _seal(side, segments, detail), root)
    yaw = _gimbal(root, side, name)
    put(f"NOZ_Body_{name}", _body(side, segments, detail), yaw)
    _exhaust(yaw, side, name)
    if detail < 2:
        _petals(yaw, side, name, detail)
    else:
        put(f"NOZ_Petals_{name}", _joined_petals(side, segments), yaw)
    return yaw


def _gimbal(root, side, name):
    origin = (side * eng.AXIS_X, eng.GIMBAL_Y, eng.AXIS_Z)
    group = f"nozzle_{name}"
    pitch = rig.control(
        f"Nozzle_{name}_Pitch",
        origin,
        (1, 0, 0),
        eng.PITCH_LIMITS,
        group,
        "exit_down",
        parent=root,
        limit_shape="ellipse",
    )
    return rig.control(
        f"Nozzle_{name}_Yaw",
        origin,
        (0, 0, 1),
        eng.YAW_LIMITS,
        group,
        "exit_right",
        parent=pitch,
        up=(0, 1, 0),
        limit_shape="ellipse",
    )


def exhaust_radii():
    """The exit's and the throat's inner radii: at rest, closed and open."""
    closed, opened = eng.PETAL_LIMITS
    tip = (eng.PETAL_LENGTH - petal.TOOTH, float(petal.inner_n(eng.PETAL_LENGTH - petal.TOOTH)))
    inner = petal.INNER_PROFILE
    radii = {}
    for key, degrees in (("", 0), ("_closed", closed), ("_open", opened)):
        radii[f"exit_radius{key}_m"] = round(float(eng.radius_at(*tip, degrees)), 3)
        throat = eng.radius_at(inner[:, 0], inner[:, 1], degrees).min()
        radii[f"throat_radius{key}_m"] = round(float(throat), 3)
    return radii


def _exhaust(yaw, side, name):
    exit_along = eng.HINGE_ALONG + eng.PETAL_LENGTH
    origin = (side * eng.AXIS_X, eng.GIMBAL_Y - exit_along, eng.AXIS_Z)
    extras = {"fx_kind": "exhaust", **exhaust_radii()}
    rig.empty(f"FX_Exhaust_{name}", yaw, extras=extras, matrix=rig.frame(origin, (-1, 0, 0)))


def _petals(yaw, side, name, detail):
    count = eng.PETAL_COUNT[detail]
    meshes = [_petal_mesh(count, detail, k) for k in range(atlas.OUTER_VARIANTS)]
    # A fixed shuffle, so that no two neighbours are stained alike
    order = np.random.default_rng(5 if side > 0 else 11).permutation(np.arange(count) % len(meshes))
    order = _apart(order)
    for index in range(count):
        # The reference counts from the starboard side, up over the top
        angle = 2 * np.pi * index / count
        out = np.array([np.cos(angle), 0, np.sin(angle)])
        origin = np.array([side * eng.AXIS_X, eng.GIMBAL_Y - eng.HINGE_ALONG, eng.AXIS_Z])
        node = rig.control(
            f"Nozzle_{name}_Petal_{index + 1:02d}",
            origin + eng.HINGE_RADIUS * out,
            (-np.sin(angle), 0, np.cos(angle)),
            eng.PETAL_LIMITS,
            f"nozzle_{name}",
            "open",
            parent=yaw,
            up=out,
        )
        put(f"NOZ_Petal_{name}_{index + 1:02d}", meshes[order[index]], node, at_node=True)


def _apart(order):
    """Swap neighbours of the same kind apart."""
    order = list(order)
    for index in range(len(order)):
        if order[index] == order[index - 1]:
            other = (index + 2) % len(order)
            order[index], order[other] = order[other], order[index]
    return order


def _petal_mesh(count, detail, variant):
    name = f"Nozzle_Petal_{detail}_{variant}"
    found = bpy.data.meshes.get(name)
    return found or petal.Petal(count, detail, variant).build().build(name, finish.hot_section())


def _seal(side, segments, detail):
    """The fixed ring the ball turns in, at the bottom of the shroud's gap."""
    frame, surface = axis_frame(side), Surface()
    outer = eng.openings.NOZZLE_RING_RADIUS + 0.004
    at = eng.RING_ALONG
    ring = atlas.RING.part(0, 0, 1, 0.3)
    profile = [
        (at - 0.006, outer),
        (at - 0.004, outer - 0.012),
        (at - 0.012, outer - 0.012),
        (at - 0.09, 0.486),
        (0.03, 0.4755),
        (0.022, 0.4725),
        (0.012, 0.4735),
        (0.008, 0.4765),
        (-0.17, 0.4765),
        (-0.17, eng.LINER_RADIUS - 0.002),
    ]
    if detail == 2:
        profile = [profile[0], profile[3], profile[5], *profile[-2:]]
    surface.lathe(frame, profile, segments, ring, away(side, -1.0))
    if detail == 0:
        _ring_bolts(surface, frame, at - 0.08, 0.4868, 24)
    return surface.build("AIRFRAME_NozzleSeal", finish.hot_section())


def _ring_bolts(surface, frame, along, radius, count):
    for angle in np.linspace(0, 2 * np.pi, count, endpoint=False):
        foot, top = (frame(along, radius - lift, angle) for lift in (-0.004, 0.0035))
        middle = (foot + top) / 2
        surface.tube([foot, middle, top], 0.0045, 5, atlas.SWATCH["steel"])


def _body(side, segments, detail):
    """What the gimbal turns: the outer ring, its leaves, the inner wall."""
    frame, surface = axis_frame(side), Surface()
    ball_rows = (6, 4, 3)[detail]
    skin = np.vstack([ball(eng.BALL_RADIUS, -0.075, 0.085, ball_rows), eng.RING_SKIN])
    surface.lathe(frame, skin, segments, atlas.RING, away(side))
    _inner_wall(surface, frame, side, segments, detail)
    if detail == 0:
        _band(surface, frame, side, segments)
    if detail < 2:
        _leaves(surface, frame, side, detail)
    else:
        leaf = np.array([(eng.LEAF_START, 0.4385), (eng.LEAF_END, eng.LEAF_RADIUS[1]), (eng.LEAF_END, 0.412)])
        surface.lathe(frame, leaf, segments, atlas.RING.part(0, 0.5, 1, 0.5), _aft_or_away(side))
    return surface.build("NOZ_Body", finish.hot_section())


def _aft_or_away(side):
    outward = away(side)

    def facing(centers):
        return outward(centers) + np.array([0, -0.05, 0])

    return facing


def _band(surface, frame, side, segments):
    """A raised clamp where the ring meets the leaves, with its bolts."""
    band = np.array([(0.340, 0.4400), (0.344, 0.4455), (0.364, 0.4440), (0.368, 0.4380)])
    surface.lathe(frame, band, segments, atlas.RING.part(0, 0.32, 1, 0.08), away(side))
    for angle in np.radians(np.arange(6) * 60 + 30):
        lugs = [frame(0.354, 0.4435, angle + turn) for turn in (-0.05, 0.05)]
        middle = [frame(0.354, 0.4478, angle + turn) for turn in (-0.03, 0.03)]
        surface.tube([lugs[0], *middle, lugs[1]], 0.004, 6, atlas.SWATCH["steel"])


def _inner_wall(surface, frame, side, segments, detail):
    """From the ball's inside to the petals' roots, and the lip between."""
    root = eng.HINGE_ALONG + eng.CONVERGENT_START[0]
    lip = np.array([(-0.075, np.sqrt(eng.BALL_RADIUS**2 - 0.075**2)), (-0.075, eng.ball_lip())])
    wall = np.vstack([lip, ball(eng.BALL_INNER_RADIUS, -0.03, 0.03, 3)])
    waves = _waves(0.04, root + 0.02, (0.4285, 0.4130), (6, 4, 1)[detail], (3, 2, 1)[detail])
    surface.lathe(frame, wall, segments, atlas.LINER.part(0, 0, 1, 0.4), away(side, -1.0))
    _corrugated(surface, frame, side, waves, segments)
    # Closes the space between the leaves and the inner wall
    floor = np.array([(eng.HINGE_ALONG - 0.03, 0.432), (eng.HINGE_ALONG - 0.03, 0.411)])
    surface.lathe(frame, floor, segments, atlas.SWATCH["soot"], (0, -1, 0))


def _waves(start, end, radii, count, steps):
    """A corrugated wall's profile, one array to each wave."""
    depth = 0.005 if steps > 1 else 0.0
    edges = np.linspace(start, end, count + 1)
    phase = np.linspace(0, 1, steps + 1)
    return [
        np.stack([along, np.interp(along, (start, end), radii) - depth * np.sin(np.pi * phase) ** 2], 1)
        for a, b in zip(edges, edges[1:])
        for along in [a + phase * (b - a)]
    ]


def _corrugated(surface, frame, side, waves, segments):
    for wave in waves:
        surface.lathe(frame, wave, segments, atlas.LINER, away(side, -1.0))


def _leaves(surface, frame, side, detail):
    """Shingled plates over the petals' hinges, each tucked under the next."""
    count = eng.PETAL_COUNT[detail]
    pitch = 2 * np.pi / count
    rows = np.linspace(0, 1, 4 if detail == 0 else 2)
    across = (
        np.array([-0.5, -0.47, 0.0, 0.5, 0.62]) if detail == 0 else np.array([-0.5, -1 / 6, 1 / 6, 0.5, 0.62])
    )
    lift = np.interp(across, [-0.5, -0.47, 0.5, 0.62], [0.0020, 0.0028, 0.0, -0.0006])
    for index in range(count):
        angles = pitch * (index + across)
        along = eng.LEAF_START + rows * (eng.LEAF_END - eng.LEAF_START)
        radius = eng.LEAF_RADIUS[0] + rows * (eng.LEAF_RADIUS[1] - eng.LEAF_RADIUS[0])
        # Its forward end lies on the ring, so the lift grows from nothing
        height = radius[:, None] + lift[None] * np.interp(rows, [0, 0.12, 1], [0.35, 1, 1])[:, None]
        points = frame(along[:, None], height, angles[None])
        uv = atlas.LEAVES[(index * 4 + index // 5) % atlas.LEAF_VARIANTS]
        flat = uv.at((across[None] + 0.5) / 1.12, rows[:, None])
        surface.grid(points, flat, away(side))
        _leaf_edges(surface, frame, side, points, flat, height, along, angles)
        if detail == 0:
            _fairing(surface, side, pitch * index)


def _leaf_edges(surface, frame, side, points, flat, height, along, angles):
    aft = np.stack([points[-1], frame(along[-1], height[-1] - 0.0055, angles)])
    surface.grid(aft, np.stack([flat[-1]] * 2), (0, -1, 0))
    under = np.stack([aft[1], frame(along[-1] - 0.05, height[-1] - 0.0075, angles)])
    surface.grid(under, np.stack([flat[-1]] * 2), away(side, -1.0))
    left = np.stack([points[:, 0], frame(along, height[:, 0] - 0.005, angles[0])])
    middle = angles[0]
    surface.grid(left, np.stack([flat[:, 0]] * 2), (np.sin(middle), 0, -np.cos(middle)))
    lip = np.stack([points[0], frame(along[0], height[0] - 0.004, angles)])
    surface.grid(lip, np.stack([flat[0]] * 2), (0, 1, 0))


def _fairing(surface, side, angle):
    """The small cover a petal's rod comes out of."""
    out, round_ = np.array([np.cos(angle), 0, np.sin(angle)]), np.array([-np.sin(angle), 0, np.cos(angle)])
    base = np.array([side * eng.AXIS_X, eng.GIMBAL_Y, eng.AXIS_Z])
    uv = atlas.SWATCH["titanium"]
    # Along, half width, height over the axis: a low wedge, open to the rear
    stations = [
        (0.565, 0.006, 0.4395),
        (0.605, 0.014, 0.4425),
        (0.660, 0.016, 0.4435),
        (0.682, 0.016, 0.4430),
    ]
    sections = []
    for along, half, top in stations:
        shape = [
            (-half - 0.003, 0.431),
            (-half, top - 0.0025),
            (-half + 0.003, top),
            (half - 0.003, top),
            (half, top - 0.0025),
            (half + 0.003, 0.431),
        ]
        sections.append([base + np.array([0, -along, 0]) + x * round_ + r * out for x, r in shape])
    points = np.array(sections)
    u, v = np.meshgrid(np.linspace(0, 1, 6), np.linspace(0, 1, 4))
    surface.grid(points, uv.at(u, v), out)
    dark = atlas.SWATCH["black"].at(u[0], [0, 0.5, 1, 1, 0.5, 0])
    surface.polygons(points[-1], [list(range(6))], dark, (0, -1, 0))


def _joined_petals(side, segments):
    """Every petal in one toothed ring, part open, for the far levels."""
    frame, surface = axis_frame(side), Surface()
    angles = np.linspace(0, 2 * np.pi, segments + 1)
    tooth = petal.TOOTH * (np.arange(segments + 1) % 2)

    def wall(stations, height, rects, facing):
        s = np.asarray(stations)[:, None] - tooth[None] * (np.asarray(stations)[:, None] > 0.3)
        aft, out = eng.turned(s, height(s), eng.JOINED_PETAL_DEGREES)
        points = frame(eng.HINGE_ALONG + aft, eng.HINGE_RADIUS + out, angles[None])
        # Each tooth is painted as a petal of its own
        across = np.array([0.02, 0.09, 0.16])[None]
        for index in range(segments // 2):
            uv = rects[index * 5 % len(rects)].at_meters(across, s[:, :3] - stations[0])
            surface.grid(points[:, 2 * index : 2 * index + 3], uv, facing)
        return points[-1]

    outer = wall([-0.004, 0.19, eng.PETAL_LENGTH], petal.outer_n, atlas.OUTER, away(side))
    inner = wall([-0.15, 0.13, 0.17, eng.PETAL_LENGTH], petal.inner_n, atlas.INNER, away(side, -1.0))
    uv = atlas.SWATCH["soot"].at(np.linspace(0, 1, segments + 1)[None], np.array([0, 1])[:, None])
    surface.grid(np.stack([outer, inner]), uv, (0, -1, 0))
    return surface.build("NOZ_Petals", finish.hot_section(), sharp_degrees=50)
