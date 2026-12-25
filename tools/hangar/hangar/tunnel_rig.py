"""What stands round the exhaust tunnel: its shell, its water, its ladder and its cables.

In the tunnel's own frame, as `tunnel_frame`. The jet's visitor comes from -x, so
all that is worth seeing stands on that side.
"""

import math

from mathutils import Matrix, Vector

from . import layout
from .shell import at_floor
from .solid import beam, box, curve, cylinder, lathe, rod, standing_box, tube
from .tunnel_frame import (
    FRAME_BOTTOM, PLATE_DEPTH, SPRAY_DEPTH, SPRAY_RADIUS, around, coupling, joined, stud, turned_to,
)

FLOOR = layout.FLOOR_Z - layout.TUNNEL_Z
SHELL_RADIUS = 1.98
SHELL_SIDES = 40
SHELL_END = 6.7
SHELL_FLANGES = [0.95 + index * 1.15 for index in range(5)]
STACK_END = 9.0
STACK_TOP = 4.3

# Mostly dark and a little farther than the plate
DENSITY = 0.3
THIN = 0.12

DECK = 2.62
LADDER_X, LADDER_DEPTH = -3.02, 0.95
RAIL_HEIGHT = 1.0


def _shell(put):
    put(lathe([(SHELL_RADIUS, PLATE_DEPTH), (SHELL_RADIUS, SHELL_END)], SHELL_SIDES), "steel_dark", DENSITY)
    studs = []
    for depth in SHELL_FLANGES:
        outer = 2.13
        put(lathe([
            (SHELL_RADIUS, depth - 0.05), (outer, depth - 0.05), (outer, depth + 0.05), (SHELL_RADIUS, depth + 0.05),
        ], SHELL_SIDES), "structure", THIN)
        # On the side that is seen
        studs += [around(2.07, 100 + 11 * index, depth - 0.05) for index in range(12)]
    heads = [stud(0.022, 0.024).turned(180, "X").at(*place) for place in studs]
    put(joined(heads), "steel_bare", THIN)
    ribs = [box((0.05, 0.035, SHELL_END - 0.9)).at(SHELL_RADIUS + 0.02, 0, (SHELL_END + 0.9) / 2) for _ in range(12)]
    put(joined(rib.moved(turned_to(15 + 30 * index)) for index, rib in enumerate(ribs)), "structure", THIN)
    # The lagging's bands, and the covers of its test points
    for depth in (1.55, 2.7, 3.85, 5.0):
        band = [(SHELL_RADIUS + 0.012, depth - 0.025), (SHELL_RADIUS + 0.012, depth + 0.025)]
        put(lathe(band, SHELL_SIDES), "steel_bare", THIN)
    for index, degrees in enumerate((151, 166, 180, 194)):
        cover = box((0.03, 0.34, 0.42), 0.008).at(SHELL_RADIUS + 0.012, 0, 2.12 + 1.15 * (index % 3)).moved(turned_to(degrees))
        put(cover, "aluminium", DENSITY)


def _stack(put):
    """The box at its end, which turns the gas up between its baffles."""
    low, high = FRAME_BOTTOM + 0.2, STACK_TOP
    middle, depth = (low + high) / 2, STACK_END - SHELL_END
    put(box((4.3, high - low, depth)).at(0, middle, SHELL_END + depth / 2), "steel_dark", DENSITY)
    for x in (-2.08, -1.25, -0.42, 0.42, 1.25, 2.08):
        put(box((0.12, high - low, 0.12)).at(x, middle, SHELL_END - 0.06), "structure", THIN)
    for z in (0.1, 0.8, 1.5, 2.2):
        put(box((0.10, high - low, 0.12)).at(-2.20, middle, SHELL_END + z), "structure", THIN)
    for level in range(6):
        put(box((4.5, 0.08, depth + 0.24), 0.01).at(0, high - 0.1 - level * 0.42, SHELL_END + depth / 2), "structure", THIN)
    for x in (-1.8, -1.2, -0.6, 0, 0.6, 1.2, 1.8):
        put(box((0.16, 0.5, depth - 0.2), 0.05).at(x, high + 0.2, SHELL_END + depth / 2), "steel_dark", THIN)
    for x in (-2.17, 2.17):
        put(box((0.06, 0.6, depth + 0.1)).at(x, high + 0.22, SHELL_END + depth / 2), "structure", THIN)


def _wheel():
    """On a rail: a tread and the flange that keeps it there."""
    return lathe([(0, -0.05), (0.14, -0.05), (0.14, 0.035), (0.17, 0.035), (0.17, 0.055), (0, 0.055)], 16)


def carriage(put):
    """What it rolls on, in the room's own frame."""
    front, back = layout.TUNNEL_Y - 0.1, layout.DOORS_Y + 0.9
    for x in (-1.5, 1.5):
        middle, length = (front + 1.6 + back) / 2, front + 1.6 - back
        put(box((0.14, length, 0.012)).at(x, middle, layout.FLOOR_Z + 0.006), "steel_dark", 0.2)
        put(box((0.06, length, 0.035)).at(x, middle, layout.FLOOR_Z + 0.022), "steel_bare", 0.2)
        put(beam((x, front, layout.FLOOR_Z + 0.27), (x, back + 0.4, layout.FLOOR_Z + 0.27), 0.18, 0.2), "structure", DENSITY)
        for y in (front - 0.5, front - 4.0, back + 1.0):
            put(_wheel().turned(90, "Y").moved(at_floor(x, y)).at(z=0.17), "steel_bare", 0.15)
            put(box((0.10, 0.34, 0.16), 0.02).at(x - 0.13, y, layout.FLOOR_Z + 0.20), "steel_dark", 0.2)
    for y in (front - 1.4, front - 3.2, front - 5.0):
        saddle = standing_box((2.6, 0.2, 0.5)).moved(at_floor(0, y)).at(z=0.2)
        put(saddle, "structure", DENSITY)


def _handwheel(radius):
    """A valve's wheel, about z, its hub and its stem behind it."""
    rim = tube([around(radius, 24 * i) for i in range(16)], 0.013, 5, has_caps=False)
    spokes = [beam(around(0, 0), around(radius, 72 * i + 10), 0.016, 0.010) for i in range(5)]
    return joined([rim, *spokes, cylinder(0.028, 0.03, 8).at(z=-0.015), cylinder(0.014, 0.17, 6)])


def _water(put):
    """From the floor through its valves to the ring."""
    start = around(SPRAY_RADIUS, 214, SPRAY_DEPTH)
    level, depth, riser = -1.62, -0.13, -3.22
    path = [start, start + Vector((-0.05, -0.12, -0.04)), (-2.14, level + 0.03, depth), (-2.28, level, depth), (-3.04, level, depth), (-3.16, level - 0.04, depth), (riser, level - 0.17, depth), (riser, FLOOR + 0.02, depth)]
    put(tube(path, 0.055, 12), "steel_bare", 0.35)
    for x in (-2.36, -2.62, -2.98):
        put(coupling(0.105).turned(90, "Y").at(x, level, depth), "steel_dark", 0.2)
    valve = lathe([(0.055, -0.13), (0.085, -0.10), (0.10, 0), (0.085, 0.10), (0.055, 0.13)], 12)
    put(valve.turned(90, "Y").at(-2.49, level, depth), "cart_red", 0.4)
    put(cylinder(0.05, 0.10, 10, 0.01).turned(180, "X").at(-2.49, level, depth - 0.07), "cart_red", 0.3)
    put(_handwheel(0.15).at(-2.49, level, depth - 0.30), "guard_red", 0.3)
    # The hydrant, with its own wheel on top and a hose to the drain
    for y in (FLOOR + 0.03, FLOOR + 0.52):
        put(coupling(0.12).turned(90, "X").at(riser, y, depth), "steel_dark", 0.2)
    body = lathe([(0.055, 0), (0.095, 0.04), (0.105, 0.20), (0.095, 0.36), (0.055, 0.40)], 12)
    put(body.turned(-90, "X").at(riser, FLOOR + 0.08, depth), "cart_red", 0.5)
    put(rod((riser, FLOOR + 0.28, depth), (riser - 0.24, FLOOR + 0.28, depth), 0.045, 10), "cart_red", 0.3)
    put(coupling(0.065).turned(90, "Y").at(riser - 0.24, FLOOR + 0.28, depth), "steel_bare", 0.2)
    put(_handwheel(0.11).at(riser, FLOOR + 0.30, depth - 0.25), "guard_red", 0.3)
    hose = curve([(riser - 0.25, FLOOR + 0.28, depth), (riser - 0.45, FLOOR + 0.22, depth - 0.02), (riser - 0.62, FLOOR + 0.045, depth + 0.06), (riser - 0.45, FLOOR + 0.04, depth + 0.42), (riser - 0.75, FLOOR + 0.04, depth + 0.62), (riser - 0.62, FLOOR + 0.04, depth + 1.5), (riser - 0.2, FLOOR + 0.04, depth + 2.6)], 6)
    put(tube(hose, 0.038, 11), "rubber", 0.2)


def _rail(put, points):
    """Posts where it turns, two rails and a board at the foot, over the deck."""
    for start, end in zip(points, points[1:]):
        start, end = Vector((start[0], DECK, start[1])), Vector((end[0], DECK, end[1]))
        for level in (RAIL_HEIGHT * 0.52, RAIL_HEIGHT):
            up = Vector((0, level, 0))
            put(rod(start + up, end + up, 0.021, 6), "yellow", THIN)
        put(beam(start + Vector((0, 0.06, 0)), end + Vector((0, 0.06, 0)), 0.012, 0.12), "steel_dark", THIN)
        count = max(1, round((end - start).length / 1.15))
        for index in range(count + 1):
            foot = start.lerp(end, index / count)
            put(rod(foot, foot + Vector((0, RAIL_HEIGHT, 0)), 0.021, 6), "yellow", THIN)


def _walkway(put):
    """A landing behind the frame, and a deck over the shell to the stack."""
    decks = ((-2.86, 0.55, 0.45, 1.35), (-0.45, 0.45, 1.35, SHELL_END - 0.05))
    for low, high, near, far in decks:
        middle, center = (low + high) / 2, (near + far) / 2
        put(box((high - low, 0.03, far - near)).at(middle, DECK - 0.02, center), "aluminium", DENSITY)
        for x in (low, high):
            put(box((0.05, 0.14, far - near)).at(x, DECK - 0.07, center), "structure", THIN)
        for z in (near, far):
            put(box((high - low, 0.14, 0.05)).at(middle, DECK - 0.07, z), "structure", THIN)
    for depth in SHELL_FLANGES[1:]:
        for x in (-0.4, 0.4):
            put(beam((x, 2.0, depth), (x, DECK - 0.1, depth), 0.06), "structure", THIN)
    put(beam((-2.78, FLOOR + 0.02, 1.28), (-2.78, DECK - 0.1, 1.28), 0.09), "structure", THIN)
    _rail(put, [(-2.84, 0.47), (0.53, 0.47), (0.53, 1.35), (0.44, 1.35), (0.44, SHELL_END - 0.1)])
    _rail(put, [(-0.44, SHELL_END - 0.1), (-0.44, 1.33), (-2.84, 1.33)])


def _ladder(put):
    """Caged, from the floor to the landing."""
    top = DECK + RAIL_HEIGHT
    sides = (LADDER_DEPTH - 0.21, LADDER_DEPTH + 0.21)
    for depth in sides:
        put(beam((LADDER_X, FLOOR, depth), (LADDER_X, top, depth), 0.055, 0.022), "yellow", 0.25)
    rungs = [rod((LADDER_X, FLOOR + 0.3 * (index + 1), sides[0]), (LADDER_X, FLOOR + 0.3 * (index + 1), sides[1]), 0.014, 5) for index in range(17)]
    put(joined(rungs), "steel_bare", THIN)
    # Half a hoop, open to who climbs
    arc = [(-0.72 * math.sin(math.radians(a)), 0.36 * math.cos(math.radians(a))) for a in range(0, 181, 18)]
    levels = [FLOOR + 2.3 + 0.62 * index for index in range(7)]
    hoops = [tube([(LADDER_X + x, level, LADDER_DEPTH + z) for x, z in arc], 0.014, 4) for level in levels]
    bars = [beam((LADDER_X + arc[i][0], levels[0], LADDER_DEPTH + arc[i][1]), (LADDER_X + arc[i][0], levels[-1], LADDER_DEPTH + arc[i][1]), 0.030, 0.008) for i in (2, 4, 5, 6, 8)]
    put(joined(hoops + bars), "yellow", THIN)


def _cables(put):
    """A tray along the shell, its cables, and the box that they come from."""
    x, y, near, far = -2.36, 0.62, 0.75, SHELL_END - 0.2
    middle, length = (near + far) / 2, far - near
    for aside in (-0.13, 0.13):
        put(box((0.012, 0.08, length)).at(x + aside, y, middle), "aluminium", THIN)
    rungs = [box((0.26, 0.012, 0.035)).at(x, y - 0.03, near + 0.1 + 0.3 * index) for index in range(int(length / 0.3))]
    put(joined(rungs), "aluminium", THIN)
    for depth in SHELL_FLANGES:
        put(box((0.36, 0.05, 0.06)).at(x + 0.08, y - 0.07, depth), "structure", THIN)
    box_x, box_depth = -3.42, 2.45
    for index, aside in enumerate((-0.075, -0.02, 0.04, 0.09)):
        depth = box_depth - 0.18 + 0.11 * index
        path = curve([(box_x + 0.1, FLOOR + 1.55, depth), (box_x + 0.12, y - 0.25, depth), (box_x + 0.45, y + 0.12, depth), (x - 0.12, y + 0.10, depth - 0.05), (x + aside, y + 0.01, depth - 0.35), (x + aside, y, near + 0.3)], 5)
        put(tube(path, 0.020 + 0.005 * (index % 2), 6), "rubber", THIN)
        put(tube([(x + aside, y, near + 0.32), (x + aside - 0.02, y + 0.02, 0.62), (x + aside - 0.12, y + 0.35 + 0.1 * index, 0.44), (x + aside - 0.14, 2.2, 0.42)], 0.017, 5), "rubber", THIN)
    _control_box(put, box_x, box_depth)


def _control_box(put, x, depth):
    for z in (depth - 0.28, depth + 0.28):
        put(beam((x + 0.05, FLOOR, z), (x + 0.05, FLOOR + 0.7, z), 0.06), "structure", THIN)
    put(box((0.32, 0.92, 0.74), 0.02).at(x + 0.05, FLOOR + 1.12, depth), "steel_dark", 0.5)
    put(box((0.03, 0.80, 0.62), 0.01).at(x - 0.12, FLOOR + 1.12, depth), "powder_black", 0.5)
    put(box((0.36, 0.03, 0.80), 0.008).at(x + 0.03, FLOOR + 1.62, depth), "steel_dark", 0.3)
    put(box((0.04, 0.12, 0.03), 0.006).at(x - 0.15, FLOOR + 1.05, depth - 0.25), "steel_bare", 0.3)


def _extinguisher(put):
    x, depth = -3.05, -0.52
    bottle = lathe([(0, 0.05), (0.085, 0.05), (0.095, 0.07), (0.095, 0.52), (0.06, 0.60), (0.028, 0.62), (0.028, 0.68), (0, 0.68)], 14)
    put(bottle.turned(-90, "X").at(x, FLOOR - 0.03, depth), "guard_red", 0.6)
    put(box((0.03, 0.045, 0.16), 0.006).at(x, FLOOR + 0.68, depth - 0.03), "steel_bare", 0.2)
    hose = curve([(x - 0.02, FLOOR + 0.63, depth), (x - 0.12, FLOOR + 0.60, depth), (x - 0.13, FLOOR + 0.35, depth), (x - 0.11, FLOOR + 0.14, depth)], 4)
    put(tube(hose, 0.012, 5), "rubber", THIN)


def build(put):
    _shell(put)
    _stack(put)
    _water(put)
    _walkway(put)
    _ladder(put)
    _cables(put)
    _extinguisher(put)
