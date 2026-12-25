"""Two rugged monitors on heavy feet, each turned to the visitor."""

import math

from mathutils import Matrix

from . import layout, rig
from .solid import beam, box, cylinder, prism, rod, rounded_rectangle, standing_box

SCREEN_SIZE = (0.495, 0.330)
BEZEL = 0.036
DEPTH = 0.062
RESOLUTION = (1536, 1024)
CENTER_HEIGHT = 0.345
TILT_DEGREES = -5.0

# On the desk: x, y, and a turn to the left of the desk's own direction
PLACES = {"Left": (-0.45, 0.165, -layout.DESK_TURN + 7), "Right": (0.165, 0.165, -layout.DESK_TURN - 3)}


def _ring(outer, inner, depth, bevel):
    """A frame seen from the front: four mitred sides around an opening."""
    from .solid import Solid

    (ow, oh), (iw, ih) = outer, inner
    out = [(-ow / 2, -oh / 2), (ow / 2, -oh / 2), (ow / 2, oh / 2), (-ow / 2, oh / 2)]
    hole = [(-iw / 2, -ih / 2), (iw / 2, -ih / 2), (iw / 2, ih / 2), (-iw / 2, ih / 2)]
    total = Solid()
    for index in range(4):
        after = (index + 1) % 4
        total += prism([out[index], out[after], hole[after], hole[index]], depth, bevel)
    return total


def _corner_bumper(sign_x, sign_y, half_width, half_height):
    """A chamfered block over a corner, thicker than the case."""
    reach, cut = 0.074, 0.028
    outline = [
        (0.011, 0.011 - cut), (0.011 - cut, 0.011), (-reach, 0.011), (-reach, -0.018),
        (-0.034, -0.034), (-0.018, -reach), (0.011, -reach),
    ]
    outline = [(sign_x * (half_width + x), sign_y * (half_height + y)) for x, y in outline]
    if sign_x * sign_y < 0:
        outline.reverse()
    return prism(outline, DEPTH + 0.020, 0.0045)


def _stand_matrix(name, top):
    x, y, turn = PLACES[name]
    return Matrix.Translation((x, y, top)) @ Matrix.Rotation(math.radians(turn), 4, "Z")


def face_matrix(name, top=layout.DESK_HEIGHT):
    """A case's own frame on the desk: x right, y up, z towards the visitor."""
    tilt = Matrix.Rotation(math.radians(90 + TILT_DEGREES), 4, "X")
    return _stand_matrix(name, top) @ Matrix.Translation((0, 0, CENTER_HEIGHT)) @ tilt


def _monitor(name, root, builder, lights, made, top):
    stand, face = _stand_matrix(name, top), face_matrix(name, top)
    width, height = SCREEN_SIZE[0] + 2 * BEZEL, SCREEN_SIZE[1] + 2 * BEZEL

    def add(solid, finish="powder_black", density=1.6):
        builder.add(solid.moved(face), finish, density)

    add(_ring((width, height), SCREEN_SIZE, 0.020, 0.003).at(z=-0.008))
    inner = (SCREEN_SIZE[0] + 0.014, SCREEN_SIZE[1] + 0.014)
    add(_ring(inner, (SCREEN_SIZE[0] - 0.002, SCREEN_SIZE[1] - 0.002), 0.003, 0.001).at(z=0.0115), "rubber", 1.0)
    add(prism(rounded_rectangle(width - 0.004, height - 0.004, 0.012), DEPTH - 0.014).at(z=-DEPTH), "powder_black", 0.7)
    hump = prism(rounded_rectangle(width * 0.72, height * 0.70, 0.02), 0.03, 0.006)
    add(hump.turned(180, "Y").at(z=-DEPTH), "steel_dark", 0.6)
    for sign_x in (-1, 1):
        for sign_y in (-1, 1):
            add(_corner_bumper(sign_x, sign_y, width / 2, height / 2).at(z=-DEPTH - 0.003), "steel_dark")
            for along, down in ((0.018, 0.050), (0.050, 0.018)):
                screw = cylinder(0.0046, 0.0025, 6).at(
                    sign_x * (width / 2 - along), sign_y * (height / 2 - down), 0.0165
                )
                add(screw, "steel_bare", 0.6)
        grip = box((0.016, 0.14, 0.034), 0.003).at(sign_x * (width / 2 + 0.004), 0, -0.026)
        add(grip, "rubber", 0.7)
    for along in (-0.13, 0.13):
        add(box((0.085, 0.004, 0.012), 0.001).at(along, height / 2 - 0.0005, -0.022), "steel_dark", 0.6)
        add(box((0.055, 0.005, 0.0035), 0.001).at(along, height / 2 - BEZEL / 2, 0.0125), "rubber", 0.6)
    for index in range(5):
        button = box((0.011, 0.0055, 0.004), 0.001).at(0.115 + index * 0.018, -height / 2 + BEZEL * 0.45, 0.0130)
        add(button, "rubber", 0.7)
    lamp = box((0.0035, 0.0035, 0.002)).at(0.218, -height / 2 + BEZEL * 0.45, 0.0130)
    lights.add(lamp.moved(face), material="Desk_Light")

    _foot(builder, stand)
    _screen(name, root, made, face)


def _foot(builder, stand):
    def add(solid, finish="powder_black", density=1.2):
        builder.add(solid.moved(stand), finish, density)

    add(standing_box((0.30, 0.17, 0.012), 0.003).at(0, 0.075))
    for side in (-1, 1):
        add(beam((side * 0.10, 0.02, 0.008), (side * 0.165, -0.085, 0.008), 0.034, 0.012, 0.002), "steel_dark")
        add(cylinder(0.016, 0.016, 12, 0.002).at(side * 0.165, -0.085), "rubber", 0.7)
        add(cylinder(0.007, 0.004, 6).at(side * 0.125, 0.13, 0.012), "steel_bare", 0.5)
    add(standing_box((0.115, 0.034, 0.30), 0.005).at(0, 0.115, 0.012), "steel_dark")
    for side in (-1, 1):
        add(standing_box((0.018, 0.050, 0.27), 0.004).at(side * 0.062, 0.112, 0.012))
    add(rod((-0.088, 0.100, 0.30), (0.088, 0.100, 0.30), 0.020, 14), "steel_bare")
    add(box((0.13, 0.050, 0.13), 0.006).at(0, 0.088, 0.33))


def _screen(name, root, made, face):
    """The glass: one quad facing the visitor, 0 to 1 from its lower left."""
    half_x, half_y = SCREEN_SIZE[0] / 2, SCREEN_SIZE[1] / 2
    solid, uv = rig.quad(((-half_x, -half_y, 0), (half_x, -half_y, 0), (half_x, half_y, 0), (-half_x, half_y, 0)))
    builder = rig.Builder()
    builder.add(solid, material="Screen", uv=uv)
    builder.node(
        f"SCREEN_{name}", made, root, face @ Matrix.Translation((0, 0, 0.0085)),
        resolution_hint=list(RESOLUTION), size_m=list(SCREEN_SIZE),
    )


def build(root, builder, lights, made, top):
    for name in PLACES:
        _monitor(name, root, builder, lights, made, top)
