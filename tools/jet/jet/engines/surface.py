"""Builds one mesh out of patches, each with its UVs and its outward side."""

import bpy
import numpy as np


class Surface:
    """Vertices, faces and UVs gathered patch by patch, for one mesh."""

    def __init__(self):
        self._vertices = []
        self._faces = []
        self._uvs = []
        self._count = 0

    @property
    def triangles(self):
        return sum(len(face) - 2 for face in self._faces)

    def grid(self, points, uvs, facing):
        """Rows by columns of points, joined by quads.

        `facing` says which way out is: a direction, or a function from the
        quads' centres to a direction for each.
        """
        points, uvs = np.asarray(points, float), np.asarray(uvs, float)
        rows, columns = points.shape[:2]
        index = np.arange(rows * columns).reshape(rows, columns)
        quads = np.stack([index[:-1, :-1], index[:-1, 1:], index[1:, 1:], index[1:, :-1]], axis=-1).reshape(
            -1, 4
        )
        self.polygons(points.reshape(-1, 3), quads, uvs.reshape(-1, 2), facing)

    def polygons(self, points, faces, uvs, facing):
        """Faces of one patch, all turned the same way if most face inward."""
        points = np.asarray(points, float)
        faces = [_without_repeats(face, points) for face in faces]
        faces = [face for face in faces if len(face) > 2]
        if not faces:
            return
        if _faces_inward(points, faces, facing):
            faces = [face[::-1] for face in faces]
        self._vertices.append(points)
        self._uvs += [np.asarray(uvs, float)[list(face)] for face in faces]
        self._faces += [[int(i) + self._count for i in face] for face in faces]
        self._count += len(points)

    def lathe(self, frame, profile, segments, uv, facing, arc=(0.0, 2 * np.pi)):
        """A profile of (along, radius) rows turned about an engine's axis.

        `uv` is the atlas rectangle it unrolls into.
        """
        profile = np.asarray(profile, float)
        angles = np.linspace(*arc, segments + 1)
        points = frame(profile[:, None, 0], profile[:, None, 1], angles[None, :])
        lengths = np.r_[0, np.cumsum(np.hypot(*np.diff(profile, axis=0).T))]
        v = lengths / max(lengths[-1], 1e-9)
        u = (angles - arc[0]) / (arc[1] - arc[0])
        self.grid(points, uv.at(u[None, :], v[:, None]), facing)

    def tube(self, path, radii, sides, uv, capped=True):
        """A round bar along a path, with a radius at each point."""
        path = np.asarray(path, float)
        radii = np.broadcast_to(np.asarray(radii, float), len(path))
        tangents = np.gradient(path, axis=0)
        tangents /= np.linalg.norm(tangents, axis=1, keepdims=True) + 1e-12
        side = _any_normal(tangents[0])
        rings = []
        for center, tangent, radius in zip(path, tangents, radii):
            side = side - tangent * side.dot(tangent)
            side /= np.linalg.norm(side)
            other = np.cross(tangent, side)
            angles = np.linspace(0, 2 * np.pi, sides + 1)[:, None]
            rings.append(center + radius * (np.cos(angles) * side + np.sin(angles) * other))
        rings = np.array(rings)
        u = np.linspace(0, 1, sides + 1)[None, :]
        v = np.linspace(0, 1, len(path))[:, None]
        self.grid(rings, uv.at(u, v), lambda at: at - path[_nearest(path, at)])
        if capped:
            for ring, out in ((rings[0], -tangents[0]), (rings[-1], tangents[-1])):
                flat = uv.at(0.5 + 0.4 * np.cos(angles[:-1, 0]), 0.5 + 0.4 * np.sin(angles[:-1, 0]))
                self.polygons(ring[:-1], [list(range(sides))], flat, out)

    def box(self, matrix, size, uv, bevel=0.0):
        """A box about a frame's origin, its edges chamfered."""
        half = np.asarray(size, float) / 2
        axes, origin = matrix[:, :3], matrix[:, 3]
        for axis in range(3):
            across, along = (axis + 1) % 3, (axis + 2) % 3
            for sign in (-1, 1):
                corners = np.zeros((4, 3))
                corners[:, axis] = sign * half[axis]
                corners[:, across] = np.array([-1, 1, 1, -1]) * (half[across] - bevel)
                corners[:, along] = np.array([-1, -1, 1, 1]) * (half[along] - bevel)
                flat = uv.at(np.array([0, 1, 1, 0]), np.array([0, 0, 1, 1]))
                self.polygons(corners @ axes.T + origin, [[0, 1, 2, 3]], flat, sign * axes[:, axis])
            if bevel:
                self._chamfers(axes, origin, half, axis, bevel, uv)

    def _chamfers(self, axes, origin, half, axis, bevel, uv):
        across, along = (axis + 1) % 3, (axis + 2) % 3
        flat = uv.at(np.array([0, 1, 1, 0]), np.array([0, 0, 0.1, 0.1]))
        for one in (-1, 1):
            for two in (-1, 1):
                corners = np.zeros((4, 3))
                corners[:, axis] = np.array([-1, 1, 1, -1]) * (half[axis] - bevel)
                corners[:, across] = one * (half[across] - np.array([0, 0, bevel, bevel]))
                corners[:, along] = two * (half[along] - np.array([bevel, bevel, 0, 0]))
                out = one * axes[:, across] + two * axes[:, along]
                self.polygons(corners @ axes.T + origin, [[0, 1, 2, 3]], flat, out)

    def build(self, name, material, sharp_degrees=38.0):
        """The mesh, smooth but for the edges sharper than an angle."""
        data = bpy.data.meshes.new(name)
        data.from_pydata(np.vstack(self._vertices).tolist(), [], self._faces)
        layer = data.uv_layers.new(name="UVMap")
        layer.uv.foreach_set("vector", np.vstack(self._uvs).ravel())
        data.materials.append(material)
        _weld(data)
        data.shade_smooth()
        data.set_sharp_from_angle(angle=np.radians(sharp_degrees))
        return data


def _weld(data):
    """Join the vertices patches share, so light runs on across them."""
    import bmesh

    work = bmesh.new()
    work.from_mesh(data)
    bmesh.ops.remove_doubles(work, verts=work.verts, dist=2e-5)
    work.to_mesh(data)
    work.free()


def _without_repeats(face, points):
    kept = []
    for i in face:
        if all(np.linalg.norm(points[i] - points[j]) > 1e-6 for j in kept):
            kept.append(int(i))
    return kept


def _faces_inward(points, faces, facing):
    normals, centers = [], []
    for face in faces:
        corners = points[list(face)]
        following = np.roll(corners, -1, axis=0)
        normals.append(np.cross(corners, following).sum(axis=0) / 2)
        centers.append(corners.mean(axis=0))
    normals, centers = np.array(normals), np.array(centers)
    out = facing(centers) if callable(facing) else np.broadcast_to(facing, centers.shape)
    return float((normals * out).sum()) < 0


def _nearest(path, at):
    return np.argmin(np.linalg.norm(at[:, None] - path[None], axis=2), axis=1)


def _any_normal(tangent):
    aside = np.eye(3)[np.argmin(np.abs(tangent))]
    normal = aside - tangent * aside.dot(tangent)
    return normal / np.linalg.norm(normal)
