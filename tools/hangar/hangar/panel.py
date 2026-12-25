"""The open service panel under the belly, its door, its plugs and its lamp.

The jet's skin is whole here, so the frame and its plate lie against it, and
what they hold is shallow. Places are the panel's own: x and y from its middle,
z down from the belly being negative.
"""

import math

from mathutils import Matrix, Vector

from . import rig
from .layout import PANEL_SIZE, PANEL_X, PANEL_Y
from .solid import Solid, box, curve, cylinder, lathe, prism, rod, tube

WIDTH, DEPTH = PANEL_SIZE
SOCKET_PITCH = 0.137
FRAME_HEIGHT = 0.032
# A small texel for a small part: the site comes within a few metres of these
PANEL_DENSITY = 2.6
HIDDEN_DENSITY = 0.4
# How far below the belly a cable's end is, well inside its plug
CABLE_END_DROP = 0.13

LAMP_LENGTH = 0.36
LAMP_AT = Vector((0, DEPTH / 2 - 0.036, -0.030))
LAMP_TURN_DEGREES = -58
# So deep that a visitor low under the nose still cannot look behind it
HOOD_DROP = 0.056


def frame(belly_z):
    return Matrix.Translation((PANEL_X, PANEL_Y, belly_z))


def _socket_middles():
    for index in range(4):
        yield Vector(((1.5 - index) * SOCKET_PITCH, 0.05 - 0.05 * (index % 2), 0))


def cable_ends(belly_z):
    """Where the cables stop, in a row across the panel."""
    return [frame(belly_z) @ (middle + Vector((0, 0, -CABLE_END_DROP))) for middle in _socket_middles()]


def lamp_place(belly_z):
    return frame(belly_z) @ LAMP_AT


def _toothed(radius, length, teeth=14):
    """A nut with ribs to grip it by."""
    outline = []
    for index in range(teeth):
        for share, reach in ((0.0, 0.90), (0.18, 1.0), (0.55, 1.0), (0.73, 0.90)):
            angle = 2 * math.pi * (index + share) / teeth
            outline.append((radius * reach * math.cos(angle), radius * reach * math.sin(angle)))
    return prism(outline, length)


def _plug(radius):
    """Parts of a plug and their finishes, standing on z = 0, its cable upwards."""
    flange = cylinder(radius * 1.75, 0.016, 20, 0.004)
    nut = _toothed(radius * 1.50, 0.042).at(z=0.016)
    shell = lathe([
        (radius * 1.28, 0.058), (radius * 1.28, 0.082), (radius * 1.42, 0.086), (radius * 1.42, 0.100),
        (radius * 1.22, 0.108), (radius * 1.22, 0.138), (radius * 1.0, 0.138),
    ], 20)
    boot = [(radius * 1.02, 0.134)]
    for ring in range(3):
        low = 0.138 + ring * 0.019
        wide = radius * (1.32 - 0.07 * ring)
        neck = wide - radius * 0.13
        boot += [(wide, low), (wide, low + 0.012), (neck, low + 0.014), (neck, low + 0.019)]
    boot.append((radius * 1.0, 0.200))
    return ((flange, "steel_dark"), (nut, "aluminium"), (shell, "steel_dark"), (lathe(boot, 16), "rubber"))


def _plugs(add, radii):
    for middle, radius in zip(_socket_middles(), radii):
        down = Matrix.Translation(middle + Vector((0, 0, -0.012))) @ Matrix.Rotation(math.pi, 4, "X")
        for part, finish in _plug(radius):
            add(part.moved(down), finish)


def _sheet(width, depth):
    """One face looking up: its other side is never seen, and would cost texels."""
    x, y = width / 2, depth / 2
    return Solid([Vector((-x, -y, 0)), Vector((x, -y, 0)), Vector((x, y, 0)), Vector((-x, y, 0))], [(0, 1, 2, 3)])


def _coaming(add):
    add(_sheet(WIDTH, DEPTH).turned(180, "X").at(z=-0.010), "primer")
    middle = -FRAME_HEIGHT / 2
    for side in (-1, 1):
        add(box((0.020, DEPTH + 0.02, FRAME_HEIGHT), 0.004).at(side * WIDTH / 2, 0, middle), "steel_dark", 1.0)
        add(box((WIDTH, 0.020, FRAME_HEIGHT), 0.004).at(0, side * DEPTH / 2, middle), "steel_dark", 1.0)


def _ribs_and_caps(add):
    """Between the sockets and behind them: ribs, spare sockets under their caps, a pipe."""
    for index in range(-1, 2):
        add(box((0.016, DEPTH * 0.56, 0.026), 0.004).at(index * SOCKET_PITCH, 0.06, -0.022), "primer")
    add(box((WIDTH - 0.03, 0.016, 0.030), 0.004).at(0, -0.095, -0.024), "primer")
    for index in range(5):
        x = (index - 2) * 0.112
        cap = cylinder(0.030, 0.034, 16, 0.005).turned(180, "X").at(x, -0.150, -0.010)
        add(cap, "guard_red" if index == 3 else "steel_bare")
    pipe = [(x, y, -0.026) for x, y in ((-WIDTH / 2, -0.222), (-0.12, -0.222), (0.08, -0.205), (WIDTH / 2, -0.205))]
    add(tube(curve(pipe, 4), 0.010, 8), "aluminium", 2.0)


def _lamp_hood(add):
    """A lip that hides the bare lamp from the visitor and throws its light aft."""
    front, width = LAMP_AT.y + 0.020, LAMP_LENGTH + 0.05
    add(box((width, 0.005, HOOD_DROP), 0.002).at(0, front, -HOOD_DROP / 2), "steel_dark", 1.0)
    for side in (-1, 1):
        end = [(front, 0), (front, -HOOD_DROP), (front - 0.040, -0.018), (front - 0.040, 0)]
        x = side * width / 2
        # The outline is in y and z, pushed along x
        cheek = prism([(-y, z) for y, z in end], 0.005)
        turn = Matrix(((0, 0, 1, x - 0.0025), (-1, 0, 0, 0), (0, 1, 0, 0), (0, 0, 0, 1)))
        add(cheek.moved(turn), "steel_dark", 1.0)


def _bead(radius):
    """A stamped ring that stiffens a sheet."""
    return lathe([(radius + 0.008, 0), (radius + 0.003, 0.006), (radius - 0.003, 0.006), (radius - 0.008, 0)], 20)


def _door_ribs():
    """The rim and the ribs that part the door's inside into nine."""
    middle = DEPTH / 2
    across, along = WIDTH - 0.04, DEPTH - 0.04
    for side in (-1, 1):
        yield box((0.020, DEPTH, 0.030), 0.005).at(side * (WIDTH / 2 - 0.010), middle, 0.014)
        yield box((across, 0.020, 0.030), 0.005).at(0, middle + side * (DEPTH / 2 - 0.010), 0.014)
        yield box((0.022, along, 0.022), 0.005).at(side * WIDTH / 6, middle, 0.013)
        yield box((across, 0.022, 0.018), 0.005).at(0, middle + side * DEPTH / 6, 0.012)


def _door_parts():
    """The door lying shut: its inside up, from its hinge at y = 0 forward."""
    middle = DEPTH / 2
    yield box((WIDTH, DEPTH, 0.006), 0.002).at(0, middle, -0.005), "steel_dark", HIDDEN_DENSITY
    yield _sheet(WIDTH - 0.01, DEPTH - 0.01).at(0, middle, 0.003), "primer", PANEL_DENSITY
    for rib in _door_ribs():
        yield rib, "primer", PANEL_DENSITY
    for column in range(-1, 2):
        x = column * (WIDTH / 3 - 0.004)
        yield _bead(0.048).at(x, middle, 0.004), "primer", PANEL_DENSITY
        latch = cylinder(0.015, 0.014, 12, 0.003).at(x, DEPTH - 0.010, 0.028)
        yield latch, "steel_bare", PANEL_DENSITY
    yield box((0.13, 0.085, 0.003)).at(-WIDTH / 3 + 0.004, DEPTH * 0.835, 0.005), "label", PANEL_DENSITY


def _door(add, open_degrees=97):
    """Hung from the panel's aft edge, so that its bright inside faces the visitor."""
    hinge = Matrix.Translation((0, -DEPTH / 2 - 0.012, -0.016))
    turn = hinge @ Matrix.Rotation(math.radians(-open_degrees), 4, "X")
    for part, finish, density in _door_parts():
        add(part.moved(turn), finish, density)
    for side in (-1, 1):
        x = side * (WIDTH / 2 - 0.012)
        add(rod(turn @ Vector((x, DEPTH * 0.62, 0.026)), (x, DEPTH * 0.30, -0.020), 0.006), "steel_bare", 1.0)


def _lamp(root, made, belly_z):
    bar = rig.Builder()
    place = Matrix.Translation(lamp_place(belly_z)) @ Matrix.Rotation(math.radians(LAMP_TURN_DEGREES), 4, "X")
    bar.add(box((LAMP_LENGTH, 0.014, 0.008), 0.003).moved(place), material="Work_Lamp")
    bar.node("LIGHT_Panel", made, root, states="lit, daylight")


def build(builder, root, made, belly_z, radii):
    """The panel's parts into a builder, and its lamp's own node."""
    place = frame(belly_z)

    def add(solid, finish, density=PANEL_DENSITY):
        builder.add(solid.moved(place), finish, density)

    _coaming(add)
    _ribs_and_caps(add)
    _plugs(add, radii)
    _lamp_hood(add)
    _door(add)
    _lamp(root, made, belly_z)
