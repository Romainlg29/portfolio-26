"""Where each part of the hot section lies in its one texture."""

from dataclasses import dataclass

import numpy as np

SIZE = 2048
INNER_VARIANTS = OUTER_VARIANTS = 6
LEAF_VARIANTS = 9
SWATCHES = ("titanium", "steel", "dark", "soot", "blade", "straw", "ceramic", "black")


@dataclass(frozen=True)
class Rect:
    """A rectangle of the atlas and the metres it covers."""

    left: float
    bottom: float
    width: float
    height: float
    meters: tuple = (1.0, 1.0)

    def at(self, u, v):
        """Atlas UVs for shares of the rectangle."""
        u, v = np.broadcast_arrays(np.asarray(u, float), np.asarray(v, float))
        return np.stack([self.left + u * self.width, self.bottom + v * self.height], axis=-1)

    def at_meters(self, x, y):
        return self.at(np.asarray(x) / self.meters[0], np.asarray(y) / self.meters[1])

    def part(self, left, bottom, width, height):
        """A piece of it, in shares."""
        return Rect(
            self.left + left * self.width,
            self.bottom + bottom * self.height,
            self.width * width,
            self.height * height,
        )

    @property
    def pixels(self):
        """Rows and columns, counting rows from the bottom."""
        left, bottom = round(self.left * SIZE), round(self.bottom * SIZE)
        right = round((self.left + self.width) * SIZE)
        top = round((self.bottom + self.height) * SIZE)
        return slice(bottom, top), slice(left, right)


# A petal's outer skin, from its edge at -0.09 m to the end of its seal
PETAL_LEFT = -0.090
OUTER = [Rect(k / 6, 0.58, 1 / 6, 0.42, (0.26, 0.40)) for k in range(OUTER_VARIANTS)]
INNER = [Rect(k / 6, 0.33, 1 / 6, 0.25, (0.26, 0.66)) for k in range(INNER_VARIANTS)]
RING = Rect(0.0, 0.20, 1.0, 0.13, (2.9, 0.50))
LEAVES = [Rect(k / 9, 0.10, 1 / 9, 0.10, (0.20, 0.32)) for k in range(LEAF_VARIANTS)]
LINER = Rect(0.0, 0.04, 1.0, 0.06, (2.6, 0.15))
SWATCH = {name: Rect(k / 8 + 0.01, 0.006, 1 / 8 - 0.02, 0.028) for k, name in enumerate(SWATCHES)}
SWATCH_CELL = {name: Rect(k / 8, 0.0, 1 / 8, 0.04) for k, name in enumerate(SWATCHES)}
