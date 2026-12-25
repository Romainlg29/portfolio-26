"""Stuffed and stitched pads."""

from dataclasses import dataclass

import numpy as np
from mathutils import Matrix

from .fittings import stitches
from .solids import grid


@dataclass
class Cushion:
    """A pad lying in the XY of its frame, swelling along Z."""

    frame: Matrix
    width: float
    length: float
    height: float
    # How much lower the middle lies than the sides, for a leg or an arm
    dish: float = 0.0
    # Shares of the length (-1 to 1) where a seam pulls the cover down
    channels: tuple = ()
    # Shares of the width with a seam, running lengthwise
    seams: tuple = ()
    # Extra height over the pad, of shares across and along
    shape: object = None
    seam_depth: float = 0.0075

    def height_at(self, u, v):
        """The surface's height at shares across and along, -1 to 1."""
        edge = (1 - np.abs(u) ** 8) ** 0.40 * (1 - np.abs(v) ** 12) ** 0.40
        pulled = np.zeros_like(u * v)
        for seam in self.channels:
            distance = (v - seam) * self.length / 2
            pulled = np.maximum(pulled, np.exp(-np.abs(distance) / 0.0075))
        for seam in self.seams:
            distance = (u - seam) * self.width / 2
            pulled = np.maximum(pulled, np.exp(-np.abs(distance) / 0.0075))
        top = self.height - self.dish * np.exp(-((u / 0.55) ** 2)) - self.seam_depth * pulled
        if self.shape:
            top = top + self.shape(u, v)
        return top * edge

    def points(self, u, v):
        """World points on the surface."""
        u, v = np.broadcast_arrays(np.asarray(u, float), np.asarray(v, float))
        local = np.stack([u * self.width / 2, v * self.length / 2, self.height_at(u, v)], -1)
        frame = np.array(self.frame)
        return local @ frame[:3, :3].T + frame[:3, 3]

    def normals(self, u, v):
        step = 1e-3
        across = self.points(u + step, v) - self.points(u - step, v)
        along = self.points(u, v + step) - self.points(u, v - step)
        normal = np.cross(across, along)
        return normal / np.linalg.norm(normal, axis=-1)[..., None]

    def solid(self, detail, columns=17, rows=25):
        """The cover, with a row of points in every seam."""

        def stations(count, seams, size):
            if detail.is_far:
                return np.array([-1.0, -0.93, 0.0, 0.93, 1.0])
            even = np.sin(np.linspace(-np.pi / 2, np.pi / 2, count))
            if not detail.is_hero:
                return even
            reach = 0.008 / size * 2
            near = [seam + offset for seam in seams for offset in (-reach, 0, reach)]
            far = [value for value in even if all(abs(value - seam) > reach * 1.4 for seam in seams)]
            return np.sort(np.array(far + near))

        u = stations(detail.pick(columns, max(5, columns // 2), 3), self.seams, self.width)
        v = stations(detail.pick(rows, max(5, rows // 3), 3), self.channels, self.length)
        across, along = np.meshgrid(u, v)
        local = np.stack(
            [across * self.width / 2, along * self.length / 2, self.height_at(across, along)], -1
        )
        solid = grid(local)
        solid.faces = [face[::-1] for face in solid.faces]
        return solid.at(self.frame)

    def stitch(self, part, detail):
        """Thread on either side of every seam."""
        for seam in self.channels:
            for side in (-1, 1):
                u = np.linspace(-0.88, 0.88, 40)
                self._row(part, u, np.full(40, seam + side * 0.0135 / self.length * 2), detail)
        for seam in self.seams:
            for side in (-1, 1):
                v = np.linspace(-0.92, 0.92, 50)
                self._row(part, np.full(50, seam + side * 0.0135 / self.width * 2), v, detail)

    def _row(self, part, u, v, detail):
        normals = self.normals(u, v)
        stitches(part, self.points(u, v) + normals * 0.0003, normals, detail, 0.0080)
