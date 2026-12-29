"""The operator's desk and what lies on it, in the desk's own frame.

Its origin is on the floor under its middle, +X the visitor's right, +Y away
from them.
"""

import math

from mathutils import Matrix, Vector

from . import deskware, keyboard, monitors, mouse, rig
from .layout import DESK_DEPTH, DESK_HEIGHT, DESK_WIDTH
from .solid import (
    beam, box, curve, cylinder, lathe, prism, rod, rounded_rectangle, standing_box, tube,
)

TOP = DESK_HEIGHT

KEYBOARD_AT = (-0.06, -0.205, 0.0)
MOUSE_AT = (0.345, -0.195, 0.0)
BUTTON_AT = (-0.545, -0.215, 0.0)
CONNECTOR_BOX_AT = (0.735, 0.10, -10.0)

BUTTON_TRAVEL = 0.005
GUARD_OPEN_DEGREES = 105


def on_top(x, y, turn=0.0, z=TOP):
    return Matrix.Translation((x, y, z)) @ Matrix.Rotation(math.radians(turn), 4, "Z")


def _screw(x, y, z, radius=0.0055):
    return cylinder(radius, 0.003, 6).at(x, y, z)


def _legs(builder, x_out, y_out):
    """Four legs on plates, joined low and high, and braced at each end."""
    high, low = TOP - 0.09, 0.16

    def bar(start, end, width):
        builder.add(beam(start, end, width, bevel=0.004), "powder_black")

    for x in (-x_out, x_out):
        for y in (-y_out, y_out):
            leg = standing_box((0.058, 0.058, TOP - 0.08), 0.005).at(x, y, 0.02)
            builder.add(leg, "powder_black")
            builder.add(standing_box((0.10, 0.10, 0.02), 0.004).at(x, y), "steel_dark", 0.6)
        for level in (low, high):
            bar((x, -y_out + 0.03, level), (x, y_out - 0.03, level), 0.045)
        bar((x, -y_out + 0.05, low + 0.02), (x, y_out - 0.05, high), 0.034)
    for y in (-y_out, y_out):
        bar((-x_out + 0.03, y, high), (x_out - 0.03, y, high), 0.05)
    bar((-x_out + 0.03, y_out, low), (x_out - 0.03, y_out, low), 0.045)


def _frame(builder):
    """Welded square tube, a worktop with a steel lip, a shelf and braces."""
    slab = standing_box((DESK_WIDTH - 0.03, DESK_DEPTH - 0.03, 0.026), 0.003).at(z=TOP - 0.028)
    builder.add(slab, "desk_mat", 2.2)
    half_x, half_y = DESK_WIDTH / 2, DESK_DEPTH / 2
    for side in (-1, 1):
        edge = box((DESK_WIDTH, 0.022, 0.062), 0.004).at(0, side * (half_y - 0.011), TOP - 0.030)
        builder.add(edge, "steel_dark", 1.6)
        cap = box((0.022, DESK_DEPTH - 0.046, 0.062), 0.004).at(side * (half_x - 0.011), 0, TOP - 0.030)
        builder.add(cap, "steel_dark", 1.6)
        for step in range(5):
            x = -half_x + 0.12 + step * (DESK_WIDTH - 0.24) / 4
            head = _screw(0, 0, 0, 0.007).turned(90 if side < 0 else -90, "X")
            builder.add(head.at(x, side * (half_y + 0.0005), TOP - 0.030), "steel_bare", 0.5)
    _legs(builder, half_x - 0.05, half_y - 0.05)
    # A computer in its cage under the top
    case = standing_box((0.46, 0.44, 0.20), 0.010).at(-0.52, 0.08, TOP - 0.33)
    builder.add(case, "steel_dark", 0.8)
    for index in range(7):
        slot = box((0.30, 0.006, 0.008)).at(-0.55, -0.142, TOP - 0.30 + index * 0.022)
        builder.add(slot, "rubber", 0.5)


def connector_box_matrix():
    x, y, turn = CONNECTOR_BOX_AT
    return on_top(x, y, turn)


BOX_SIZE = (0.20, 0.17, 0.078)
# Where the thick cables leave, on the box's far face: x and height
BOX_PORTS = tuple((-0.075 + 0.05 * index, 0.040) for index in range(4))


def _connector_box(builder, lights):
    matrix = connector_box_matrix()
    width, depth, height = BOX_SIZE
    builder.add(standing_box((width, depth, height), 0.007, 2).at(z=0.006).moved(matrix), "powder_black", 1.6)
    lid = standing_box((width - 0.03, depth - 0.03, 0.006), 0.002).at(z=height + 0.005)
    builder.add(lid.moved(matrix), "steel_dark", 1.4)
    for x in (-width / 2 + 0.012, width / 2 - 0.012):
        flange = standing_box((0.03, depth * 0.6, 0.007), 0.002).at(x * 1.18)
        builder.add(flange.moved(matrix), "steel_dark")
        for y in (-0.055, 0.055):
            builder.add(_screw(x * 0.9, y, height + 0.0105).moved(matrix), "steel_bare", 0.6)
    for x, z in BOX_PORTS:
        socket = cylinder(0.027, 0.012, 16, 0.002).turned(-90, "X").at(x, depth / 2 - 0.002, z)
        builder.add(socket.moved(matrix), "aluminium", 0.8)
    for index in range(3):
        plate = box((0.036, 0.003, 0.018), 0.001).at(-0.06 + 0.045 * index, -depth / 2 - 0.001, 0.034)
        builder.add(plate.moved(matrix), "steel_dark", 0.7)
    for index in range(2):
        lamp = box((0.011, 0.004, 0.005), 0.001).at(0.062, -depth / 2 - 0.001, 0.030 + index * 0.016)
        lights.add(lamp.moved(matrix), material="Desk_Light")


def _mug(builder):
    outside = [(0, 0.002), (0.036, 0), (0.041, 0.006), (0.042, 0.094), (0.0405, 0.0965),
               (0.0385, 0.094), (0.0375, 0.012), (0, 0.010)]
    matrix = on_top(-0.80, -0.10, 25)
    builder.add(lathe(outside, 24).moved(matrix), "ceramic", 1.4)
    builder.add(cylinder(0.0378, 0.001, 20).at(z=0.074).moved(matrix), "glass_black")
    handle = curve([(0.040, 0, 0.078), (0.062, 0, 0.076), (0.071, 0, 0.052), (0.060, 0, 0.026), (0.040, 0, 0.022)], 5)
    builder.add(tube(handle, 0.0052, 8, has_caps=False).moved(matrix), "ceramic")


def _tablet(builder, lights):
    """A rugged tablet lying asleep at the left of the desk."""
    matrix = on_top(-0.775, -0.285, 14)
    body = prism(rounded_rectangle(0.205, 0.145, 0.016), 0.017, 0.003).at(z=0.002)
    builder.add(body.moved(matrix), "powder_black", 1.5)
    glass = prism(rounded_rectangle(0.170, 0.112, 0.003, 1), 0.0008).at(z=0.019)
    builder.add(glass.moved(matrix), "glass_black")
    for x in (-0.094, 0.094):
        for y in (-0.064, 0.064):
            corner = prism(rounded_rectangle(0.030, 0.030, 0.010), 0.023, 0.004).at(x, y)
            builder.add(corner.moved(matrix), "rubber", 0.8)
    lights.add(box((0.004, 0.0025, 0.001)).at(0.078, -0.061, 0.0196).moved(matrix), material="Desk_Light")


def _headset(builder):
    """Ear cups down on the desk behind the mouse, the band standing over them."""
    matrix = on_top(0.515, 0.02, -34)
    for side in (-1, 1):
        cup = lathe([(0, 0), (0.030, 0), (0.041, 0.006), (0.044, 0.018), (0.040, 0.034), (0.026, 0.042), (0, 0.044)], 20)
        cup = cup.turned(side * 78, "Y").at(side * 0.070, 0, 0.044)
        builder.add(cup.moved(matrix), "powder_black", 1.3)
        pad = lathe([(0.020, 0), (0.038, 0), (0.043, 0.008), (0.038, 0.018), (0.020, 0.018)], 18)
        pad = pad.turned(-side * 102, "Y").at(side * 0.070, 0, 0.044)
        builder.add(pad.moved(matrix), "rubber")
        yoke = curve([(side * 0.088, -0.036, 0.046), (side * 0.108, -0.024, 0.076), (side * 0.112, 0, 0.088),
                      (side * 0.108, 0.024, 0.076), (side * 0.088, 0.036, 0.046)], 4)
        builder.add(tube(yoke, 0.0032, 6).moved(matrix), "steel_dark", 0.6)
    arch = [
        Vector((0.110 * math.cos(a), 0, 0.088 + 0.098 * math.sin(a)))
        for a in (math.pi * i / 18 for i in range(19))
    ]
    builder.add(tube(arch, 0.0048, 8).moved(matrix), "steel_dark")
    pad = tube(arch[5:14], [0.008, 0.012, 0.0135, 0.014, 0.014, 0.014, 0.0135, 0.012, 0.008], 8)
    builder.add(pad.moved(matrix), "rubber")
    boom = curve([(-0.112, -0.02, 0.040), (-0.112, -0.07, 0.034), (-0.090, -0.115, 0.026), (-0.060, -0.135, 0.022)], 5)
    builder.add(tube(boom, 0.0026, 6).moved(matrix), "steel_dark", 0.6)
    builder.add(tube([boom[-1], boom[-1] + Vector((0.020, -0.008, 0))], 0.0075, 8).moved(matrix), "rubber", 0.6)


def _small_cables(builder):
    """What joins the things on the desk, along it and over its back edge."""
    radius = 0.0042
    z = TOP + radius
    over = TOP - 0.03
    under = TOP - 0.20
    keyboard_run = [
        (-0.06, -0.125, TOP + 0.016), (-0.055, -0.07, z), (-0.02, 0.02, z), (0.05, 0.12, z),
        (0.04, 0.24, z), (0.02, 0.36, z), (0.015, 0.408, over), (0.0, 0.40, under),
    ]
    mouse_run = [
        (0.345, -0.135, TOP + 0.014), (0.350, -0.08, z), (0.385, 0.03, z), (0.36, 0.14, z),
        (0.40, 0.25, z), (0.36, 0.36, z), (0.35, 0.408, over), (0.33, 0.40, under),
    ]
    button_run = [
        (-0.545, -0.150, TOP + 0.02), (-0.55, -0.09, z), (-0.60, 0.02, z), (-0.70, 0.12, z),
        (-0.74, 0.26, z), (-0.72, 0.36, z), (-0.72, 0.408, over), (-0.70, 0.40, under),
    ]
    headset_run = [
        (0.690, 0.015, TOP + 0.035), (0.675, -0.05, z + 0.004), (0.60, -0.095, z),
        (0.52, -0.055, z), (0.455, 0.0, z), (0.46, 0.05, TOP + 0.02),
    ]
    for points in (keyboard_run, mouse_run, button_run, headset_run):
        builder.add(tube(curve(points, 6), radius, 6), "rubber", 0.5)
    for x, side in ((-0.36, 1), (0.28, -1)):
        for strand in range(3):
            _monitor_cable(builder, x, side, strand)


def _monitor_cable(builder, x, side, strand):
    """One of three behind a monitor, down its foot and over the edge."""
    points = [
        (x + strand * 0.02, 0.255, TOP + 0.21 - strand * 0.02),
        (x + side * (0.04 + strand * 0.025), 0.315, TOP + 0.12),
        (x + side * (0.12 + strand * 0.03), 0.335, TOP + 0.008),
        (x + side * (0.24 + strand * 0.02), 0.30 + strand * 0.018, TOP + 0.004),
        (x + side * 0.32, 0.355 + strand * 0.012, TOP + 0.004),
        (x + side * 0.36, 0.408 + strand * 0.002, TOP - 0.05),
        (x + side * 0.36, 0.40, TOP - 0.30),
    ]
    builder.add(tube(curve(points, 5), 0.0046, 6), "rubber", 0.4)


def _jet_button(root, builder, lights, made):
    """A push button in a steel housing under a caged guard."""
    base = rig.empty("BUTTON_Jet_Root", root, on_top(*BUTTON_AT))
    matrix = base.matrix_basis
    builder.add(prism(rounded_rectangle(0.118, 0.132, 0.012), 0.044, 0.005).moved(matrix), "steel_dark", 1.8)
    face = prism(rounded_rectangle(0.096, 0.102, 0.008), 0.004, 0.001).at(0, -0.006, 0.044)
    builder.add(face.moved(matrix), "powder_black", 1.6)
    for x in (-0.047, 0.047):
        for y in (-0.055, 0.056):
            builder.add(_screw(x, y, 0.0435, 0.0042).moved(matrix), "steel_bare", 0.6)
    collar = [(0.021, 0), (0.030, 0), (0.030, 0.008), (0.028, 0.010), (0.0215, 0.010)]
    builder.add(lathe(collar, 28, is_closed=True).at(0, -0.006, 0.048).moved(matrix), "aluminium")
    glow = lathe([(0.0195, 0), (0.0212, 0), (0.0212, 0.0085), (0.0195, 0.0085)], 28, is_closed=True)
    lights.add(glow.at(0, -0.006, 0.049).moved(matrix), material="Desk_Light")
    for x in (-0.050, 0.050):
        builder.add(standing_box((0.007, 0.012, 0.020), 0.002).at(x, 0.050, 0.044).moved(matrix), "steel_bare", 0.8)

    push = rig.Builder()
    cap = [(0, 0), (0.019, 0), (0.019, 0.013), (0.0175, 0.0155), (0.012, 0.0148), (0, 0.0142)]
    push.add(lathe(cap, 28), "guard_red", 1.6)
    push.node(
        "BUTTON_Jet", made, base, Matrix.Translation((0, -0.006, 0.049)),
        travel_m=BUTTON_TRAVEL, axis="-Y", action="jet_settings",
    )

    guard = rig.Builder()
    # Modelled closed about its hinge, at the housing's back
    for x in (-0.041, 0.041):
        guard.add(box((0.006, 0.106, 0.010), 0.002).at(x, -0.053, 0.022), "guard_red")
        guard.add(box((0.006, 0.010, 0.026), 0.002).at(x, -0.103, 0.010), "guard_red")
        guard.add(box((0.006, 0.010, 0.030), 0.002).at(x, -0.002, 0.010), "guard_red")
    for y in (-0.106, -0.088, -0.070, -0.052, -0.034, -0.016):
        guard.add(box((0.082, 0.0055, 0.0055), 0.001).at(0, y, 0.024), "guard_red", 0.7)
    guard.add(rod((-0.053, 0, 0), (0.053, 0, 0), 0.0028, 8), "steel_bare", 0.6)
    guard.add(box((0.030, 0.016, 0.004), 0.001).at(0, -0.113, 0.020), "guard_red", 0.7)
    guard.node(
        "BUTTON_Jet_Guard", made, base, Matrix.Translation((0, 0.050, 0.058)),
        open_deg=-GUARD_OPEN_DEGREES, axis="X", rest=0.0,
    )


def build(root, made):
    """The desk's nodes. Returns nothing: they are all under the root."""
    still, lights = rig.Builder(), rig.Builder()
    _frame(still)
    _connector_box(still, lights)
    _mug(still)
    _tablet(still, lights)
    _headset(still)
    _small_cables(still)
    deskware.build(still, on_top, TOP)
    mouse.build(root, made, on_top(*MOUSE_AT))
    _jet_button(root, still, lights, made)
    monitors.build(root, still, lights, made, TOP)
    keyboard.build(root, still, lights, made, on_top(*KEYBOARD_AT))
    still.node("DESK_Static", made, root)
    lights.node("LIGHT_Desk", made, root, states="lit, daylight")
