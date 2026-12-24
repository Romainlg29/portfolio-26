"""Solid shapes the gear, wells and stores are assembled from.

Each function returns a `Geometry` about the origin; `Geometry.at` puts it in
place. Normals are worked out here, weighted by face area, so that a flat face
stays flat and its bevel rounds the light from one face to the next.
"""

from dataclasses import dataclass

import bpy
import numpy as np
from mathutils import Matrix, Vector
from mathutils.geometry import tessellate_polygon

from .. import rig

UV_PER_METER = 2.0
WHITE = (1.0, 1.0, 1.0)
RED = (1.0, 0.07, 0.05)
BLUE = (0.08, 0.22, 0.75)
AMBER = (0.95, 0.55, 0.12)
# Whether boxes and plates get their chamfers; off below the finest level
_chamfers = True


def chamfer(wanted):
    global _chamfers
    _chamfers = wanted


@dataclass
class Geometry:
    """Polygons with a normal, a texture coordinate and a colour per corner."""

    vertices: np.ndarray
    corners: np.ndarray
    counts: np.ndarray
    normals: np.ndarray
    uvs: np.ndarray
    colors: np.ndarray
    face_materials: np.ndarray
    materials: tuple

    def at(self, matrix):
        """Moved by a matrix, which may mirror."""
        m = np.array(matrix)
        linear = m[:3, :3]
        out = self._with(
            vertices=self.vertices @ linear.T + m[:3, 3],
            normals=_unit(self.normals @ np.linalg.inv(linear)),
        )
        return out._flipped() if np.linalg.det(linear) < 0 else out

    def moved(self, x=0.0, y=0.0, z=0.0):
        return self._with(vertices=self.vertices + (x, y, z))

    def mirrored(self):
        """The other side's: across the plane x = 0."""
        return self.at(np.diag([-1.0, 1, 1, 1]))

    def tinted(self, color):
        return self._with(colors=self.colors * color)

    def triangles(self):
        return int((self.counts - 2).sum())

    def fans(self):
        """The polygons as triangles, for ray casts."""
        starts = np.concatenate([[0], np.cumsum(self.counts)[:-1]])
        return [
            tuple(self.corners[[start, start + i, start + i + 1]])
            for start, count in zip(starts, self.counts)
            for i in range(1, count - 1)
        ]

    def _with(self, **changes):
        return Geometry(**{**self.__dict__, **changes})

    def _flipped(self):
        order = _reversed_corners(self.counts)
        return self._with(
            corners=self.corners[order], normals=self.normals[order],
            uvs=self.uvs[order], colors=self.colors[order],
        )


def _reversed_corners(counts):
    ends = np.cumsum(counts)
    starts = ends - counts
    index = np.arange(ends[-1])
    return np.repeat(starts + ends - 1, counts) - index


def _unit(vectors):
    return vectors / np.maximum(np.linalg.norm(vectors, axis=-1, keepdims=True), 1e-12)


def solid(vertices, faces, material, uvs=None, normals=None, crease_degrees=50):
    """A geometry from vertices and polygons, with its normals and texture
    coordinates worked out where they are not given."""
    vertices = np.asarray(vertices, float).reshape(-1, 3)
    if isinstance(faces, np.ndarray):
        counts = np.full(len(faces), faces.shape[1])
        corners = faces.reshape(-1)
    else:
        counts = np.array([len(face) for face in faces])
        corners = np.array([index for face in faces for index in face])
    corners = corners.astype(np.int64)
    areas = _face_areas(vertices, corners, counts)
    if normals is None:
        normals = _weighted_normals(corners, counts, areas, crease_degrees)
    if uvs is None:
        uvs = _box_projected(vertices, corners, counts, areas)
    return Geometry(
        vertices, corners, counts, normals, np.asarray(uvs, float),
        np.ones((len(corners), 3)), np.zeros(len(counts), int), (material,),
    )


def _face_areas(vertices, corners, counts):
    """Each polygon's normal, as long as twice its area."""
    ends = np.cumsum(counts)
    starts = ends - counts
    following = np.arange(len(corners)) + 1
    following[ends - 1] = starts
    crossed = np.cross(vertices[corners], vertices[corners[following]])
    return np.add.reduceat(crossed, starts)


def _weighted_normals(corners, counts, areas, crease_degrees):
    faces = np.repeat(np.arange(len(counts)), counts)
    order = np.argsort(corners, kind="stable")
    valence = np.bincount(corners)
    valence = valence[valence > 0]
    first = np.repeat(np.cumsum(valence) - valence, valence)
    sizes = np.repeat(valence, valence)
    here = np.repeat(np.arange(len(corners)), sizes)
    offset = np.arange(len(here)) - np.repeat(np.cumsum(sizes) - sizes, sizes)
    other = first[here] + offset
    units = _unit(areas)
    face_here, face_other = faces[order[here]], faces[order[other]]
    close = (units[face_here] * units[face_other]).sum(1) > np.cos(np.radians(crease_degrees))
    total = np.zeros((len(corners), 3))
    np.add.at(total, here, areas[face_other] * close[:, None])
    out = np.empty_like(total)
    out[order] = _unit(total)
    return out


def _box_projected(vertices, corners, counts, areas):
    axis = np.repeat(np.abs(areas).argmax(1), counts)
    points = vertices[corners] * UV_PER_METER
    pick = np.array([[1, 2], [0, 2], [0, 1]])[axis]
    return np.take_along_axis(points, pick, 1)


def join(parts):
    """Several geometries as one."""
    parts = [part for part in _flat(parts) if part is not None and len(part.counts)]
    materials = tuple(dict.fromkeys(name for part in parts for name in part.materials))
    offsets = np.cumsum([0] + [len(part.vertices) for part in parts])
    remapped = [
        np.array([materials.index(name) for name in part.materials])[part.face_materials]
        for part in parts
    ]
    return Geometry(
        np.vstack([part.vertices for part in parts]),
        np.concatenate([part.corners + offset for part, offset in zip(parts, offsets)]),
        np.concatenate([part.counts for part in parts]),
        np.vstack([part.normals for part in parts]),
        np.vstack([part.uvs for part in parts]),
        np.vstack([part.colors for part in parts]),
        np.concatenate(remapped),
        materials,
    )


def _flat(parts):
    if isinstance(parts, Geometry) or parts is None:
        return [parts]
    return [each for part in parts for each in _flat(part)]


# --- Frames ------------------------------------------------------------------


def along(origin, direction, up=None):
    """A matrix at a point with its Z along a direction and its X near `up`."""
    z = Vector(direction).normalized()
    hint = Vector(up) if up is not None else Vector((0, 0, 1) if abs(z.z) < 0.9 else (0, 1, 0))
    x = (hint - z * hint.dot(z)).normalized()
    matrix = Matrix((x, z.cross(x), z)).transposed().to_4x4()
    matrix.translation = Vector(origin)
    return matrix


def upright(origin, x_axis, normal):
    """A matrix at a point with its Z along a normal and its X along an axis."""
    return along(origin, normal, x_axis)


# --- Lines -------------------------------------------------------------------


def rounded(points, radius, steps=4, closed=False):
    """A line with its corners rounded, in two or three dimensions.

    `radius` is one for all corners or one each; 0 keeps a corner sharp.
    """
    points = np.asarray(points, float)
    count = len(points)
    radii = np.broadcast_to(np.asarray(radius, float), (count,))
    out = []
    for index, corner in enumerate(points):
        if radii[index] <= 0 or steps < 1 or (not closed and index in (0, count - 1)):
            out.append(corner)
            continue
        before, after = points[index - 1] - corner, points[(index + 1) % count] - corner
        length_before, length_after = np.linalg.norm(before), np.linalg.norm(after)
        before, after = before / length_before, after / length_after
        half = 0.5 * np.arccos(np.clip(before @ after, -1, 1))
        if half > 1.55:
            out.append(corner)
            continue
        reach = min(radii[index] / np.tan(half), 0.49 * length_before, 0.49 * length_after)
        size = reach * np.tan(half)
        bisector = _unit(before + after)
        centre = corner + bisector * size / np.sin(half)
        start, end = corner + before * reach - centre, corner + after * reach - centre
        sweep = np.pi - 2 * half
        for t in np.linspace(0, 1, steps + 1):
            share = (np.sin((1 - t) * sweep) * start + np.sin(t * sweep) * end) / np.sin(sweep)
            out.append(centre + share)
    return np.array(out)


def curve(points, per_span=6):
    """A smooth line through points."""
    points = np.asarray(points, float)
    if len(points) < 3:
        return points
    padded = np.vstack([2 * points[0] - points[1], points, 2 * points[-1] - points[-2]])
    out = []
    for a, b, c, d in zip(padded, padded[1:], padded[2:], padded[3:]):
        t = np.linspace(0, 1, per_span, endpoint=False)[:, None]
        out.append(
            0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t**2
                   + (3 * b - a - 3 * c + d) * t**3)
        )
    return np.vstack(out + [points[-1:]])


def circle(radius, count, centre=(0, 0), start=0.0):
    angle = start + np.linspace(0, 2 * np.pi, count, endpoint=False)
    return np.stack([centre[0] + radius * np.cos(angle), centre[1] + radius * np.sin(angle)], 1)


def slot(half_length, radius, count=8):
    """A rounded slot's outline along X."""
    half = np.linspace(-np.pi / 2, np.pi / 2, count // 2 + 1)
    right = np.stack([half_length + radius * np.cos(half), radius * np.sin(half)], 1)
    return np.vstack([right, -right])


def link(start, start_radius, end, end_radius, steps=6):
    """The outline round two circles, as a link's between its two eyes."""
    start, end = np.asarray(start, float), np.asarray(end, float)
    apart = end - start
    length = np.linalg.norm(apart)
    heading = np.arctan2(apart[1], apart[0])
    lean = np.arccos((start_radius - end_radius) / length)
    first = heading + np.linspace(lean, 2 * np.pi - lean, 2 * steps)
    second = heading + np.linspace(-lean, lean, 2 * steps)
    return np.vstack(
        [
            start + start_radius * np.stack([np.cos(first), np.sin(first)], 1),
            end + end_radius * np.stack([np.cos(second), np.sin(second)], 1),
        ]
    )


def notched(radius, depth, notches, share=0.35):
    """A spanner nut's outline."""
    out = []
    pitch = 2 * np.pi / notches
    for index in range(notches):
        for angle, r in (
            (0, radius), (1 - share, radius), (1 - share, radius - depth), (1, radius - depth)
        ):
            a = (index + angle) * pitch
            out.append((r * np.cos(a), r * np.sin(a)))
    return np.array(out)


# --- Shapes ------------------------------------------------------------------


def lathe(profile, material, segments, deform=None, crease_degrees=50):
    """A profile of (z, radius) turned about Z. Ends at radius 0 close it."""
    profile = np.asarray(profile, float)
    # Outward faces whichever way the profile was drawn
    z, r = profile.T
    if (np.diff(z) * (r[1:] + r[:-1])).sum() < 0:
        profile = profile[::-1]
    count = len(profile)
    angle = np.linspace(0, 2 * np.pi, segments, endpoint=False)
    z, r = profile.T
    rings = np.stack(
        [np.outer(r, np.cos(angle)), np.outer(r, np.sin(angle)), np.repeat(z[:, None], segments, 1)],
        -1,
    )
    vertices = rings.reshape(-1, 3)
    i, j = np.meshgrid(np.arange(count - 1), np.arange(segments), indexing="ij")
    i, j = i.ravel(), j.ravel()
    k = (j + 1) % segments
    quads = np.stack([i, i, i + 1, i + 1], 1) * segments + np.stack([j, k, k, j], 1)
    run = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(profile, axis=0).T))])
    girth = 2 * np.pi * max(r.max(), 1e-6) / segments
    uv = np.stack(
        [np.stack([j, j + 1, j + 1, j], 1) * girth, run[np.stack([i, i, i + 1, i + 1], 1)]], -1
    ) * UV_PER_METER
    bottom, top = r[i] < 1e-9, r[i + 1] < 1e-9
    faces, uvs = [], []
    for quad, coordinates, low, high in zip(quads, uv, bottom, top):
        keep = [0, 2, 3] if low else [0, 1, 2] if high else [0, 1, 2, 3]
        faces.append([_pole(quad[index], segments, r) for index in keep])
        uvs.append(coordinates[keep])
    if deform is not None:
        vertices = deform(vertices)
    return solid(vertices, faces, material, np.vstack(uvs), crease_degrees=crease_degrees)


def _pole(index, segments, radii):
    ring = index // segments
    return ring * segments if radii[ring] < 1e-9 else index


def tube(points, radius, material, sides=8, caps=True):
    """A round section swept along a line. `radius` is one or one a point."""
    points = np.asarray(points, float)
    radii = np.broadcast_to(np.asarray(radius, float), (len(points),))
    tangents = _unit(np.gradient(points, axis=0))
    first = np.cross(tangents[0], (0, 0, 1) if abs(tangents[0][2]) < 0.9 else (0, 1, 0))
    side = _unit(first)
    angle = np.linspace(0, 2 * np.pi, sides, endpoint=False)
    vertices = []
    for point, tangent, r in zip(points, tangents, radii):
        side = _unit(side - tangent * (side @ tangent))
        other = np.cross(tangent, side)
        vertices.append(point + r * (np.outer(np.cos(angle), side) + np.outer(np.sin(angle), other)))
    count = len(points)
    i, j = np.meshgrid(np.arange(count - 1), np.arange(sides), indexing="ij")
    i, j = i.ravel(), j.ravel()
    k = (j + 1) % sides
    quads = np.stack([i, i, i + 1, i + 1], 1) * sides + np.stack([j, k, k, j], 1)
    run = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(points, axis=0), axis=1))])
    girth = 2 * np.pi * radii.max() / sides
    uv = np.stack(
        [np.stack([j, j + 1, j + 1, j], 1) * girth, run[np.stack([i, i, i + 1, i + 1], 1)]], -1
    ).reshape(-1, 2) * UV_PER_METER
    faces = [tuple(quad) for quad in quads]
    if caps:
        last = (count - 1) * sides
        faces += [tuple(range(sides))[::-1], tuple(range(last, last + sides))]
        flat = np.stack([np.cos(angle), np.sin(angle)], 1) * radii.max() * UV_PER_METER
        uv = np.vstack([uv, flat[::-1], flat])
    return solid(np.vstack(vertices), faces, material, uv)


def inset(outline, distance):
    """An outline moved to its left by a distance, corners mitred."""
    forward = _unit(np.roll(outline, -1, 0) - outline)
    normal = np.stack([-forward[:, 1], forward[:, 0]], 1)
    before = np.roll(normal, 1, 0)
    share = np.maximum(1 + (normal * before).sum(1), 0.3)
    return outline + (normal + before) / share[:, None] * distance


def _signed_area(outline):
    x, y = outline.T
    return 0.5 * (x * np.roll(y, -1) - np.roll(x, -1) * y).sum()


def _wound(outline, counterclockwise):
    outline = np.asarray(outline, float)
    return outline if (_signed_area(outline) > 0) == counterclockwise else outline[::-1]


def prism(outline, thickness, material, holes=(), bevel=0.002):
    """An outline in XY given a thickness about Z, its edges chamfered."""
    loops = [_wound(outline, True)] + [_wound(hole, False) for hole in holes]
    half = thickness / 2
    bevel = min(bevel, half * 0.8) if _chamfers else 0
    levels = [-half, half] if bevel <= 0 else [-half, -half + bevel, half - bevel, half]
    vertices, faces, start = [], [], 0
    bottoms, tops = [], []
    for loop in loops:
        count = len(loop)
        for z in levels:
            at_face = bevel > 0 and z in (levels[0], levels[-1])
            ring = inset(loop, bevel) if at_face else loop
            vertices.append(np.column_stack([ring, np.full(count, z)]))
        here = np.arange(count)
        after = (here + 1) % count
        for level in range(len(levels) - 1):
            low, high = start + level * count, start + (level + 1) * count
            faces += np.stack([low + here, low + after, high + after, high + here], 1).tolist()
        bottoms.append(start + here)
        start += len(levels) * count
        tops.append(start - count + here)
    vertices = np.vstack(vertices)
    for rings, up in ((bottoms, False), (tops, True)):
        flat = np.concatenate(rings)
        polygons = [[Vector((*vertices[index][:2], 0)) for index in ring] for ring in rings]
        for triangle in tessellate_polygon(polygons):
            a, b, c = (flat[index] for index in triangle)
            turn = np.cross(vertices[b] - vertices[a], vertices[c] - vertices[a])[2]
            if abs(turn) > 1e-14:
                faces.append((a, b, c) if (turn > 0) == up else (a, c, b))
    return solid(vertices, faces, material)


def sheet(outline, material, holes=()):
    """A flat outline in XY without thickness, facing +Z, seen from both sides."""
    loops = [_wound(outline, True)] + [_wound(hole, False) for hole in holes]
    points = np.vstack(loops)
    faces = []
    for triangle in tessellate_polygon([[Vector((*point, 0)) for point in loop] for loop in loops]):
        a, b, c = points[list(triangle)]
        turn = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
        if abs(turn) > 1e-14:
            faces.append(tuple(triangle) if turn > 0 else tuple(triangle)[::-1])
    return solid(np.column_stack([points, np.zeros(len(points))]), faces, material)


def box(size, material, bevel=0.003):
    """A box about the origin with chamfered edges and corners."""
    hx, hy, hz = np.asarray(size, float) / 2
    if bevel <= 0 or not _chamfers:
        corners = [(x, y, z) for x in (-hx, hx) for y in (-hy, hy) for z in (-hz, hz)]
        faces = [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)]
        return solid(corners, faces, material)
    b = min(bevel, 0.45 * min(hx, hy, hz))
    vertices, index = [], {}
    for sx in (-1, 1):
        for sy in (-1, 1):
            for sz in (-1, 1):
                index[sx, sy, sz] = len(vertices)
                vertices += [
                    (sx * hx, sy * (hy - b), sz * (hz - b)),
                    (sx * (hx - b), sy * hy, sz * (hz - b)),
                    (sx * (hx - b), sy * (hy - b), sz * hz),
                ]
    faces = []
    turns = [(-1, -1), (1, -1), (1, 1), (-1, 1)]

    def key(axis, sign, u, v):
        signs = [0, 0, 0]
        signs[axis], signs[(axis + 1) % 3], signs[(axis + 2) % 3] = sign, u, v
        return index[tuple(signs)]

    for axis in range(3):
        for sign in (-1, 1):
            face = [key(axis, sign, u, v) + axis for u, v in turns]
            faces.append(face if sign > 0 else face[::-1])
        for u, v in turns:
            # The edge along this axis between its two neighbouring faces
            second, third = (axis + 1) % 3, (axis + 2) % 3
            low, high = key(axis, -1, u, v), key(axis, 1, u, v)
            edge = [low + second, high + second, high + third, low + third]
            faces.append(edge if u * v < 0 else edge[::-1])
    for (sx, sy, sz), first in index.items():
        corner = [first, first + 1, first + 2]
        faces.append(corner if sx * sy * sz > 0 else corner[::-1])
    return solid(vertices, faces, material)


def loft(rings, material, caps=(True, True), crease_degrees=50):
    """Closed rings of the same count joined in order. `caps` closes the first
    ring and the last."""
    rings = np.asarray(rings, float)
    count, sides = rings.shape[:2]
    i, j = np.meshgrid(np.arange(count - 1), np.arange(sides), indexing="ij")
    i, j = i.ravel(), j.ravel()
    k = (j + 1) % sides
    quads = np.stack([i, i, i + 1, i + 1], 1) * sides + np.stack([j, k, k, j], 1)
    faces = [tuple(quad) for quad in quads]
    vertices = rings.reshape(-1, 3)
    if caps[0]:
        faces += _cap(rings[0], 0, True)
    if caps[1]:
        faces += _cap(rings[-1], (count - 1) * sides, False)
    made = solid(vertices, faces, material, crease_degrees=crease_degrees)
    middle = rings.mean(1)
    outward = vertices[made.corners] - np.repeat(middle, sides, 0)[made.corners]
    return made if (made.normals * outward).sum() > 0 else turned_in(made)


def turned_in(geometry):
    """The same surface seen from its other side."""
    out = geometry._flipped()
    return out._with(normals=-out.normals)


def _cap(ring, start, first):
    triangles = tessellate_polygon([[Vector(point) for point in ring]])
    loop = _face_areas(ring, np.arange(len(ring)), np.array([len(ring)]))[0]
    faces = []
    for a, b, c in triangles:
        turn = np.cross(ring[b] - ring[a], ring[c] - ring[a]) @ loop
        ordered = (a, b, c) if turn > 0 else (a, c, b)
        faces.append(tuple(start + index for index in (ordered[::-1] if first else ordered)))
    return faces


def beam(start, end, up, start_size, end_size, material, web=0.4, is_closed=False):
    """A cast arm with a channelled section, tapering between two ends.

    Sizes are (width, depth); `up` is near the depth's direction. `web` is how
    much of the width the channel in each side takes away. Its ends are open: they
    are buried in what it joins, unless `is_closed`.
    """
    start, end = np.asarray(start, float), np.asarray(end, float)
    forward = _unit(end - start)
    up = _unit(np.asarray(up, float) - forward * (np.asarray(up, float) @ forward))
    side = np.cross(up, forward)
    # Half an I: flange, chamfer into the web, and back out
    w = 1 - web
    half = np.array(
        [(0.86, 1.0), (1.0, 0.9), (1.0, 0.66), (0.9, 0.58), (w, 0.44), (w, -0.44),
         (0.9, -0.58), (1.0, -0.66), (1.0, -0.9), (0.86, -1.0)]
    )
    section = np.vstack([half, -half])
    rings = []
    for t in (0, 1):
        width, depth = (np.asarray(start_size) * (1 - t) + np.asarray(end_size) * t) / 2
        rings.append(
            start + (end - start) * t + section[:, :1] * width * side + section[:, 1:] * depth * up
        )
    return loft(rings, material, (is_closed, is_closed))


def dome(positions, normals, radius, material, sides=4):
    """Rivet heads, one at each position."""
    positions, normals = np.atleast_2d(positions), np.atleast_2d(normals)
    angle = np.linspace(0, 2 * np.pi, sides, endpoint=False)
    ring = np.stack([np.cos(angle), np.sin(angle)], 1)
    vertices, faces = [], []
    for position, normal in zip(positions, normals):
        matrix = np.array(along(position, normal))
        start = len(vertices) * (sides + 1)
        low = np.column_stack([ring * radius, np.full(sides, -0.1 * radius)])
        vertices.append(np.vstack([low, (0, 0, 0.55 * radius)]) @ matrix[:3, :3].T + matrix[:3, 3])
        faces += [(start + j, start + (j + 1) % sides, start + sides) for j in range(sides)]
    return solid(np.vstack(vertices), faces, material, crease_degrees=80)


# --- Castings ----------------------------------------------------------------


class Field:
    """Distances to a solid, so that parts can be melted together with fillets."""

    def __init__(self, distance):
        self.distance = distance

    def __call__(self, points):
        return self.distance(points)

    def join(self, other, fillet=0.02):
        """Both, with a fillet of about this radius where they meet."""

        def distance(points):
            a, b = self(points), other(points)
            blend = np.maximum(fillet - np.abs(a - b), 0) / fillet
            return np.minimum(a, b) - blend**2 * fillet * 0.25

        return Field(distance)

    def cut(self, other, fillet=0.004):
        def distance(points):
            a, b = self(points), -other(points)
            blend = np.maximum(fillet - np.abs(a - b), 0) / fillet
            return np.maximum(a, b) + blend**2 * fillet * 0.25

        return Field(distance)


def joined(fields, fillet=0.02):
    out = fields[0]
    for field in fields[1:]:
        out = out.join(field, fillet)
    return out


def rod(start, end, radius, end_radius=None):
    """A bar with round ends, from a point to a point."""
    start, end = np.asarray(start, float), np.asarray(end, float)
    axis = end - start
    end_radius = radius if end_radius is None else end_radius

    def distance(points):
        t = np.clip((points - start) @ axis / (axis @ axis), 0, 1)
        return np.linalg.norm(points - start - t[..., None] * axis, axis=-1) - (
            radius + (end_radius - radius) * t
        )

    return Field(distance)


def drum(start, end, radius, edge=0.006):
    """A cylinder with flat ends and rounded edges."""
    start, end = np.asarray(start, float), np.asarray(end, float)
    middle, half = (start + end) / 2, np.linalg.norm(end - start) / 2
    axis = _unit(end - start)

    def distance(points):
        local = points - middle
        height = local @ axis
        out = np.linalg.norm(local - height[..., None] * axis, axis=-1)
        dx, dy = out - radius + edge, np.abs(height) - half + edge
        return np.minimum(np.maximum(dx, dy), 0) + np.hypot(np.maximum(dx, 0), np.maximum(dy, 0)) - edge

    return Field(distance)


def block(centre, size, edge=0.008, turn=None):
    """A box with rounded edges, optionally turned by a rotation matrix."""
    centre, half = np.asarray(centre, float), np.asarray(size, float) / 2
    turn = np.identity(3) if turn is None else np.array(turn)[:3, :3]

    def distance(points):
        q = np.abs((points - centre) @ turn) - half + edge
        return np.linalg.norm(np.maximum(q, 0), axis=-1) + np.minimum(q.max(-1), 0) - edge

    return Field(distance)


def casting(field, low, high, cell, triangles, material):
    """A field's surface as a mesh of about this many triangles.

    Normals come from the field itself, so they stay smooth however few
    triangles are left.
    """
    vertices, quads = _surface(field, np.asarray(low, float), np.asarray(high, float), cell)
    vertices, faces = _decimated(vertices, quads, triangles)
    for _ in range(2):
        vertices = vertices - (field(vertices)[:, None] * _gradient(field, vertices))
    corners = np.asarray(faces).reshape(-1)
    normals = _gradient(field, vertices)[corners]
    # Across a rim thinner than a triangle the field's normal is another face's
    flat = _unit(_face_areas(vertices, corners, np.full(len(faces), 3)))[np.repeat(np.arange(len(faces)), 3)]
    lost = (flat * normals).sum(1) < 0.35
    normals[lost] = flat[lost]
    return solid(vertices, np.asarray(faces), material, normals=normals)


def _gradient(field, points, step=4e-4):
    offsets = np.identity(3) * step
    slope = np.stack([field(points + o) - field(points - o) for o in offsets], -1)
    return _unit(slope)


def _surface(field, low, high, cell):
    """Surface nets: a vertex in each cell the surface crosses."""
    counts = np.ceil((high - low) / cell).astype(int) + 1
    axes = [low[a] + np.arange(counts[a]) * cell for a in range(3)]
    grid = np.stack(np.meshgrid(*axes, indexing="ij"), -1)
    values = field(grid)
    inside = values < 0
    corner = [(slice(a, a - 1 or None), slice(b, b - 1 or None), slice(c, c - 1 or None))
              for a in (0, 1) for b in (0, 1) for c in (0, 1)]
    filled = sum(inside[at].astype(int) for at in corner)
    crossed = (filled > 0) & (filled < 8)
    index = np.full(crossed.shape, -1)
    index[crossed] = np.arange(crossed.sum())
    total = np.zeros((crossed.sum(), 3))
    weight = np.zeros(crossed.sum())
    cells = np.argwhere(crossed)
    offsets = np.array([(a, b, c) for a in (0, 1) for b in (0, 1) for c in (0, 1)])
    for first in range(8):
        for second in range(first + 1, 8):
            if np.abs(offsets[first] - offsets[second]).sum() != 1:
                continue
            va = values[tuple((cells + offsets[first]).T)]
            vb = values[tuple((cells + offsets[second]).T)]
            cut = (va < 0) != (vb < 0)
            t = np.where(cut, va / np.where(cut, va - vb, 1), 0)[:, None]
            total += cut[:, None] * (offsets[first] * (1 - t) + offsets[second] * t)
            weight += cut
    vertices = low + (cells + total / weight[:, None]) * cell
    quads = []
    for axis in range(3):
        u, v = (axis + 1) % 3, (axis + 2) % 3
        step = np.zeros(3, int)
        step[axis] = 1
        at = [slice(1, -1)] * 3
        at[axis] = slice(0, -1)
        here = inside[tuple(at)]
        ahead_at = list(at)
        ahead_at[axis] = slice(1, None)
        ahead = inside[tuple(ahead_at)]
        for sign in (True, False):
            found = np.argwhere((here != ahead) & (here == sign))
            found += np.array([0 if a == axis else 1 for a in range(3)])
            du, dv = np.zeros(3, int), np.zeros(3, int)
            du[u], dv[v] = 1, 1
            ring = [index[tuple((found - o).T)] for o in (du + dv, dv, 0 * du, du)]
            quads.append(np.stack(ring if sign else ring[::-1], 1))
    return vertices, np.vstack(quads)


def _decimated(vertices, quads, triangles):
    data = bpy.data.meshes.new("casting")
    data.from_pydata(vertices.tolist(), [], quads.tolist())
    node = bpy.data.objects.new("casting", data)
    bpy.context.scene.collection.objects.link(node)
    modifier = node.modifiers.new("fewer", "DECIMATE")
    modifier.ratio = min(1.0, triangles / (2 * len(quads)))
    modifier.use_collapse_triangulate = True
    graph = bpy.context.evaluated_depsgraph_get()
    made = bpy.data.meshes.new_from_object(node.evaluated_get(graph))
    made.calc_loop_triangles()
    out = np.empty(len(made.vertices) * 3)
    made.vertices.foreach_get("co", out)
    faces = np.empty(len(made.loop_triangles) * 3, dtype=np.int32)
    made.loop_triangles.foreach_get("vertices", faces)
    bpy.data.objects.remove(node)
    bpy.data.meshes.remove(data)
    bpy.data.meshes.remove(made)
    return out.reshape(-1, 3), faces.reshape(-1, 3)


# --- Into the scene ----------------------------------------------------------


def place(name, geometry, parent):
    """A mesh object from world coordinates, put under a parent."""
    data = bpy.data.meshes.new(name)
    counts, corners = geometry.counts, geometry.corners
    data.vertices.add(len(geometry.vertices))
    data.vertices.foreach_set("co", geometry.vertices.ravel())
    data.loops.add(len(corners))
    data.loops.foreach_set("vertex_index", corners.astype(np.int32))
    data.polygons.add(len(counts))
    data.polygons.foreach_set("loop_start", (np.cumsum(counts) - counts).astype(np.int32))
    for each in geometry.materials:
        data.materials.append(rig.material(each))
    data.polygons.foreach_set("material_index", geometry.face_materials.astype(np.int32))
    data.uv_layers.new(name="UVMap").uv.foreach_set("vector", geometry.uvs.ravel())
    data.update(calc_edges=True)
    data.shade_smooth()
    data.normals_split_custom_set(geometry.normals)
    color = data.color_attributes.new("Color", "BYTE_COLOR", "CORNER")
    rgba = np.column_stack([geometry.colors, np.ones(len(corners))])
    color.data.foreach_set("color", rgba.ravel())
    data.color_attributes.active_color = color
    node = bpy.data.objects.new(name, data)
    bpy.context.scene.collection.objects.link(node)
    node.parent = parent
    node.matrix_basis = rig.world_matrix(parent).inverted() if parent else Matrix.Identity(4)
    return node
