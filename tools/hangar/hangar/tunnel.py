"""The exhaust tunnel: the steel mouth behind the nozzles that swallows their flames.

As in a hush house: a bell mouth in a square frame, a ring that sprays water, a
perforated liner that goes back into the dark, and a stack that turns the gas up.
It runs on rails, as it is rolled up to a jet's tail.
"""

import math

from mathutils import Matrix, Vector

from . import layout, rig
from .shell import at_floor
from .solid import Solid, beam, box, lathe, rod, standing_box, tube

# Turned so that z runs aft, its mouth at the origin, up its y
PLACE = Matrix.Translation((0, layout.TUNNEL_Y, layout.TUNNEL_Z)) @ Matrix.Rotation(math.radians(90), 4, "X")

SIDES = 36
LIP_RADIUS = 2.20
SPRAY_RADIUS = 2.36
SHELL_RADIUS = 1.98
FRAME_HALF_WIDTH = 2.72
FRAME_TOP = 2.72
FRAME_BOTTOM = layout.FLOOR_Z - layout.TUNNEL_Z + 0.10
PLATE_DEPTH = 0.20
SHELL_END = 6.7
STACK_END = 9.0
SPRAY_JETS = 24
LAMP_ANGLES = (35, 145, 215, 325)
# Leaning to the mouth, for the jet's side to see each
_LAMP = ((0.03, -0.055, -0.02), (0.03, 0.055, -0.02), (0, 0.055, 0.05), (0, -0.055, 0.05))

# Off the lightmap: these are far, dark and mostly seen by the flames' light
DENSITY = 0.3

# Radius and depth, from inside the throat round the lip to the plate
_LIP = (
    (layout.TUNNEL_RADIUS, 0.42), (1.77, 0.18), (1.84, 0.02), (1.94, -0.08), (2.05, -0.12),
    (2.14, -0.09), (LIP_RADIUS, 0.0), (LIP_RADIUS, PLATE_DEPTH),
)


def radius_at(depth):
    """The liner closes towards its end, and looks deeper than it is."""
    share = min(max(depth / layout.TUNNEL_LENGTH, 0), 1)
    return layout.TUNNEL_RADIUS + (layout.TUNNEL_END_RADIUS - layout.TUNNEL_RADIUS) * share


def rib_depths():
    count = int(layout.TUNNEL_LENGTH / layout.TUNNEL_RIB_PITCH)
    return [(index + 1) * layout.TUNNEL_RIB_PITCH for index in range(count)]


def _liner(root, made):
    """What the flames light from inside: the lip, the liner's bays and its end."""
    profile = list(reversed(_LIP))
    for depth in rib_depths():
        radius = radius_at(depth)
        profile += [
            (radius, depth - 0.07), (radius - 0.10, depth - 0.05),
            (radius - 0.10, depth + 0.05), (radius, depth + 0.07),
        ]
    end = layout.TUNNEL_LENGTH
    profile += [(radius_at(end), end + 0.2), (0.9, end + 0.35), (0, end + 0.42)]
    # Wound to be seen from within
    builder = rig.Builder()
    builder.add(_rounded(lathe(list(reversed(profile)), SIDES).moved(PLACE)), material="Tunnel_Liner")
    _without_uv(builder.node(
        "TUNNEL_Liner", made, root, mouth_m=-layout.TUNNEL_Y, height_m=layout.TUNNEL_Z,
        length_m=layout.TUNNEL_LENGTH, rib_pitch_m=layout.TUNNEL_RIB_PITCH, radius_m=layout.TUNNEL_RADIUS,
    ))


def _without_uv(node):
    """Its material works out its look from where it is."""
    while node.data.uv_layers:
        node.data.uv_layers.remove(node.data.uv_layers[0])


def _lamps(root, made):
    """Four rows of small lamps, that tell how deep it is."""
    builder = rig.Builder()
    for depth in rib_depths():
        reach = radius_at(depth) - 0.115
        for degrees in LAMP_ANGLES:
            angle = math.radians(degrees)
            place = Matrix.Translation((reach * math.cos(angle), reach * math.sin(angle), depth))
            lamp = Solid([Vector(c) for c in _LAMP], [(0, 1, 2, 3)])
            builder.add(lamp.moved(PLACE @ place @ Matrix.Rotation(angle, 4, "Z")), material="Tunnel_Lamp")
    _without_uv(builder.node("LIGHT_Tunnel", made, root, states="lit, daylight"))


def _on_frame(angle):
    """Where a ray from the middle leaves the square frame."""
    x, y = math.cos(angle), math.sin(angle)
    limit_y = FRAME_TOP if y > 0 else -FRAME_BOTTOM
    reach = min(FRAME_HALF_WIDTH / max(abs(x), 1e-6), limit_y / max(abs(y), 1e-6))
    return x * reach, y * reach


def _plate():
    """The square plate round the mouth, which faces the jet."""
    corners = [math.atan2(y, x) for x in (-FRAME_HALF_WIDTH, FRAME_HALF_WIDTH) for y in (FRAME_BOTTOM, FRAME_TOP)]
    angles = sorted({*(2 * math.pi * i / SIDES - math.pi for i in range(SIDES)), *corners})
    vertices = []
    for angle in angles:
        vertices.append(Vector((LIP_RADIUS * math.cos(angle), LIP_RADIUS * math.sin(angle), PLATE_DEPTH)))
        vertices.append(Vector((*_on_frame(angle), PLATE_DEPTH)))
    count = len(angles)
    faces = []
    for index in range(count):
        after = (index + 1) % count
        faces.append((2 * index, 2 * after, 2 * after + 1, 2 * index + 1))
    return Solid(vertices, faces)


def _frame(put):
    put(_plate(), "steel_dark", 0.6)
    low, high, half = FRAME_BOTTOM, FRAME_TOP, FRAME_HALF_WIDTH
    middle = (low + high) / 2
    for x in (-half, half):
        put(box((0.24, high - low + 0.24, 0.34)).at(x, middle, 0.2), "structure", 0.5)
        _stripes(put, x, low, high)
        for level in (low + 0.9, high - 0.9):
            put(box((0.16, 0.34, 0.5)).at(x * 1.045, level, 0.24), "steel_dark", 0.3)
        # Struts back to the shell, against the push of the gas
        foot = (x * 0.55, 1.55, 3.0)
        put(beam((x, high - 0.2, 0.35), foot, 0.12), "structure", 0.3)
    for y in (low, high):
        put(box((2 * half + 0.24, 0.24, 0.34)).at(0, y, 0.2), "structure", 0.5)
    bolts = 20
    for index in range(bolts):
        angle = 2 * math.pi * (index + 0.5) / bolts
        x, y = 2.52 * math.cos(angle), 2.52 * math.sin(angle)
        if y > FRAME_BOTTOM + 0.16:
            put(rod((x, y, PLATE_DEPTH), (x, y, PLATE_DEPTH - 0.035), 0.045, 5), "steel_bare", 0.1)


def _stripes(put, x, low, high, pitch=0.44):
    """Slanted bands up a post, as on all that a hand should keep from."""
    face, half = 0.2 - 0.17 - 0.004, 0.105
    for index in range(int((high - low - 0.3) / pitch)):
        start = low + 0.2 + index * pitch
        band = [(x + half, start), (x - half, start + 0.16), (x - half, start + 0.38), (x + half, start + 0.22)]
        put(Solid([Vector((*corner, face)) for corner in band], [(0, 1, 2, 3)]), "yellow", 0.4)


def _spray(put):
    """The ring of water before the lip, its nozzles leaning in, and its feed."""
    ring = [
        Vector((SPRAY_RADIUS * math.cos(a), SPRAY_RADIUS * math.sin(a), 0.02))
        for a in (2 * math.pi * i / 28 for i in range(29))
    ]
    put(tube(ring, 0.045, 5, has_caps=False), "steel_bare", 0.4)
    for index in range(SPRAY_JETS):
        angle = 2 * math.pi * index / SPRAY_JETS
        aim = Vector((math.cos(angle), math.sin(angle), 0))
        put(rod(aim * SPRAY_RADIUS + Vector((0, 0, 0.02)), aim * 2.24 + Vector((0, 0, -0.14)), 0.02, 3), "steel_bare", 0.1)
    corner = Vector((-FRAME_HALF_WIDTH + 0.34, FRAME_BOTTOM + 0.22, 0.02))
    put(tube([(-SPRAY_RADIUS * 0.8, -SPRAY_RADIUS * 0.6, 0.02), (corner.x, corner.y + 0.3, 0.02), corner], 0.05, 6), "steel_bare", 0.3)
    put(box((0.2, 0.26, 0.2)).at(corner.x, corner.y, 0.02), "cart_red", 0.3)


def _shell(put):
    put(lathe([(SHELL_RADIUS, PLATE_DEPTH), (SHELL_RADIUS, SHELL_END)], 24), "steel_dark", DENSITY)
    for index in range(5):
        depth = 0.9 + index * 1.25
        hoop = [(SHELL_RADIUS, depth), (2.12, depth), (2.12, depth + 0.1), (SHELL_RADIUS, depth + 0.1)]
        put(lathe(hoop, 24), "structure", DENSITY)


def _stack(put):
    """The box at its end, which turns the gas up."""
    low, high = FRAME_BOTTOM + 0.2, 4.3
    middle, depth = (low + high) / 2, STACK_END - SHELL_END
    put(box((4.3, high - low, depth)).at(0, middle, SHELL_END + depth / 2), "steel_dark", DENSITY)
    for x in (-1.6, 0, 1.6):
        put(box((0.14, high - low, 0.12)).at(x, middle, SHELL_END - 0.06), "structure", DENSITY)
    for level in range(6):
        put(box((4.5, 0.10, depth + 0.2)).at(0, high - 0.1 - level * 0.32, SHELL_END + depth / 2), "structure", DENSITY)


def _carriage(builder):
    """What it rolls on."""
    front, back = layout.TUNNEL_Y - 0.1, layout.DOORS_Y + 0.9
    for x in (-1.5, 1.5):
        builder.add(box((0.09, front + 1.6 - back, 0.03)).at(x, (front + 1.6 + back) / 2, layout.FLOOR_Z + 0.015), "steel_dark", 0.3)
        builder.add(beam((x, front, layout.FLOOR_Z + 0.27), (x, back + 0.4, layout.FLOOR_Z + 0.27), 0.18, 0.2), "structure", DENSITY)
        for y in (front - 0.5, front - 4.0, back + 1.0):
            wheel = lathe([(0, -0.05), (0.14, -0.05), (0.14, 0.05), (0, 0.05)], 14).turned(90, "Y")
            builder.add(wheel.moved(at_floor(x, y)).at(z=0.17), "steel_bare", 0.2)
    for y in (front - 1.4, front - 3.2, front - 5.0):
        saddle = standing_box((2.6, 0.2, 0.5)).moved(at_floor(0, y)).at(z=0.2)
        builder.add(saddle, "structure", DENSITY)


def _rounded(solid):
    """On a grid of a millimetre, whose numbers take half as many bytes."""
    return Solid([Vector(round(c * 1024) / 1024 for c in v) for v in solid.vertices], solid.faces)


def build(root, builder, made):
    def put(solid, finish, density=1.0):
        builder.add(_rounded(solid.moved(PLACE)), finish, density)

    _liner(root, made)
    _lamps(root, made)
    _frame(put)
    _spray(put)
    _shell(put)
    _stack(put)
    _carriage(builder)
