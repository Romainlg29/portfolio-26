"""What shows up the nozzle: the liner, the flame holder and the turbine."""

import numpy as np

from . import atlas, finish
from . import numbers as eng
from .nozzle import _corrugated, _waves, away, axis_frame, put
from .surface import Surface

CONE = ((0.0, 0.150), (0.10, 0.147), (0.22, 0.120), (0.32, 0.075), (0.38, 0.030), (0.395, 0.0))
GUTTER_RADII = (0.145, 0.285)


def build(root, side, detail):
    name = "R" if side > 0 else "L"
    put(f"NOZ_Face_{name}", _tailpipe(side, detail), root)
    if detail < 2:
        put(f"NOZ_FlameHolder_{name}", _flame_holder(side, detail), root)


def _tailpipe(side, detail):
    frame, surface = axis_frame(side), Surface()
    segments = (48, 32, 28)[detail]
    if detail == 2:
        # Past the throat it is only dark
        disc = np.array([(0.10, eng.LINER_RADIUS + 0.026), (0.0, 0.0)])
        surface.lathe(frame, disc, segments, atlas.SWATCH["black"], (0, -1, 0))
        return surface.build("NOZ_Face", finish.hot_section())
    waves = _waves(eng.TURBINE_ALONG, 0.0, (eng.LINER_RADIUS,) * 2, (12, 5)[detail], (3, 2)[detail])
    _corrugated(surface, frame, side, waves, segments)
    lip = np.array(
        [
            (0.0, eng.LINER_RADIUS),
            (0.004, eng.LINER_RADIUS + 0.003),
            (-0.01, eng.LINER_RADIUS + 0.004),
            (-0.17, eng.LINER_RADIUS + 0.004),
        ]
    )
    surface.lathe(frame, lip, segments, atlas.SWATCH["ceramic"], away(side))
    _turbine(surface, frame, side, detail)
    return surface.build("NOZ_Face", finish.hot_section())


def _turbine(surface, frame, side, detail):
    """The last turbine stage, the struts behind it and the tail cone."""
    at = eng.TURBINE_ALONG
    cone = np.array(CONE) + (at + 0.03, 0)
    surface.lathe(
        frame,
        cone if detail == 0 else cone[[0, 2, 3, 5]],
        32 if detail == 0 else 14,
        atlas.SWATCH["straw"],
        _aft(side),
    )
    back = np.array([(at + 0.002, eng.LINER_RADIUS + 0.012), (at, 0.14)])
    surface.lathe(frame, back, 32 if detail == 0 else 16, atlas.SWATCH["black"], (0, -1, 0))
    count = 36 if detail == 0 else 20
    for index in range(count):
        _blade(surface, frame, at, 2 * np.pi * index / count, 2 * np.pi / count)
    if detail == 0:
        for index in range(8):
            _strut(surface, frame, at + 0.10, 2 * np.pi * (index + 0.5) / 8)


def _aft(side):
    outward = away(side)
    return lambda centers: outward(centers) + np.array([0, -0.05, 0])


def _blade(surface, frame, at, angle, pitch):
    """A turbine blade: a twisted plate seen from behind."""
    radius = np.array([0.148, 0.28, eng.LINER_RADIUS - 0.006])[:, None]
    twist = np.array([0.30, 0.42, 0.55])[:, None]
    chord = np.array([-1.0, 0.0, 1.0])[None]
    turn = angle + chord * pitch * twist
    along = at + 0.022 + chord * 0.016 * (1 - twist) * 2 + 0.006 * (1 - chord**2)
    points = frame(along, radius, turn)
    uv = atlas.SWATCH["blade"].at((chord + 1) / 2, np.array([0, 0.5, 1])[:, None])
    surface.grid(points, uv, (0, -1, 0))


def _strut(surface, frame, at, angle):
    radius = np.array([0.140, eng.LINER_RADIUS])[:, None]
    section = np.array(
        [
            (-0.03, 0.0),
            (0.0, 0.011),
            (0.045, 0.007),
            (0.075, 0.0),
            (0.045, -0.007),
            (0.0, -0.011),
            (-0.03, 0.0),
        ]
    )
    points = frame(at + section[None, :, 0], radius, angle + section[None, :, 1] / radius)
    middle = frame(at, 0.27, angle)
    uv = atlas.SWATCH["straw"].at(np.linspace(0, 1, 7)[None], np.array([0, 1])[:, None])
    surface.grid(points, uv, lambda centers: (centers - middle) * (1, 1, 1))


def _flame_holder(side, detail):
    """Two ring gutters and the spokes that carry them, open to the rear."""
    frame, surface = axis_frame(side), Surface()
    segments = 40 if detail == 0 else 20
    at = eng.FLAME_HOLDER_ALONG
    straw, soot = atlas.SWATCH["straw"], atlas.SWATCH["soot"]
    for radius in GUTTER_RADII:
        outer = [(at + 0.035, radius + 0.019), (at, radius)]
        inner = [(at, radius), (at + 0.035, radius - 0.019)]
        surface.lathe(frame, outer, segments, straw, away(side))
        surface.lathe(frame, inner, segments, straw, away(side, -1.0))
        surface.lathe(frame, np.array(outer) + (0.002, -0.001), segments, soot, away(side, -1.0))
        surface.lathe(frame, np.array(inner) + (0.002, 0.001), segments, soot, away(side))
    count = 12 if detail == 0 else 6
    for index in range(count):
        _spoke(surface, frame, at - 0.012, 2 * np.pi * index / count)
    return surface.build("NOZ_FlameHolder", finish.hot_section())


def _spoke(surface, frame, at, angle):
    radius = np.array([0.12, eng.LINER_RADIUS - 0.002])[:, None]
    half = np.array([-0.014, 0.0, 0.014])[None]
    along = at + np.abs(half) * 2.6
    shares = np.array([0, 1])[:, None]
    points = frame(along, radius, angle + half / radius)
    surface.grid(points, atlas.SWATCH["straw"].at((half + 0.014) / 0.028, shares), (0, 1, 0))
    inside = frame(along + 0.002, radius, angle + half * 0.96 / radius)
    surface.grid(inside, atlas.SWATCH["soot"].at((half + 0.014) / 0.028, shares), (0, -1, 0))
