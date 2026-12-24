"""Nodes, materials and the builder every part of the hangar is made with."""

import bpy
import numpy
from mathutils import Matrix, Vector

from . import palette
from .solid import Solid

SMOOTH_ANGLE_RADIANS = 0.61
PALETTE_UV = "UVMap"
# How far a palette square stretches over a part before its grain is reused
SQUARE_METERS = 0.6


def empty(name, parent=None, matrix=None, **extras):
    """A node at a matrix in its parent's space."""
    node = bpy.data.objects.new(name, None)
    node.empty_display_size = 0.05
    return _place(node, parent, matrix, extras)


def _place(node, parent, matrix, extras):
    bpy.context.scene.collection.objects.link(node)
    node.parent = parent
    node.matrix_basis = matrix or Matrix.Identity(4)
    for key, value in extras.items():
        node[key] = value
    return node


def instance(name, data, parent=None, matrix=None, **extras):
    """Another node that draws a mesh already made."""
    return _place(bpy.data.objects.new(name, data), parent, matrix, extras)


def _dominant_axes(normals):
    axis = numpy.abs(normals).argmax(axis=1)
    sign = numpy.take_along_axis(normals, axis[:, None], axis=1)[:, 0] < 0
    return axis, sign


def _flattened(points, axis, is_negative):
    """Points seen along an axis, the right way round."""
    across, up = ((1, 2), (0, 2), (0, 1))[axis]
    flat = points[:, [across, up]].copy()
    if (axis == 1) != is_negative:
        flat[:, 0] *= -1
    return flat


class Builder:
    """Collects solids into one mesh, each with its finish and its lightmap charts."""

    def __init__(self):
        self.vertices = []
        self.faces = []
        self.uvs = []
        self.slots = []
        self.materials = []
        self.charts = []
        self.chart_uvs = []
        self.chart_count = 0

    def add(self, solid, finish="powder_black", density=1.0, flat=None, material=None,
            uv=None, chart_uv=None):
        """Put a solid in.

        `density` scales its share of the lightmap. `flat` lays every face in one
        chart seen along that axis (0 to 2), for thin or distant things. `uv` and
        `chart_uv` give a texture and a lightmap place for each vertex by hand.
        """
        first = len(self.vertices)
        points = numpy.array([tuple(v) for v in solid.vertices])
        corners = [numpy.array(face) for face in solid.faces]
        normals = numpy.array([_normal(points[face]) for face in corners])
        axes, signs = _dominant_axes(normals)
        low = points.min(axis=0)
        extent = max((points.max(axis=0) - low).max(), 1e-6)
        self.vertices.extend(points.tolist())
        self.faces.extend(tuple(int(i) + first for i in face) for face in corners)
        self.slots.extend([self._slot(material or "Palette")] * len(corners))
        for index, face in enumerate(corners):
            axis, sign = int(axes[index]), bool(signs[index])
            if uv is not None:
                self.uvs.extend(tuple(uv[i]) for i in face)
            else:
                self.uvs.extend(self._palette_uv(points[face] - low, axis, extent, finish))
            if chart_uv is not None:
                self.charts.append(self.chart_count + int(chart_uv[1][index]))
                self.chart_uvs.extend(tuple(chart_uv[0][index][i]) for i in range(len(face)))
                continue
            seen = axis if flat is None else flat
            seen_sign = sign if flat is None else False
            self.charts.append(self.chart_count + seen * 2 + int(seen_sign))
            laid = _flattened(points[face] - low, seen, seen_sign) * density
            self.chart_uvs.extend(map(tuple, laid))
        self.chart_count += 6 if chart_uv is None else int(max(chart_uv[1])) + 1
        return self

    def _slot(self, name):
        if name not in self.materials:
            self.materials.append(name)
        return self.materials.index(name)

    @staticmethod
    def _palette_uv(points, axis, extent, finish):
        across, up, size = palette.square_of(finish)
        pair = ((1, 2), (0, 2), (0, 1))[axis]
        scale = size / max(extent, SQUARE_METERS)
        return [(across + p[pair[0]] * scale, up + p[pair[1]] * scale) for p in points]

    def mesh(self, name, materials):
        """The mesh. `materials` maps each slot's name to its material."""
        data = bpy.data.meshes.new(name)
        data.from_pydata(self.vertices, [], self.faces)
        for slot in self.materials:
            data.materials.append(materials[slot])
        data.polygons.foreach_set("material_index", self.slots)
        layer = data.uv_layers.new(name=PALETTE_UV)
        layer.uv.foreach_set("vector", numpy.array(self.uvs, dtype=numpy.float32).ravel())
        chart = data.attributes.new("chart", "INT", "FACE")
        chart.data.foreach_set("value", self.charts)
        laid = data.attributes.new("chart_uv", "FLOAT2", "CORNER")
        laid.data.foreach_set("vector", numpy.array(self.chart_uvs, dtype=numpy.float32).ravel())
        data.shade_smooth()
        data.set_sharp_from_angle(angle=SMOOTH_ANGLE_RADIANS)
        return data

    def node(self, name, materials, parent=None, matrix=None, **extras):
        return instance(name, self.mesh(name, materials), parent, matrix, **extras)


def _normal(points):
    """A face's direction by its area, whatever its number of corners."""
    after = numpy.roll(points, -1, axis=0)
    total = numpy.cross(points, after).sum(axis=0)
    return total / max(numpy.linalg.norm(total), 1e-12)


def quad(corners):
    """One face through four points, with its texture's corners in the same order."""
    return Solid([Vector(c) for c in corners], [(0, 1, 2, 3)]), [(0, 0), (1, 0), (1, 1), (0, 1)]
