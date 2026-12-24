"""What the canopy carries on the inside of its bow: a riveted inner frame, the
mirrors and the handles a pilot shuts it by. It moves with `CTRL_Canopy_C`."""

from functools import cache

import bpy
import numpy as np

from .. import shape
from . import latches
from .dashboard import shield_z
from .fittings import screws
from .layout import EYE
from .part import Part
from .solids import Solid, basis, box, circle, grid, lathe, prism, round_rectangle, sweep, tube

# Across the bow (metres aft of its middle, metres in from the canopy's skin):
# a flange on the frame, the channel riveted beside it, and an angle that comes
# down over the frame's aft edge to the glass, which is what the pilot faces
CHANNEL = np.array(
    [
        (-0.0400, 0.0300),
        (-0.0400, 0.0400),
        (-0.0225, 0.0400),
        (-0.0175, 0.0500),
        (-0.0150, 0.0515),
        (0.0150, 0.0515),
        (0.0175, 0.0500),
        (0.0225, 0.0400),
        (0.0520, 0.0400),
        (0.0542, 0.0385),
        (0.0550, 0.0360),
        (0.0550, 0.0215),
    ]
)
COARSE = [0, 1, 2, 4, 5, 7, 9, 11]
FLANGE_DEPTH, CHANNEL_DEPTH = 0.0400, 0.0515
ANGLE_AFT, ANGLE_DEPTH = 0.0550, 0.0292
FASTENER_PITCH = 0.058
OVER_SHIELD = 0.006
SPLICES = (0.0, 0.48)
# Shares across the canopy, from its crest
MIRRORS = ((0.0, 0.118), (0.34, 0.100))
MIRROR_HEIGHT = 0.040
# How much of the bow the handle spans, in shares, its rise, and the room for a
# glove between it and the glare shield
HANDLE_SPAN, HANDLE_RISE, HANDLE_ROOM = 0.18, 0.036, 0.055


def add(root, detail):
    """The trim, under the canopy if the airframe has made one."""
    if detail.is_far:
        return
    part = Part()
    _channel(part, detail)
    _fasteners(part, detail)
    for share, width in MIRRORS:
        for side in (1, -1) if share else (1,):
            _mirror(part, side * share, width, detail)
    for side in (1, -1):
        _handle(part, side, detail)
    latches.add(part, detail)
    part.finish("CKPT_CanopyTrim_C", bpy.data.objects.get("CTRL_Canopy_C") or root)


def _bow_y(share):
    # Late: the airframe's own modules read the cockpit's
    from ..airframe import canopy

    return canopy.bow_y(share)


@cache
def _lowest(aft, depth, room):
    """The share nearest the sill at which these points of the bow stand over
    its bar, and this far over the glare shield."""
    from ..airframe import canopy

    for share in np.arange(canopy._solve_edge(canopy.bow_y), 0.5, -0.004):
        x, y, z = _place(share, aft, depth)[0].T
        if (z > shield_z(x, y) + room).all():
            return float(share)
    raise ValueError("the bow has no room over the glare shield")


def _foot():
    """The share at which the channel ends."""
    return _lowest(*map(tuple, CHANNEL.T), OVER_SHIELD)


def _place(share, aft, depth):
    """A point inside the bow: a share across it, metres aft of its middle and
    metres in from the canopy's skin. Returns it, and which way in is."""
    share, aft, depth = np.broadcast_arrays(*(np.asarray(each, float) for each in (share, aft, depth)))
    y, step = _bow_y(share) - aft, 2e-3

    def skin(at, station):
        return shape.canopy_point(np.clip(at, -1, 1), station)

    across = skin(share + step, y) - skin(share - step, y)
    along = skin(share, y + step) - skin(share, y - step)
    inward = np.cross(along, across)
    inward /= np.linalg.norm(inward, axis=-1, keepdims=True)
    return skin(share, y) + inward * depth[..., None], inward


def _frame(share, aft, depth):
    """A matrix on the bow: X round it, Z into the cockpit."""
    point, inward = (each.reshape(3) for each in _place(share, aft, depth))
    round_ = _place(share + 0.01, aft, depth)[0] - _place(share - 0.01, aft, depth)[0]
    return basis(point, round_, np.cross(inward, round_))


def _facing(solid, target):
    """The solid with its first face turned to a point."""
    corners = solid.vertices[list(solid.faces[len(solid.faces) // 2])]
    normal = np.cross(corners[1] - corners[0], corners[2] - corners[0])
    if normal @ (np.asarray(target) - corners.mean(0)) > 0:
        return solid
    uvs = solid.uvs and [corner[::-1] for corner in solid.uvs]
    return Solid(solid.vertices, [face[::-1] for face in solid.faces], uvs)


def _channel(part, detail):
    section = CHANNEL if detail.is_hero else CHANNEL[COARSE]
    shares = np.linspace(-1, 1, detail.pick(41, 11, 0)) * _foot()
    points = _place(shares[:, None], section[None, :, 0], section[None, :, 1])[0]
    part.add(_facing(grid(points), (0, 4.6, 0.8)), "Cockpit_Grey")
    if not detail.is_hero:
        return
    for share in SPLICES:
        for side in (1, -1) if share else (1,):
            plate = prism(round_rectangle(0.088, 0.062, 0.006, 2), 0.0030, 0.0012, 1)
            spot = _frame(side * share, 0.0, CHANNEL_DEPTH - 0.0006)
            # Narrower than the channel's crown, but for its tabs
            plate.vertices[:, 1] *= 0.46
            part.add(plate.at(spot), "Cockpit_MetalDark")
            corners = [(x, y, 0.0028) for x in (-0.036, -0.012, 0.012, 0.036) for y in (-0.0085, 0.0085)]
            screws(part, spot, corners, detail, 0.0026, "Metal_Steel")


def _fasteners(part, detail):
    if not detail.is_hero:
        return
    foot = _foot()
    dense = np.linspace(-foot, foot, 400)
    line = _place(dense, 0.0, FLANGE_DEPTH)[0]
    run = np.r_[0, np.cumsum(np.linalg.norm(np.diff(line, axis=0), axis=1))]
    count = int(run[-1] / FASTENER_PITCH)
    for index in range(count):
        share = np.interp((index + 0.5) / count * run[-1], run, dense)
        spot = np.array(_frame(share, ANGLE_AFT, ANGLE_DEPTH))
        aft = np.cross(spot[:3, 0], spot[:3, 2])
        aft *= -np.sign(aft[1])
        screws(
            part,
            basis(spot[:3, 3], np.cross(spot[:3, 2], aft), spot[:3, 2]),
            [(0, 0)],
            detail,
            0.0036,
            "Metal_Steel",
        )
        if index % 2:
            screws(part, _frame(share, -0.0310, FLANGE_DEPTH), [(0, 0)], detail, 0.0036, "Metal_Steel")


def _mirror(part, share, width, detail):
    """A mirror on a stalk, its hood round the glass, turned to the pilot."""
    foot = np.array(_frame(share, 0.0, CHANNEL_DEPTH))
    middle = foot[:3, 3] + foot[:3, 2] * 0.034 + (0, -0.030, 0)
    # Half way between the eye and what is behind it, a little out to the side
    behind = np.array([share * 1.6, -6.0, 1.9])
    ways = [(each - middle) / np.linalg.norm(each - middle) for each in (np.array(EYE), behind)]
    glance = ways[0] + ways[1]
    lean = np.cross(np.cross(glance, foot[:3, 0]), glance) * -1
    if lean @ foot[:3, 0] < 0:
        lean = -lean
    spot = basis(middle, lean, np.cross(glance, lean))
    outline = round_rectangle(width, MIRROR_HEIGHT, 0.012, detail.pick(3, 1, 0))
    shell = prism(outline, 0.0045, 0.0018, detail.fine_bevel, bottom=-0.012, floor=True)
    part.add(shell.at(spot), "Cockpit_MetalDark")
    glass = prism(outline * (1 - 0.009 / width, 1 - 0.009 / MIRROR_HEIGHT), 0.0050, bottom=0.004)
    # Without its polish, bright steel would stand there white
    part.add(glass.at(spot), "Metal_Chrome" if detail.is_hero else "Metal_Titanium")
    if not detail.is_hero:
        return
    stalk = [
        foot[:3, 3] - foot[:3, 2] * 0.002,
        foot[:3, 3] + foot[:3, 2] * 0.014,
        middle - np.array(spot)[:3, 2] * 0.010,
    ]
    part.add(tube(stalk, 0.0048, 8, 6), "Metal_Steel")
    collar = lathe([(0.011, 0), (0.011, 0.003), (0.007, 0.007)], 12)
    part.add(collar.at(_frame(share, 0.0, CHANNEL_DEPTH - 0.0005)), "Cockpit_MetalDark")


def _handle(part, side, detail):
    """A bar along the bow, its grip bound in the hood's own leather."""
    high = _lowest((0.004, 0.004), (CHANNEL_DEPTH, CHANNEL_DEPTH + HANDLE_RISE), HANDLE_ROOM)
    low = high - HANDLE_SPAN
    shares = np.linspace(low, high, detail.pick(12, 5, 0))
    rise = np.clip(np.minimum(shares - low, high - shares) / 0.030, 0, 1)
    lift = CHANNEL_DEPTH - 0.004 + HANDLE_RISE * np.sin(rise * np.pi / 2)
    path = _place(side * shares, 0.004, lift)[0]
    part.add(sweep(path, circle(0.0062, detail.pick(8, 4, 0))), "Cockpit_MetalDark")
    if not detail.is_hero:
        return
    held = path[2:-2]
    part.add(sweep(held, circle(0.0088, 10)), "Cockpit_Rubber")
    for share in (low, high):
        plate = box((0.034, 0.028, 0.005), (0, 0, 0.0020), 0.0015, 1)
        spot = _frame(side * share, 0.004, CHANNEL_DEPTH - 0.0005)
        part.add(plate.at(spot), "Cockpit_MetalDark")
        screws(part, spot, [(-0.0125, 0, 0.0043), (0.0125, 0, 0.0043)], detail, 0.0026, "Metal_Steel")
