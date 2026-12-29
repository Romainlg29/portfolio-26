"""Small parts that dress a thing's face: plates, vents, latches, gauges, letters.

Each is made about the origin to be seen from -Y, x across and z up. What is
hung on a face is one chart of the lightmap, whatever its number of parts, so
its back must go: see `front_of`.
"""

import functools

import bpy
from mathutils import Vector

from .solid import Solid, box, cylinder, lathe, rod, tube

FONT = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"
FRONT = Vector((0, -1, 0))
# How far a letter stands off its plate, so that the two never flicker
LETTER_LIFT = 0.0015
# A face that looks this far aside is still seen past an edge
_LEAST_FACING = -0.35


def together(solids):
    """Many solids as one."""
    whole = Solid()
    for solid in solids:
        whole += solid
    return whole


def front_of(solid, towards=FRONT):
    """A solid without the faces that look away."""
    kept = []
    for face in solid.faces:
        points = [solid.vertices[i] for i in face]
        area = sum((a.cross(b) for a, b in zip(points, [*points[1:], points[0]])), Vector())
        if area.length and area.normalized().dot(towards) > _LEAST_FACING:
            kept.append(face)
    used = {old: new for new, old in enumerate(sorted({i for face in kept for i in face}))}
    return Solid(
        [solid.vertices[i] for i in used], [tuple(used[i] for i in face) for face in kept]
    )


def pad(width, height, depth, slope=0.004):
    """A plate whose edges lean in: a chamfer for the price of a box."""
    corners = ((-1, -1), (1, -1), (1, 1), (-1, 1))
    back = [Vector((x * width / 2, 0, z * height / 2)) for x, z in corners]
    face = [Vector((x * (width / 2 - slope), -depth, z * (height / 2 - slope))) for x, z in corners]
    sides = [(i, (i + 1) % 4, (i + 1) % 4 + 4, i + 4) for i in range(4)]
    return Solid([*back, *face], [(4, 5, 6, 7), *sides])


def spot(width, height, lift=LETTER_LIFT):
    """One face, for what is only ink or a hole: it has no edge to see."""
    x, z = width / 2, height / 2
    return Solid([Vector((a, -lift, b)) for a, b in ((-x, -z), (x, -z), (x, z), (-x, z))], [(0, 1, 2, 3)])


def disc(radius, depth, sides=10):
    """A round boss or a screw's head."""
    return cylinder(radius, depth, sides).turned(90, "X")


def screws(width, height, radius=0.006, inset=0.018):
    """A head in each corner of a plate."""
    x, z = width / 2 - inset, height / 2 - inset
    return together(disc(radius, 0.004, 6).at(a * x, 0, b * z) for a in (-1, 1) for b in (-1, 1))


def louvres(width, height, count, lean=32):
    """Slats one above the other, each leaning out over the next."""
    pitch = height / count
    return together(
        box((width, 0.005, pitch * 0.95)).turned(-lean, "X").at(0, -0.006, (i + 0.5) * pitch - height / 2)
        for i in range(count)
    )


def handle(width, reach=0.035, radius=0.007):
    """A bent bar to pull by, level."""
    x, bend = width / 2, min(reach, width / 4) * 0.5
    path = [(-x, 0, 0), (-x, bend - reach, 0), (bend - x, -reach, 0),
            (x - bend, -reach, 0), (x, bend - reach, 0), (x, 0, 0)]
    return tube(path, radius, 6)


def latch(size=0.05):
    """A draw latch: its plate, its lever, and the hook it pulls."""
    return together((
        pad(size * 0.6, size, 0.006), pad(size * 0.42, size * 0.62, 0.018).at(0, 0, -size * 0.12),
        pad(size * 0.5, size * 0.28, 0.012).at(0, 0, size * 0.78),
    ))


def hinge(height=0.09):
    """A knuckle and its two leaves."""
    knuckle = cylinder(0.008, height, 6).at(0, -0.006, -height / 2)
    return knuckle + pad(0.05, height * 0.92, 0.004, 0.002)


def gauge(radius=0.045):
    """A dial's rim, and apart from it the needle."""
    rim = lathe([(radius, 0), (radius * 1.12, 0.004), (radius * 1.12, 0.016), (radius * 0.94, 0.018),
                 (radius * 0.94, 0.008)], 14).turned(90, "X")
    needle = pad(0.005, radius * 1.1, 0.011, 0.001).at(0, 0, radius * 0.25).turned(-38, "Y")
    return rim, needle


def valve(radius=0.05):
    """A hand wheel with four spokes, on its stem."""
    wheel = tube([(radius * x, -0.05, radius * z) for x, z in _ring(12)], 0.007, 5, has_caps=False)
    spokes = together(
        rod((-radius * x, -0.05, -radius * z), (radius * x, -0.05, radius * z), 0.005, 4)
        for x, z in ((1, 0), (0, 1))
    )
    return wheel + spokes + rod((0, 0, 0), (0, -0.056, 0), 0.009, 6)


def _ring(count):
    from math import cos, pi, sin

    return [(cos(2 * pi * i / count), sin(2 * pi * i / count)) for i in range(count + 1)]


@functools.cache
def _flat_text(text):
    """A line of capitals one unit high, its middle at the origin."""
    curve = bpy.data.curves.new("Letters", "FONT")
    curve.body = text
    curve.font = bpy.data.fonts.load(FONT, check_existing=True)
    curve.resolution_u = 1
    curve.align_x, curve.align_y = "CENTER", "CENTER"
    node = bpy.data.objects.new("Letters", curve)
    mesh = node.to_mesh()
    vertices = [vertex.co.copy() for vertex in mesh.vertices]
    faces = [tuple(face.vertices) for face in mesh.polygons]
    node.to_mesh_clear()
    bpy.data.objects.remove(node)
    bpy.data.curves.remove(curve)
    tall = max(v.y for v in vertices) - min(v.y for v in vertices)
    middle = (max(v.y for v in vertices) + min(v.y for v in vertices)) / 2
    return [Vector((v.x / tall, 0, (v.y - middle) / tall)) for v in vertices], faces


def letters(text, height):
    """Words as flat faces: they need no picture, and stay sharp from a hand away."""
    vertices, faces = _flat_text(text)
    solid = Solid([v * height + Vector((0, -LETTER_LIFT, 0)) for v in vertices], faces)
    normal = _facing(solid)
    return solid if normal < 0 else Solid(solid.vertices, [tuple(reversed(f)) for f in faces])


def _facing(solid):
    a, b, c = (solid.vertices[i] for i in solid.faces[0][:3])
    return (b - a).cross(c - a).y
