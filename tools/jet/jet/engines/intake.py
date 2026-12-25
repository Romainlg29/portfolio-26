"""The intake's duct, from the airframe's lip to the fan, and the fan."""

import numpy as np

from .. import openings
from . import atlas, finish
from . import numbers as eng
from .nozzle import away, put
from .surface import Surface

# The bend is over before the main wheel well, whose wall the duct runs along
BEND_END_Y = -0.10
DUCT_UV = atlas.Rect(0.0, 0.0, 1.0, 1.0)


def build(root, side, detail):
    name = "R" if side > 0 else "L"
    rows = (17, 10, 6)[detail]
    put(f"AIRFRAME_Duct_{name}", _duct(side, detail, rows), root)
    put(f"ENG_Face_{name}", _fan(side, detail), root)


def _ease(t):
    t = np.clip(t, 0, 1)
    return t**3 * (10 - 15 * t + 6 * t**2)


def duct_loops(side, detail, rows):
    """The duct's sections, from the lip's own last vertices back to the fan's
    circle."""
    mouth = openings.intake_ring(1, detail)
    center = openings.intake_loop(openings.INTAKE_DUCT_START + openings.INTAKE_LIP_LAP).mean(0)
    offsets = mouth - center
    # Each point keeps its place round the section, so the wall never twists
    angles = np.arctan2(offsets[:, 2], offsets[:, 0])
    circle = eng.FAN_RADIUS * np.stack([np.cos(angles), np.sin(angles)], axis=1)
    loops = []
    for share in np.linspace(0, 1, rows):
        y = mouth[:, 1] + share * (eng.FAN_Y - mouth[:, 1])
        # From each point's own start, for the ring to be the lip's to the vertex
        bent = (mouth[:, 1] - y) / (mouth[:, 1] - BEND_END_Y)
        bend, round_ = _ease(bent), _ease(bent * 1.05)
        x = center[0] + bend * (eng.AXIS_X - center[0])
        z = center[2] + bend * (eng.AXIS_Z - center[2])
        x = x + (1 - round_) * offsets[:, 0] + round_ * circle[:, 0]
        z = z + (1 - round_) * offsets[:, 2] + round_ * circle[:, 1]
        loops.append(np.stack([x, y, z], axis=1))
    return np.array(loops) * (side, 1, 1)


def _duct(side, detail, rows):
    loops = duct_loops(side, detail, rows)
    loops = np.concatenate([loops, loops[:, :1]], axis=1)
    centers = loops[:, :-1].mean(axis=1)
    surface = Surface()

    def facing(at):
        nearest = np.argmin(np.abs(at[:, 1:2] - centers[None, :, 1]), axis=1)
        return centers[nearest] - at

    u = np.linspace(0, 1, loops.shape[1])[None]
    v = np.linspace(0, 1, rows)[:, None]
    surface.grid(loops, DUCT_UV.at(u, v), facing)
    return surface.build("AIRFRAME_Duct", finish.duct_paint(), sharp_degrees=70)


def _fan_frame(side):
    def frame(ahead, radius, angle):
        ahead, radius, angle = np.broadcast_arrays(ahead, radius, angle)
        return np.stack(
            [
                side * eng.AXIS_X + radius * np.cos(angle),
                eng.FAN_Y + ahead,
                eng.AXIS_Z + radius * np.sin(angle),
            ],
            axis=-1,
        )

    return frame


def _fan(side, detail):
    """Guide vanes, twisted blades and a spinner, with the dark behind."""
    frame, surface = _fan_frame(side), Surface()
    segments = (48, 24, 12)[detail]
    if detail == 2:
        disc = [(0.0, eng.FAN_RADIUS + 0.002), (0.02, 0.10), (0.10, 0.0)]
        surface.lathe(frame, disc, segments, atlas.SWATCH["dark"], (0, 1, 0))
        return surface.build("ENG_Face", finish.hot_section())
    case = [(0.004, eng.FAN_RADIUS + 0.002), (-0.22, eng.FAN_RADIUS + 0.002)]
    surface.lathe(frame, case, segments, atlas.SWATCH["dark"], away(side, -1.0))
    surface.lathe(
        frame, [(-0.20, eng.FAN_RADIUS + 0.002), (-0.20, 0.05)], segments, atlas.SWATCH["black"], (0, 1, 0)
    )
    spinner = [(-0.16, 0.112), (-0.03, 0.108), (0.03, 0.090), (0.08, 0.060), (0.112, 0.028), (0.122, 0.0)]
    surface.lathe(
        frame,
        spinner[:: 1 if detail == 0 else 2] + ([] if detail == 0 else spinner[-1:]),
        segments // 2,
        atlas.SWATCH["dark"],
        lambda at: away(side)(at) + (0, 0.05, 0),
    )
    blades = 26 if detail == 0 else 16
    for index in range(blades):
        _fan_blade(surface, frame, 2 * np.pi * index / blades, detail)
    for index in range(11 if detail == 0 else 7):
        _guide_vane(surface, frame, 2 * np.pi * (index + 0.3) / (11 if detail == 0 else 7))
    return surface.build("ENG_Face", finish.hot_section())


def _fan_blade(surface, frame, angle, detail):
    rows, columns = (5, 4) if detail == 0 else (3, 2)
    share = np.linspace(0, 1, rows)[:, None]
    chord = np.linspace(-1, 1, columns)[None]
    radius = 0.105 + share * (eng.FAN_RADIUS - 0.107)
    # Nearly along the flow at the hub, nearly across it at the tip
    stagger = np.radians(22 + 40 * share)
    half = 0.052 + 0.022 * share
    camber = 0.010 * (1 - chord**2)
    ahead = -0.095 + half * chord * np.cos(stagger) + camber * np.sin(stagger)
    round_ = -half * chord * np.sin(stagger) + camber * np.cos(stagger)
    points = frame(ahead, radius, angle + round_ / radius)
    uv = atlas.SWATCH["blade"].at((chord + 1) / 2, share)
    normal = frame(1.0, 0.0, 0.0) - frame(0.0, 0.0, 0.0)
    surface.grid(points, uv, normal)


def _guide_vane(surface, frame, angle):
    radius = np.array([0.03, eng.FAN_RADIUS + 0.001])[:, None]
    section = np.array(
        [
            (0.05, 0.0),
            (0.03, 0.006),
            (-0.01, 0.004),
            (-0.02, 0.0),
            (-0.01, -0.004),
            (0.03, -0.006),
            (0.05, 0.0),
        ]
    )
    taper = np.array([0.6, 1.0])[:, None]
    points = frame(0.105 + section[None, :, 0] * taper, radius, angle + section[None, :, 1] * taper / radius)
    middle = frame(0.11, 0.2, angle)
    uv = atlas.SWATCH["dark"].at(np.linspace(0, 1, 7)[None], np.array([0, 1])[:, None])
    surface.grid(points, uv, lambda at: at - middle)
