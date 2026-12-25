"""The front of the exhaust tunnel: its plate, its square frame, its water ring.

All that a visitor beside the nozzles sees from close. Everything here is in the
tunnel's own frame: the mouth at the origin, y up, z aft.
"""

import math

from mathutils import Matrix, Vector

from . import layout
from .solid import Solid, beam, box, cylinder, lathe, prism, rod, tube

MOUTH_SIDES = 96
LIP_RADIUS = 2.20
FLANGE_RADIUS = 2.31
SPRAY_RADIUS = 2.37
# Clear of the frame's lower beam, which it crosses
SPRAY_DEPTH = -0.03
FRAME_HALF_WIDTH = 2.72
FRAME_TOP = 2.72
FRAME_BOTTOM = layout.FLOOR_Z - layout.TUNNEL_Z + 0.10
PLATE_DEPTH = 0.20
POST_FRONT = 0.03
SPRAY_JETS = 24
SPRAY_CLAMPS = 16
MOUTH_BOLTS = 48
# Blender's axis along which the mouth is looked into
_AHEAD = 1


def around(radius, degrees, depth=0.0):
    angle = math.radians(degrees)
    return Vector((radius * math.cos(angle), radius * math.sin(angle), depth))


def turned_to(degrees):
    """What is made along x, about the tunnel's axis."""
    return Matrix.Rotation(math.radians(degrees), 4, "Z")


def joined(solids):
    """One solid of many, whose light then shares one chart."""
    whole = Solid()
    for solid in solids:
        first = len(whole.vertices)
        whole.vertices.extend(solid.vertices)
        whole.faces.extend(tuple(i + first for i in face) for face in solid.faces)
    return whole


def stud(radius, height, sides=6):
    """A short cylinder on z = 0, without the end that nobody sees."""
    side = lathe([(radius, 0), (radius, height)], sides)
    return Solid(side.vertices, [*side.faces, tuple(range(sides, 2 * sides))])


def bolt(radius=0.022, height=0.022, washer=0.006):
    """A hexagonal head on its washer, standing on z = 0."""
    return stud(radius * 1.75, washer, 8) + stud(radius, height, 6).at(z=washer)


def bolts_ahead(places, radius=0.022, height=0.022):
    """Bolts that face the jet, each at x, y and depth."""
    each = bolt(radius, height).turned(180, "X")
    return joined(each.turned(37 * index % 60).at(*place) for index, place in enumerate(places))


def coupling(radius, half=0.028, sides=12):
    """Two flanges bolted together, about z."""
    return lathe([(radius * 0.4, -half), (radius, -half), (radius, half), (radius * 0.4, half)], sides)


def _on_frame(angle):
    """Where a ray from the middle leaves the square frame."""
    x, y = math.cos(angle), math.sin(angle)
    limit_y = FRAME_TOP if y > 0 else -FRAME_BOTTOM
    reach = min(FRAME_HALF_WIDTH / max(abs(x), 1e-6), limit_y / max(abs(y), 1e-6))
    return x * reach, y * reach


def _plate():
    """The square plate round the mouth, which faces the jet."""
    corners = [math.atan2(y, x) for x in (-FRAME_HALF_WIDTH, FRAME_HALF_WIDTH) for y in (FRAME_BOTTOM, FRAME_TOP)]
    sides = MOUTH_SIDES
    angles = sorted({*(2 * math.pi * i / sides - math.pi for i in range(sides)), *corners})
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


def _mouth_flange(put):
    """The bolted ring that holds the lip to the plate."""
    front = PLATE_DEPTH - 0.035
    ring = [(FLANGE_RADIUS, PLATE_DEPTH), (FLANGE_RADIUS - 0.006, front), (LIP_RADIUS - 0.005, front)]
    put(lathe(ring, MOUTH_SIDES), "steel_dark", 0.4, flat=_AHEAD)
    middle = (LIP_RADIUS + FLANGE_RADIUS) / 2
    put(bolts_ahead([around(middle, 360 * (i + 0.5) / MOUTH_BOLTS, front) for i in range(MOUTH_BOLTS)]), "steel_bare", 0.15, flat=_AHEAD)


def _posts(put):
    low, high, half = FRAME_BOTTOM, FRAME_TOP, FRAME_HALF_WIDTH
    middle, front = (low + high) / 2, POST_FRONT
    for x in (-half, half):
        put(box((0.24, high - low + 0.24, 0.34), 0.014).at(x, middle, 0.2), "structure", 0.7)
        # Struts back to the shell, against the push of the gas
        put(beam((x, high - 0.2, 0.35), (x * 0.55, 1.55, 3.0), 0.12), "structure", 0.3)
        put(beam((x, low + 0.3, 0.35), (x * 0.6, low + 0.1, 2.6), 0.12), "structure", 0.2)
        # Splices, where it comes apart for the road
        for level in (low + 0.95, high - 1.35):
            put(box((0.28, 0.44, 0.025)).at(x, level, front - 0.012), "steel_dark", 0.4)
            put(box((0.03, 0.44, 0.30)).at(x + math.copysign(0.135, x), level, 0.2), "steel_dark", 0.3)
        _hinge(put, x, high - 0.62)
        _hinge(put, x, low + 0.55)
        _foot(put, x)
    splice_bolts = [
        (x + aside, level + up, front - 0.025)
        for x in (-half, half) for level in (low + 0.95, high - 1.35)
        for aside in (-0.08, 0.08) for up in (-0.16, -0.055, 0.055, 0.16)
    ]
    put(bolts_ahead(splice_bolts, 0.017, 0.016), "steel_bare", 0.15, flat=_AHEAD)
    for y in (low, high):
        put(box((2 * half - 0.24, 0.22, 0.32), 0.012).at(0, y, 0.2), "structure", 0.6)


def _hinge(put, x, level):
    """The lug a tow bar or a crane takes it by."""
    side = math.copysign(1, x)
    for up in (-0.07, 0.07):
        put(box((0.17, 0.035, 0.30)).at(x + side * 0.20, level + up, 0.24), "steel_dark", 0.3)
    pin = cylinder(0.035, 0.24, 8).turned(-90, "X").at(x + side * 0.225, level - 0.12, 0.17)
    put(pin, "steel_bare", 0.3)


def _foot(put, x):
    """A plate on the floor, four anchors in it and a screw jack beside."""
    floor = FRAME_BOTTOM - 0.10
    put(box((0.52, 0.03, 0.62), 0.008).at(x, floor + 0.016, 0.2), "steel_dark", 0.4)
    for aside in (-0.20, 0.20):
        for depth in (-0.04, 0.44):
            put(bolt(0.024, 0.03).turned(-90, "X").at(x + aside, floor + 0.03, depth), "steel_bare", 0.1)
    out = x + math.copysign(0.36, x)
    put(box((0.26, 0.10, 0.14), 0.01).at(x + math.copysign(0.24, x), floor + 0.62, 0.2), "structure", 0.3)
    put(cylinder(0.055, 0.42, 10).turned(-90, "X").at(out, floor + 0.38, 0.2), "steel_dark", 0.3)
    put(cylinder(0.026, 0.38, 8).turned(-90, "X").at(out, floor + 0.03, 0.2), "steel_bare", 0.2)
    put(cylinder(0.10, 0.03, 12).turned(-90, "X").at(out, floor + 0.002, 0.2), "steel_dark", 0.2)


def _stiffeners(put):
    """Ribs from the mouth to the frame, and a gusset in each corner."""
    depth, front = 0.085, PLATE_DEPTH
    for quarter in (45, 135, 225, 315):
        for aside in (-13.5, 13.5):
            angle = math.radians(quarter + aside)
            end = Vector((*_on_frame(angle), 0))
            start = end.normalized() * (SPRAY_RADIUS + 0.14)
            stop = end * (1 - 0.13 / max(abs(math.cos(angle)), abs(math.sin(angle))) / end.length)
            along, middle = stop - start, (start + stop) / 2
            place = Matrix.Translation((middle.x, middle.y, front - depth / 2)) @ Matrix.Rotation(angle, 4, "Z")
            put(box((along.length, 0.022, depth)).moved(place), "structure", 0.6)
            put(box((along.length, 0.075, 0.012)).moved(Matrix.Translation((0, 0, -depth / 2)) @ place), "structure", 0.6)
    bolts = []
    for x_sign, y_sign, y_edge in ((1, 1, FRAME_TOP), (-1, 1, FRAME_TOP), (-1, -1, -FRAME_BOTTOM), (1, -1, -FRAME_BOTTOM)):
        x, y = FRAME_HALF_WIDTH + 0.10, y_edge + 0.09
        outline = [(x, y), (x - 0.50, y), (x - 0.50, y - 0.07), (x - 0.07, y - 0.50), (x, y - 0.50)]
        outline = [(a * x_sign, b * y_sign) for a, b in outline]
        if x_sign * y_sign < 0:
            outline.reverse()
        gusset = prism(outline, 0.022, 0.005).at(z=POST_FRONT - 0.022)
        put(_turned_ahead(gusset), "steel_dark", 0.5)
        bolts += [((x - a) * x_sign, (y - b) * y_sign, POST_FRONT - 0.022) for a, b in ((0.07, 0.07), (0.25, 0.05), (0.42, 0.04), (0.05, 0.25), (0.04, 0.42))]
    put(bolts_ahead(bolts, 0.019, 0.018), "steel_bare", 0.15, flat=_AHEAD)


def _turned_ahead(plate):
    """A flat piece whose bevelled side looks at the jet."""
    middle = POST_FRONT - 0.011
    turned = [Vector((v.x, v.y, 2 * middle - v.z)) for v in plate.vertices]
    return Solid(turned, [tuple(reversed(face)) for face in plate.faces])


def _hatch(put):
    """A door in the plate to see behind the lip by: its hinges and its latches."""
    x, y, front = 2.26, 2.24, PLATE_DEPTH
    put(box((0.60, 0.56, 0.030), 0.010).at(x, y, front - 0.015), "steel_dark", 0.8)
    for up in (-0.17, 0.17):
        put(cylinder(0.018, 0.12, 8, 0.004).turned(-90, "X").at(x + 0.31, y + up - 0.06, front - 0.03), "steel_bare", 0.2)
        put(box((0.075, 0.05, 0.025), 0.006).at(x - 0.27, y + up, front - 0.04), "steel_bare", 0.2)
    put(tube([(x - 0.16, y - 0.07, front - 0.02), (x - 0.16, y - 0.07, front - 0.08), (x - 0.16, y + 0.07, front - 0.08), (x - 0.16, y + 0.07, front - 0.02)], 0.010, 6), "steel_bare", 0.2)


def _spray(put):
    """The ring of water before the lip, clamped to the plate, its nozzles leaning in."""
    steps = 64
    ring = [around(SPRAY_RADIUS, 360 * i / steps, SPRAY_DEPTH) for i in range(steps + 1)]
    put(tube(ring, 0.040, 11, has_caps=False), "steel_bare", 0.25)
    for index in range(8):
        place = Matrix.Translation(around(SPRAY_RADIUS, 45 * index + 11, SPRAY_DEPTH)) @ turned_to(45 * index + 11)
        put(coupling(0.080).turned(90, "X").moved(place), "steel_dark", 0.2)
    clamps = []
    for index in range(SPRAY_CLAMPS):
        turn = turned_to(360 * (index + 0.25) / SPRAY_CLAMPS)
        reach = PLATE_DEPTH - SPRAY_DEPTH
        clamps.append(box((0.018, 0.05, reach)).at(SPRAY_RADIUS + 0.052, 0, SPRAY_DEPTH + reach / 2).moved(turn))
        clamps.append(box((0.125, 0.045, 0.014)).at(SPRAY_RADIUS, 0, SPRAY_DEPTH - 0.046).moved(turn))
    put(joined(clamps), "steel_dark", 0.3)
    aim = Matrix.Translation((SPRAY_RADIUS - 0.03, 0, SPRAY_DEPTH - 0.02)) @ Matrix.Rotation(math.radians(-128), 4, "Y")
    nozzle = lathe([(0.016, 0), (0.016, 0.05), (0.030, 0.06), (0.012, 0.115)], 6).moved(aim)
    put(joined(nozzle.moved(turned_to(360 * i / SPRAY_JETS)) for i in range(SPRAY_JETS)), "steel_bare", 0.15)


def _sensors(put):
    """Two pyrometers over the mouth and a camera beside it, on arms."""
    for x, aim_x in ((-1.55, 0.1), (1.55, -0.1)):
        put(beam((x, FRAME_TOP + 0.10, 0.02), (x, FRAME_TOP + 0.10, -0.36), 0.05), "structure", 0.2)
        eye = Vector((x, FRAME_TOP - 0.02, -0.36))
        towards = (Vector((aim_x, 0.6, 1.2)) - eye).normalized()
        put(rod(eye - towards * 0.16, eye + towards * 0.10, 0.045, 12), "steel_dark", 0.3)
        put(rod(eye + towards * 0.10, eye + towards * 0.17, 0.060, 12), "steel_bare", 0.3)
        put(tube([eye - towards * 0.16, eye - towards * 0.24 + Vector((0, 0.05, 0)), Vector((x, FRAME_TOP + 0.14, -0.15)), Vector((x, FRAME_TOP + 0.13, 0.1))], 0.012, 5), "rubber", 0.1)
    x, y = -FRAME_HALF_WIDTH - 0.16, 0.95
    put(beam((x + 0.05, y, 0.1), (x - 0.10, y, -0.22), 0.045), "structure", 0.2)
    put(box((0.13, 0.13, 0.30), 0.015).at(x - 0.12, y + 0.10, -0.26), "steel_dark", 0.4)
    put(box((0.17, 0.012, 0.36), 0.004).at(x - 0.12, y + 0.18, -0.28), "steel_dark", 0.3)
    put(cylinder(0.045, 0.03, 12).turned(180, "X").at(x - 0.12, y + 0.10, -0.41), "glass_black", 0.2)


def build(put):
    put(_plate(), "steel_dark", 1.6)
    _mouth_flange(put)
    _posts(put)
    _stiffeners(put)
    _hatch(put)
    _spray(put)
    _sensors(put)
