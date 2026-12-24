"""A full mechanical keyboard, a node for each key.

Keys of one size share one mesh whose legend lies in the first cell of the
atlas, which is empty. A key's own legend is `legend_uv_offset` further.
"""

import math

from mathutils import Matrix, Vector

from . import legends, rig
from .solid import Solid, box, prism, rounded_rectangle

UNIT = 0.01905
GAP = 0.0011
CAP_HEIGHT = 0.0082
TRAVEL = 0.0038
TILT_DEGREES = 4.5
PLATE_HEIGHT = 0.0175

# Rows from the back. A number is a gap in units, a pair is a code and its width.
_ROWS = (
    (0.0, ("Escape", 1), 1, *((f"F{n}", 1) for n in range(1, 5)), 0.5,
     *((f"F{n}", 1) for n in range(5, 9)), 0.5, *((f"F{n}", 1) for n in range(9, 13)), 0.25,
     ("PrintScreen", 1), ("ScrollLock", 1), ("Pause", 1)),
    (1.25, ("Backquote", 1), *((f"Digit{n % 10}", 1) for n in range(1, 11)), ("Minus", 1),
     ("Equal", 1), ("Backspace", 2), 0.25, ("Insert", 1), ("Home", 1), ("PageUp", 1), 0.25,
     ("NumLock", 1), ("NumpadDivide", 1), ("NumpadMultiply", 1), ("NumpadSubtract", 1)),
    (2.25, ("Tab", 1.5), *((f"Key{c}", 1) for c in "QWERTYUIOP"), ("BracketLeft", 1),
     ("BracketRight", 1), ("Enter", "enter"), 0.25, ("Delete", 1), ("End", 1), ("PageDown", 1), 0.25,
     ("Numpad7", 1), ("Numpad8", 1), ("Numpad9", 1), ("NumpadAdd", "tall")),
    (3.25, ("CapsLock", 1.75), *((f"Key{c}", 1) for c in "ASDFGHJKL"), ("Semicolon", 1),
     ("Quote", 1), ("Backslash", 1), 1.25, 3.5, ("Numpad4", 1), ("Numpad5", 1), ("Numpad6", 1)),
    (4.25, ("ShiftLeft", 1.25), ("IntlBackslash", 1), *((f"Key{c}", 1) for c in "ZXCVBNM"),
     ("Comma", 1), ("Period", 1), ("Slash", 1), ("ShiftRight", 2.75), 1.25, ("ArrowUp", 1), 1.25,
     ("Numpad1", 1), ("Numpad2", 1), ("Numpad3", 1), ("NumpadEnter", "tall")),
    (5.25, ("ControlLeft", 1.25), ("MetaLeft", 1.25), ("AltLeft", 1.25), ("Space", 6.25),
     ("AltRight", 1.25), ("MetaRight", 1.25), ("ContextMenu", 1.25), ("ControlRight", 1.25), 0.25,
     ("ArrowLeft", 1), ("ArrowDown", 1), ("ArrowRight", 1), 0.25, ("Numpad0", 2), ("NumpadDecimal", 1)),
)
_COLUMNS, _DEEP = 22.5, 6.25


def places():
    """Every key: its code, its shape, and its middle in units from the middle."""
    found = []
    for start, *row in _ROWS:
        x = 0.0
        for item in row:
            if not isinstance(item, tuple):
                x += item
                continue
            code, shape = item
            wide = {"enter": 1.5, "tall": 1}.get(shape, shape)
            tall = 2 if shape in ("enter", "tall") else 1
            found.append((code, shape, x + wide / 2 - _COLUMNS / 2, _DEEP / 2 - start - tall / 2))
            x += wide
    return found


def _outline(shape):
    """A key's outline at its foot, about its middle."""
    if shape == "enter":
        right, left, step = 0.75 * UNIT, -0.75 * UNIT, -0.5 * UNIT
        half = GAP / 2
        return [
            (step + half, -UNIT + half), (right - half, -UNIT + half), (right - half, UNIT - half),
            (left + half, UNIT - half), (left + half, half), (step + half, half),
        ]
    wide, tall = (1, 2) if shape == "tall" else (shape, 1)
    return rounded_rectangle(wide * UNIT - GAP, tall * UNIT - GAP, 0.0014, 1)


def _shrunk(outline, by):
    """An outline moved inwards by a distance, corner by corner."""
    result = []
    for index, corner in enumerate(outline):
        before, after = Vector(outline[index - 1]), Vector(outline[(index + 1) % len(outline)])
        corner = Vector(corner)
        first, second = (corner - before).normalized(), (after - corner).normalized()
        inward = Vector((-first.y, first.x)), Vector((-second.y, second.x))
        middle = (inward[0] + inward[1]).normalized()
        result.append(tuple(corner + middle * by / max(middle.dot(inward[0]), 0.35)))
    return result


def _legend_square(top):
    """The square of a cap the legend is printed in: at its back left."""
    left, high = min(p[0] for p in top), max(p[1] for p in top)
    size = 0.0128
    return left + 0.0002, high - size - 0.0002, size


def _cap(shape):
    """A keycap: a skirt that leans in, a soft edge, and its legend's square."""
    foot = _outline(shape)
    shoulder, top = _shrunk(foot, 0.0014), _shrunk(foot, 0.0024)
    rings = [(foot, 0.0), (shoulder, CAP_HEIGHT - 0.0010), (top, CAP_HEIGHT)]
    vertices = [Vector((x, y, z)) for ring, z in rings for x, y in ring]
    size = len(foot)
    faces = [
        (level * size + i, level * size + (i + 1) % size, (level + 1) * size + (i + 1) % size, (level + 1) * size + i)
        for level in range(2) for i in range(size)
    ]
    faces.append(tuple(range(2 * size, 3 * size)))
    blank = legends.blank_uv()
    uvs = [blank] * len(vertices)
    # The print lies a hair above the cap, so that caps need no odd cuts
    x, y, print_size = _legend_square(top)
    first = len(vertices)
    corners = ((0, 0), (1, 0), (1, 1), (0, 1))
    vertices += [Vector((x + u * print_size, y + v * print_size, CAP_HEIGHT + 0.00006)) for u, v in corners]
    uvs += [legends.cell_uv(0, u, v) for u, v in corners]
    faces.append(tuple(range(first, first + 4)))
    return Solid(vertices, faces), uvs


def _case(builder, lights, matrix):
    width, depth = _COLUMNS * UNIT + 0.016, _DEEP * UNIT + 0.018
    tray = prism(rounded_rectangle(width, depth, 0.006), PLATE_HEIGHT - 0.004, 0.0015)
    builder.add(tray.at(z=-0.004).moved(matrix), "powder_black", 1.8)
    rim = 0.006
    long = box((width, rim, 0.012), 0.0015).at(z=PLATE_HEIGHT - 0.001)
    short = box((rim, depth - 2 * rim, 0.012), 0.0015).at(z=PLATE_HEIGHT - 0.001)
    for side in (-1, 1):
        for edge in (long.at(y=side * (depth - rim) / 2), short.at(side * (width - rim) / 2)):
            builder.add(edge.moved(matrix), "steel_dark", 1.4)
    glow, uv = rig.quad(tuple(
        (x * (width / 2 - rim), y * (depth / 2 - rim), PLATE_HEIGHT - 0.0028)
        for x, y in ((-1, -1), (1, -1), (1, 1), (-1, 1))
    ))
    lights.add(glow.moved(matrix), material="Key_Glow", uv=uv)
    for x in (-0.19, 0.19):
        foot = box((0.034, 0.012, 0.012), 0.002).at(x, depth / 2 - 0.014, -0.006)
        builder.add(foot.moved(matrix), "rubber", 0.5)


def build(root, builder, lights, made, matrix):
    tilt = matrix @ Matrix.Translation((0, 0, 0.0085)) @ Matrix.Rotation(math.radians(TILT_DEGREES), 4, "X")
    _case(builder, lights, tilt)
    base = rig.empty(
        "KEYBOARD_Root", root, tilt @ Matrix.Translation((0, 0, PLATE_HEIGHT)),
        legend_grid=[legends.COLUMNS, legends.ROWS], layouts=["qwerty", "azerty"],
    )
    caps = {}
    for code, shape, x, y in places():
        if shape not in caps:
            solid, uvs = _cap(shape)
            cap = rig.Builder()
            cap.add(solid, material="Key_Cap", uv=uvs)
            caps[shape] = cap.mesh(f"KEYCAP_{shape}", made)
        offset = legends.offset_of(code)
        rig.instance(
            f"KEY_{code}", caps[shape], base, Matrix.Translation((x * UNIT, y * UNIT, 0)),
            travel_m=TRAVEL, legend_uv_offset=list(offset),
        )
