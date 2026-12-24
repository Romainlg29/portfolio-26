"""One small texture of finishes that most parts share, so they draw together.

Each finish is a square of the texture. A part's faces are laid flat inside the
square of its finish, so one material dresses a steel cart and its rubber tyres.
"""

import numpy

from . import noise

GRID = 4
PIXELS = 1024
# Kept clear about each square, for the smaller mipmaps
GUTTER = 0.05

# name: base colour (linear), roughness, metalness, wear, grain
FINISHES = {
    "powder_black": ((0.022, 0.0235, 0.026), 0.46, 0.0, 0.5, 0.5),
    "rubber": ((0.011, 0.011, 0.012), 0.86, 0.0, 0.2, 0.7),
    "steel_dark": ((0.070, 0.073, 0.080), 0.40, 0.0, 0.7, 0.4),
    "steel_bare": ((0.30, 0.31, 0.33), 0.32, 0.0, 0.5, 0.5),
    "wall": ((0.030, 0.032, 0.036), 0.62, 0.0, 0.9, 0.2),
    "structure": ((0.024, 0.026, 0.030), 0.58, 0.0, 0.6, 0.3),
    "cart_red": ((0.030, 0.007, 0.006), 0.42, 0.0, 0.7, 0.3),
    "yellow": ((0.050, 0.036, 0.009), 0.48, 0.0, 0.8, 0.3),
    "primer": ((0.40, 0.40, 0.375), 0.52, 0.0, 0.15, 0.3),
    "desk_mat": ((0.013, 0.0135, 0.015), 0.56, 0.0, 0.9, 1.0),
    "ceramic": ((0.030, 0.034, 0.040), 0.22, 0.0, 0.2, 0.1),
    "glass_black": ((0.004, 0.004, 0.005), 0.08, 0.0, 0.1, 0.0),
    "canvas": ((0.030, 0.034, 0.024), 0.90, 0.0, 0.5, 1.0),
    "aluminium": ((0.20, 0.205, 0.215), 0.38, 0.0, 0.6, 0.6),
    "label": ((0.45, 0.45, 0.43), 0.60, 0.0, 0.5, 0.1),
    "guard_red": ((0.17, 0.008, 0.007), 0.34, 0.0, 0.4, 0.1),
}


def square_of(finish):
    """The corner and size of a finish's square, v upwards."""
    index = list(FINISHES).index(finish)
    size = 1 / GRID
    inset = size * GUTTER
    return (index % GRID) * size + inset, (index // GRID) * size + inset, size - 2 * inset


def _finish_pixels(index, finish, pixels):
    color, roughness, metalness, wear, grain = finish
    blotches = noise.tileable(pixels, seed=index, power=1.5)
    fine = noise.tileable(pixels, seed=100 + index, power=0.4)
    scratches = noise.scratches(pixels, seed=200 + index, count=int(26 * wear))
    shade = 1 + 0.30 * wear * blotches + 0.10 * grain * fine + 0.8 * scratches
    painted = numpy.clip(numpy.array(color)[None, None] * shade[..., None], 0.001, 1)
    rough = roughness + 0.09 * wear * blotches + 0.03 * grain * fine - 0.12 * scratches
    return painted, numpy.clip(rough, 0.04, 1), numpy.full((pixels, pixels), metalness)


def paint(pixels=PIXELS):
    """The colour and the occlusion, roughness, metalness arrays, first row lowest."""
    size = pixels // GRID
    color = numpy.zeros((pixels, pixels, 3))
    surface = numpy.ones((pixels, pixels, 3))
    for index, finish in enumerate(FINISHES.values()):
        painted, rough, metal = _finish_pixels(index, finish, size)
        across = slice((index % GRID) * size, (index % GRID + 1) * size)
        up = slice((index // GRID) * size, (index // GRID + 1) * size)
        color[up, across] = painted
        surface[up, across, 1] = rough
        surface[up, across, 2] = metal
    return color, surface
