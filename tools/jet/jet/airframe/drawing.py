"""Lines and shapes drawn into the atlas where they lie on the skin."""

import itertools

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

from . import atlas

SIZE, SHARP = atlas.SIZE, 2


class Drawing:
    """Lines and shapes given in planform metres, drawn into the atlas."""

    def __init__(self, sharp=SHARP):
        self.sharp = sharp
        self.scale = SIZE * sharp
        self.image = Image.new("L", (self.scale, self.scale), 0)
        self.pen = ImageDraw.Draw(self.image)

    def _places(self, points, upper):
        return atlas.uv(points[:, 0], points[:, 1], upper) * self.scale - 0.5

    def _pixels(self, metres, y, fewest=0.0):
        """A width at a station, which the atlas's scale there gives."""
        return np.maximum(metres * atlas.texels_per_metre(y), fewest) * self.sharp

    def line(self, points, upper, width, value=255, closed=False, fewest=0.0):
        points = dense(np.vstack([points, points[:1]]) if closed else points)
        places = self._places(points, upper)
        wide = np.maximum(np.round(self._pixels(width, points[:, 1], fewest)), 1).astype(int)
        for start, end, pixels in zip(places, places[1:], wide):
            self.pen.line([tuple(start), tuple(end)], fill=value, width=int(pixels))
        for (x, y), pixels in zip(places, wide):
            if pixels > 2:
                r = (pixels - 1) / 2
                self.pen.ellipse((x - r, y - r, x + r, y + r), fill=value)

    def dots(self, points, upper, radius, value=255):
        for (x, y), r in zip(self._places(points, upper), self._pixels(radius, points[:, 1], 0.7)):
            self.pen.ellipse((x - r, y - r, x + r, y + r), fill=value)

    def fill(self, points, upper, value=255):
        self.pen.polygon([tuple(p) for p in self._places(dense(np.vstack([points, points[:1]])), upper)], fill=value)

    def array(self, blur=0.0):
        image = self.image.resize((SIZE, SIZE), Image.BOX) if self.sharp > 1 else self.image
        if blur:
            image = image.filter(ImageFilter.GaussianBlur(blur))
        return np.asarray(image, np.float32) / 255


def dense(points, step=0.05):
    out = [points[:1]]
    for a, b in itertools.pairwise(points):
        count = max(int(np.linalg.norm(b - a) / step), 1)
        out.append(a + (b - a) * np.linspace(0, 1, count + 1)[1:, None])
    return np.vstack(out)
