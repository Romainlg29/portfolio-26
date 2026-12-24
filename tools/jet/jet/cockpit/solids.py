"""Closed and open solids as plain arrays, before they become meshes.

A `Solid` holds vertices, faces and, where the texture has to land just so, one
UV per face corner. A solid without UVs is projected from its own axes at the
end, so grain and weave run with the part and not with the aircraft.
"""

from dataclasses import dataclass

import bmesh
import numpy as np
from mathutils import Matrix, Vector


@dataclass
class Solid:
    vertices: np.ndarray
    faces: list
    # One (corner count, 2) array a face, or None to project
    uvs: list = None

    def at(self, matrix):
        """The solid moved by a matrix, a location or both in one."""
        if not isinstance(matrix, Matrix):
            matrix = Matrix.Translation(Vector(matrix))
        uvs = self.uvs or project(self.vertices, self.faces)
        array = np.array(matrix)
        moved = self.vertices @ array[:3, :3].T + array[:3, 3]
        faces = self.faces
        if np.linalg.det(array[:3, :3]) < 0:
            faces = [tuple(reversed(face)) for face in faces]
            uvs = [corner[::-1] for corner in uvs]
        return Solid(moved, faces, uvs)

    def planar(self):
        """The solid textured from above, its sides taking the edge's texels."""
        return self.mapped(lambda vertices: vertices[:, :2])

    def mapped(self, uv_of):
        """The solid with UVs worked out from its vertices, as they are now."""
        uv = np.asarray(uv_of(self.vertices), float)
        return Solid(self.vertices, self.faces, [uv[list(face)] for face in self.faces])


def joined(*solids):
    """Several solids as one."""
    vertices, faces, uvs, start = [], [], [], 0
    for solid in solids:
        vertices.append(solid.vertices)
        faces += [tuple(index + start for index in face) for face in solid.faces]
        uvs += solid.uvs or project(solid.vertices, solid.faces)
        start += len(solid.vertices)
    return Solid(np.vstack(vertices), faces, uvs)


def project(vertices, faces):
    """Box-projected UVs in metres, each face along its flattest axis."""
    uvs = []
    for face in faces:
        corners = vertices[list(face)]
        following = np.roll(corners, -1, axis=0)
        normal = np.abs(np.cross(corners, following).sum(0))
        axis = int(np.argmax(normal))
        uvs.append(corners[:, [(1, 2), (0, 2), (0, 1)][axis]])
    return uvs


def chamfered(solid, width, segments=1, degrees=30, select=None):
    """The solid with its sharp edges bevelled. `select` narrows the edges, by
    their middle."""
    if segments == 0 or width <= 0:
        return solid
    mesh = bmesh.new()
    made = [mesh.verts.new(vertex) for vertex in solid.vertices]
    for face in solid.faces:
        mesh.faces.new([made[index] for index in face])
    mesh.normal_update()
    edges = [
        edge
        for edge in mesh.edges
        if len(edge.link_faces) == 2
        and edge.calc_face_angle(0) > np.radians(degrees)
        and (select is None or select((edge.verts[0].co + edge.verts[1].co) / 2))
    ]
    bmesh.ops.bevel(
        mesh,
        geom=edges,
        offset=width,
        segments=segments,
        profile=0.5,
        affect="EDGES",
        clamp_overlap=True,
    )
    mesh.verts.index_update()
    result = Solid(
        np.array([vertex.co for vertex in mesh.verts]),
        [tuple(vertex.index for vertex in face.verts) for face in mesh.faces],
    )
    mesh.free()
    return result


def box(size, centre=(0, 0, 0), bevel=0.0, segments=1):
    """A box about a centre."""
    half = np.array(size) / 2
    corners = np.array([(x, y, z) for z in (-1, 1) for x, y in ((-1, -1), (1, -1), (1, 1), (-1, 1))], float)
    faces = [(3, 2, 1, 0), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]
    solid = chamfered(Solid(corners * half, faces), min(bevel, half.min() * 0.95), segments)
    solid.vertices = solid.vertices + np.array(centre)
    return solid


def prism(outline, height, bevel=0.0, segments=1, bottom=0.0, floor=False):
    """An outline (counter-clockwise from above) raised to a height, its top
    edge bevelled. `floor` closes it below too."""
    outline = np.asarray(outline, float)
    count = len(outline)
    low = np.column_stack([outline, np.full(count, bottom)])
    high = np.column_stack([outline, np.full(count, height)])
    faces = [tuple(range(count, 2 * count))]
    faces += [(i, (i + 1) % count, count + (i + 1) % count, count + i) for i in range(count)]
    if floor:
        faces.append(tuple(range(count))[::-1])
    solid = Solid(np.vstack([low, high]), faces)
    middle = (bottom + height) / 2
    return chamfered(solid, bevel, segments, select=lambda at: at.z > middle)


def round_rectangle(width, length, radius, corner_segments=3, centre=(0, 0)):
    """A rectangle with round corners, counter-clockwise."""
    x, y = width / 2 - radius, length / 2 - radius
    points = []
    for quarter, (cx, cy) in enumerate(((x, y), (-x, y), (-x, -y), (x, -y))):
        for step in range(corner_segments + 1):
            angle = np.pi / 2 * (quarter + step / corner_segments)
            points.append((cx + radius * np.cos(angle), cy + radius * np.sin(angle)))
    return np.array(points) + np.array(centre)


def inset(outline, distance):
    """A counter-clockwise loop moved inward, its corners kept square."""
    ahead = np.roll(outline, -1, axis=0) - outline
    ahead = ahead / np.linalg.norm(ahead, axis=1, keepdims=True)
    normals = np.stack([-ahead[:, 1], ahead[:, 0]], axis=1)
    before = np.roll(normals, 1, axis=0)
    miter = normals + before
    return outline + distance * miter / (1 + (normals * before).sum(axis=1, keepdims=True))


def grid(points, closed=False, uv=None):
    """Quads over an array of points (rows, columns, 3). `closed` joins the
    last column to the first. Right-handed: rows, then columns, out of the face.
    `uv` has one row and column of (u, v) per point, one column more if closed.
    """
    points = np.asarray(points, float)
    rows, columns = points.shape[:2]
    across = columns if closed else columns - 1
    faces, uvs = [], []
    for row in range(rows - 1):
        for column in range(across):
            after = (column + 1) % columns
            faces.append(
                (
                    row * columns + column,
                    (row + 1) * columns + column,
                    (row + 1) * columns + after,
                    row * columns + after,
                )
            )
            if uv is not None:
                uvs.append(
                    np.array(
                        [
                            uv[row][column],
                            uv[row + 1][column],
                            uv[row + 1][column + 1],
                            uv[row][column + 1],
                        ]
                    )
                )
    return Solid(points.reshape(-1, 3), faces, uvs or None)


def loft(rings, cap_start=True, cap_end=True, uv=None):
    """Closed rings joined in order. Rings run counter-clockwise seen from the
    end of the loft."""
    rings = np.asarray(rings, float)
    solid = grid(rings, closed=True, uv=uv)
    solid.faces = [face[::-1] for face in solid.faces]
    if solid.uvs:
        solid.uvs = [corner[::-1] for corner in solid.uvs]
    count, last = rings.shape[1], (rings.shape[0] - 1) * rings.shape[1]
    caps = []
    if cap_start:
        caps.append(tuple(range(count))[::-1])
    if cap_end:
        caps.append(tuple(range(last, last + count)))
    if solid.uvs:
        solid.uvs += project(solid.vertices, caps)
    solid.faces += caps
    return solid


def lathe(profile, sides=16, cap_start=False, cap_end=True, phase=0.0):
    """A profile of (radius, height) turned about Z, bottom to top."""
    angle = np.linspace(0, 2 * np.pi, sides, endpoint=False) + phase
    circle = np.stack([np.cos(angle), np.sin(angle)], 1)
    rings = [np.column_stack([circle * radius, np.full(sides, height)]) for radius, height in profile]
    lengths = np.concatenate(
        [[0], np.cumsum(np.linalg.norm(np.diff(np.array(profile, float), axis=0), axis=1))]
    )
    widest = max(radius for radius, _ in profile)
    around = np.linspace(0, 2 * np.pi * widest, sides + 1)
    uv = [[(u, v) for u in around] for v in lengths]
    return loft(rings, cap_start, cap_end, uv)


def curve(points, samples):
    """A smooth line through points (centripetal enough for hoses)."""
    points = np.asarray(points, float)
    if len(points) == 2:
        t = np.linspace(0, 1, samples)[:, None]
        return points[0] * (1 - t) + points[1] * t
    padded = np.vstack([2 * points[0] - points[1], points, 2 * points[-1] - points[-2]])
    at = np.linspace(0, len(points) - 1, samples)
    index = np.minimum(at.astype(int), len(points) - 2)
    t = (at - index)[:, None]
    a, b, c, d = (padded[index + k] for k in range(4))
    return 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t**2 + (3 * b - a - 3 * c + d) * t**3)


def frames(path, up=(0, 0, 1)):
    """Two unit normals along a path, turning as little as they can."""
    path = np.asarray(path, float)
    tangent = np.gradient(path, axis=0)
    tangent /= np.linalg.norm(tangent, axis=1)[:, None]
    side = np.cross(tangent[0], up)
    if np.linalg.norm(side) < 1e-3:
        side = np.cross(tangent[0], (0.3, 1, 0))
    sides, ups = [], []
    for along in tangent:
        side = side - along * side.dot(along)
        side = side / np.linalg.norm(side)
        sides.append(side)
        ups.append(np.cross(side, along))
    return np.array(sides), np.array(ups)


def sweep(path, section, up=(0, 0, 1), caps=True, closed=False, scale=None):
    """A closed section (x to the side, y up) carried along a path."""
    # Reversed: side, up and along make a left-handed set
    path, section = np.asarray(path, float), np.asarray(section, float)[::-1]
    sides, ups = frames(path, up)
    scale = np.ones(len(path)) if scale is None else np.asarray(scale)
    rings = (
        path[:, None]
        + sides[:, None] * section[None, :, :1] * scale[:, None, None]
        + ups[:, None] * section[None, :, 1:] * scale[:, None, None]
    )
    along = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(path, axis=0), axis=1))])
    edge = np.linalg.norm(np.roll(section, -1, axis=0) - section, axis=1)
    around = np.concatenate([[0], np.cumsum(edge)])
    uv = [[(u, v) for u in around] for v in along]
    if closed:
        rings = np.concatenate([rings, rings[:1]])
        uv.append([(u, along[-1] + np.linalg.norm(path[0] - path[-1])) for u in around])
    return loft(rings, caps and not closed, caps and not closed, uv)


def circle(radius, sides, phase=0.0):
    angle = np.linspace(0, 2 * np.pi, sides, endpoint=False) + phase
    return np.stack([np.cos(angle), np.sin(angle)], 1) * radius


def tube(points, radius, sides=8, samples=None, caps=True):
    """A round tube through points."""
    path = np.asarray(points, float) if samples is None else curve(points, samples)
    return sweep(path, circle(radius, sides), caps=caps)


def basis(origin, x_axis, y_axis):
    """A matrix at a point with its X and Y along two directions; Z out."""
    x = Vector(x_axis).normalized()
    y = Vector(y_axis)
    y = (y - x * y.dot(x)).normalized()
    matrix = Matrix((x, y, x.cross(y))).transposed().to_4x4()
    matrix.translation = Vector(origin)
    return matrix


def mirror_x(solid):
    """The same solid on the other side of the aircraft."""
    return solid.at(Matrix.Scale(-1, 4, (1, 0, 0)))
