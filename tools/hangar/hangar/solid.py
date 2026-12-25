"""Plain shapes as vertices and faces, before they are anybody's mesh."""

import math
from dataclasses import dataclass, field

import bmesh
from mathutils import Matrix, Vector


@dataclass
class Solid:
    """Vertices in metres and the faces over them, wound outwards."""

    vertices: list = field(default_factory=list)
    faces: list = field(default_factory=list)

    def moved(self, matrix):
        return Solid([matrix @ v for v in self.vertices], self.faces)

    def at(self, x=0.0, y=0.0, z=0.0):
        return self.moved(Matrix.Translation((x, y, z)))

    def turned(self, degrees, axis="Z"):
        return self.moved(Matrix.Rotation(math.radians(degrees), 4, axis))

    def __add__(self, other):
        first = len(self.vertices)
        faces = [tuple(i + first for i in face) for face in other.faces]
        return Solid([*self.vertices, *other.vertices], [*self.faces, *faces])


def _from_bmesh(shape):
    shape.verts.index_update()
    solid = Solid(
        [v.co.copy() for v in shape.verts],
        [tuple(v.index for v in face.verts) for face in shape.faces],
    )
    shape.free()
    return solid


def _bevel(shape, edges, width, segments):
    bmesh.ops.bevel(
        shape, geom=edges, offset=width, segments=segments, profile=0.5, affect="EDGES",
        clamp_overlap=True,
    )


def box(size, bevel=0.0, segments=1):
    """A box about the origin, its edges cut so that they catch the light."""
    shape = bmesh.new()
    bmesh.ops.create_cube(shape, size=1, matrix=Matrix.Diagonal((*size, 1)))
    if bevel:
        _bevel(shape, list(shape.edges), bevel, segments)
    return _from_bmesh(shape)


def standing_box(size, bevel=0.0, segments=1):
    """A box standing on z = 0."""
    return box(size, bevel, segments).at(z=size[2] / 2)


def prism(outline, depth, bevel=0.0, segments=1):
    """An outline in x, y pushed up from z = 0. The outline runs anticlockwise."""
    shape = bmesh.new()
    low = [shape.verts.new((x, y, 0)) for x, y in outline]
    high = [shape.verts.new((x, y, depth)) for x, y in outline]
    shape.faces.new(reversed(low))
    top = shape.faces.new(high)
    for index in range(len(outline)):
        after = (index + 1) % len(outline)
        shape.faces.new((low[index], low[after], high[after], high[index]))
    if bevel:
        _bevel(shape, list(top.edges), bevel, segments)
    return _from_bmesh(shape)


def lathe(profile, sides=16, is_closed=False):
    """A profile of (radius, z) turned about Z, from the bottom outside up."""
    vertices, faces, rings = [], [], []
    for radius, z in profile:
        if radius < 1e-6:
            rings.append([len(vertices)] * sides)
            vertices.append(Vector((0, 0, z)))
            continue
        rings.append(list(range(len(vertices), len(vertices) + sides)))
        for side in range(sides):
            angle = 2 * math.pi * side / sides
            vertices.append(Vector((radius * math.cos(angle), radius * math.sin(angle), z)))
    pairs = list(zip(rings, rings[1:]))
    if is_closed:
        pairs.append((rings[-1], rings[0]))
    for low, high in pairs:
        for side in range(sides):
            after = (side + 1) % sides
            corners = (low[side], low[after], high[after], high[side])
            face = tuple(dict.fromkeys(corners))
            if len(face) > 2:
                faces.append(face)
    return Solid(vertices, faces)


def cylinder(radius, length, sides=12, bevel=0.0):
    """A closed cylinder standing on z = 0."""
    if bevel:
        profile = [
            (0, 0), (radius - bevel, 0), (radius, bevel),
            (radius, length - bevel), (radius - bevel, length), (0, length),
        ]
    else:
        profile = [(0, 0), (radius, 0), (radius, length), (0, length)]
    return lathe(profile, sides)


def between(start, end, solid_of_length):
    """Stand a solid made for a length between two points."""
    start, end = Vector(start), Vector(end)
    along = end - start
    turn = along.to_track_quat("Z", "Y").to_matrix().to_4x4()
    return solid_of_length(along.length).moved(Matrix.Translation(start) @ turn)


def beam(start, end, width, height=None, bevel=0.0):
    """A square bar from one point to another."""
    return between(start, end, lambda length: standing_box((width, height or width, length), bevel))


def rod(start, end, radius, sides=8):
    return between(start, end, lambda length: cylinder(radius, length, sides))


def across_path(path):
    """Directions across a path that never twist."""
    tangents = []
    for index in range(len(path)):
        before, after = path[max(index - 1, 0)], path[min(index + 1, len(path) - 1)]
        tangents.append((after - before).normalized())
    up = Vector((0, 0, 1)) if abs(tangents[0].z) < 0.9 else Vector((1, 0, 0))
    across = tangents[0].cross(up).normalized()
    frames = []
    for tangent in tangents:
        across = (across - tangent * across.dot(tangent)).normalized()
        frames.append((across, tangent.cross(across)))
    return frames


def tube(path, radius, sides=8, has_caps=True):
    """A round tube along a path. The radius may be one for each point."""
    path = [Vector(point) for point in path]
    radii = radius if hasattr(radius, "__len__") else [radius] * len(path)
    vertices, faces = [], []
    for point, (across, up), reach in zip(path, across_path(path), radii):
        for side in range(sides):
            angle = 2 * math.pi * side / sides
            vertices.append(point + (across * math.cos(angle) + up * math.sin(angle)) * reach)
    for ring in range(len(path) - 1):
        for side in range(sides):
            after = (side + 1) % sides
            low, high = ring * sides, (ring + 1) * sides
            faces.append((low + side, low + after, high + after, high + side))
    if has_caps:
        last = (len(path) - 1) * sides
        faces.append(tuple(reversed(range(sides))))
        faces.append(tuple(range(last, last + sides)))
    return Solid(vertices, faces)


def curve(points, steps=8):
    """A smooth path through points, for the tubes to follow."""
    points = [Vector(p) for p in points]
    points = [2 * points[0] - points[1], *points, 2 * points[-1] - points[-2]]
    path = []
    for a, b, c, d in zip(points, points[1:], points[2:], points[3:]):
        for step in range(steps):
            t = step / steps
            path.append(
                0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t**2
                       + (3 * b - a - 3 * c + d) * t**3)
            )
    path.append(points[-2])
    return path


def rounded_rectangle(width, height, radius, steps=3):
    """An anticlockwise outline about the origin."""
    outline = []
    corners = ((1, 1, 0), (-1, 1, 90), (-1, -1, 180), (1, -1, 270))
    for sign_x, sign_y, first in corners:
        center_x = sign_x * (width / 2 - radius)
        center_y = sign_y * (height / 2 - radius)
        for step in range(steps + 1):
            angle = math.radians(first + 90 * step / steps)
            outline.append(
                (center_x + radius * math.cos(angle), center_y + radius * math.sin(angle))
            )
    return outline
