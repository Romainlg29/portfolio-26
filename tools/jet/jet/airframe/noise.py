"""Random fields laid over both skins, from which the paint is mixed."""

import numpy as np
from PIL import Image


class Noise:
    """Smooth random fields over both skins, about 0 with a spread near 1. They
    are laid out in metres, whatever the atlas's scale is there."""

    LATTICE, FINER = 384, 4

    def __init__(self, seed, across, along):
        self.random = np.random.default_rng(seed)
        self.across, self.along = across, along

    def field(self, across, along=None):
        """Blobs this many metres across the jet, and along it."""
        along = along or across
        side = self.LATTICE * self.FINER
        lattice = self.random.normal(0, 1, (self.LATTICE,) * 2).astype(np.float32)
        wrapped = Image.fromarray(np.pad(lattice, 4, mode="wrap"))
        tile = np.asarray(wrapped.resize((side + 8 * self.FINER,) * 2, Image.BICUBIC))
        tile = tile[4 * self.FINER : -4 * self.FINER, 4 * self.FINER : -4 * self.FINER]
        column = np.mod(self.across * (self.FINER / across), side)
        row = np.mod(self.along * (self.FINER / along), side)
        return _between_texels(tile / tile.std(), row, column)

    def cloudy(self, across, octaves=4, along=None):
        total = np.zeros_like(self.across)
        for octave in range(octaves):
            total += self.field(across / 2**octave, along and along / 2**octave) * 0.55**octave
        return total / total.std()

    def grain(self):
        """As fine as the texels."""
        return self.random.normal(0, 1, self.across.shape).astype(np.float32)


def _between_texels(tile, row, column):
    """A wrapping tile read at fractions of its texels."""
    side = len(tile)
    i, j = row.astype(np.int32), column.astype(np.int32)
    v, u = row - i, column - j
    i, j = i % side, j % side
    below, right = (i + 1) % side, (j + 1) % side
    top = tile[i, j] * (1 - u) + tile[i, right] * u
    return top * (1 - v) + (tile[below, j] * (1 - u) + tile[below, right] * u) * v
