"""The mouse: a shell in pieces, so that its buttons and its wheel move."""

import math

from mathutils import Matrix, Vector

from . import rig
from .solid import Solid, lathe, prism

WIDTH, LENGTH = 0.066, 0.118
RINGS, SIDES = 11, 20
# Along the mouse from its rear: where the buttons begin, and the wheel
BUTTONS_FROM, WHEEL_AT = 0.57, 0.84


def _height(share):
    return 0.011 + 0.029 * math.sin(math.pi * min(1, 0.10 + 0.80 * (1 - share) ** 0.85)) ** 0.8


def _along(share):
    return LENGTH * (share - 0.5)


def _ring(share):
    """Across the shell at a share of its length, from the right over to the left."""
    waist = 0.94 - 0.13 * math.sin(math.pi * share)
    ends = min(1, 4 * min(share, 1 - share) + 0.32) ** 0.35
    half, tall = WIDTH / 2 * waist * ends, _height(share)
    return [
        Vector((
            half * math.copysign(abs(math.cos(angle)) ** 0.62, math.cos(angle)),
            _along(share),
            0.0015 + tall * max(math.sin(angle), 0) ** 0.62,
        ))
        for angle in (math.pi * i / (SIDES - 1) for i in range(SIDES))
    ]


def _border(wide):
    """The outside of a grid of rings, in order."""
    last = (RINGS - 1) * wide
    return [
        *range(wide),
        *(row * wide + wide - 1 for row in range(1, RINGS)),
        *range(last + wide - 2, last - 1, -1),
        *(row * wide for row in range(RINGS - 2, 0, -1)),
    ]


def _shell(first, last, columns, lift=0.0, thickness=0.004):
    """A piece of the shell with its edges turned down."""
    shares = [first + (last - first) * i / (RINGS - 1) for i in range(RINGS)]
    lines = [_ring(share)[columns[0]:columns[1]] for share in shares]
    wide = len(lines[0])
    top = [point + Vector((0, 0, lift)) for line in lines for point in line]
    under = [point - Vector((0, 0, thickness)) for point in top]
    faces = [
        (row * wide + i, (row + 1) * wide + i, (row + 1) * wide + i + 1, row * wide + i + 1)
        for row in range(RINGS - 1) for i in range(wide - 1)
    ]
    border = _border(wide)
    faces += [
        (a, b, b + len(top), a + len(top)) for a, b in zip(border, [*border[1:], border[0]])
    ]
    return Solid([*top, *under], faces)


def _foot():
    shares = [i / 12 for i in range(13)]
    outline = [_ring(share)[0] for share in shares]
    outline += [_ring(share)[-1] for share in reversed(shares)]
    return prism([(point.x * 0.97, point.y) for point in outline], 0.010).at(z=0.0012)


def _body(base, made):
    body = rig.Builder()
    body.add(_shell(0.0, 0.56, (0, SIDES)), "powder_black", 1.4)
    for columns in ((0, 5), (SIDES - 5, SIDES)):
        body.add(_shell(0.56, 1.0, columns), "powder_black", 1.4)
    body.add(_foot(), "rubber", 0.6)
    # A floor under the buttons, seen in the gaps about them
    floor = _shell(BUTTONS_FROM, 0.985, (4, SIDES - 4), lift=-0.0035, thickness=0.002)
    body.add(floor, "rubber", 0.6)
    body.node("MOUSE_Body", made, base)


def _buttons(base, made):
    pivot = Vector((0, _along(BUTTONS_FROM), _height(BUTTONS_FROM)))
    middle = SIDES // 2
    for name, columns in (("R", (4, middle)), ("L", (middle, SIDES - 4))):
        button = rig.Builder()
        shell = _shell(BUTTONS_FROM + 0.005, 0.995, columns, lift=0.0004, thickness=0.003)
        button.add(shell.at(*-pivot), "powder_black", 1.4)
        button.node(
            f"MOUSE_Button_{name}", made, base, Matrix.Translation(pivot), press_deg=-1.6, axis="X",
        )


def _wheel(base, made):
    profile = [
        (0.004, -0.0035), (0.0105, -0.0035), (0.012, -0.002),
        (0.012, 0.002), (0.0105, 0.0035), (0.004, 0.0035),
    ]
    wheel = rig.Builder()
    wheel.add(lathe(profile, 18, is_closed=True).turned(90, "Y"), "rubber")
    place = Matrix.Translation((0, _along(WHEEL_AT), _height(WHEEL_AT) - 0.0055))
    wheel.node("MOUSE_Wheel", made, base, place, axis="X", deg_per_notch=15.0)


def build(root, made, matrix):
    base = rig.empty("MOUSE_Root", root, matrix)
    _body(base, made)
    _buttons(base, made)
    _wheel(base, made)
