"""Paints the wear every painted part of the gear shares, and the tyres' rubber.

`python -m jet.gear.paint` writes the tiles to `textures/`. A tile is half a
metre across and multiplies the colour of the material it is on.
"""

from pathlib import Path

import bpy
import numpy as np

FOLDER = Path(__file__).resolve().parents[2] / "textures"
SIZE = 512


def main():
    random = np.random.default_rng(26)
    _wear(random)
    _rubber(random)


def _noise(random, low, high, size=SIZE):
    """Noise that tiles, of the waves between two counts to the tile, 0 to 1."""
    wave = np.hypot(*np.meshgrid(np.fft.fftfreq(size, 1 / size), np.fft.fftfreq(size, 1 / size)))
    band = np.exp(-((np.log(np.maximum(wave, 0.5) / np.sqrt(low * high)) / (0.5 * np.log(high / low))) ** 2))
    field = np.fft.ifft2(np.fft.fft2(random.normal(size=(size, size))) * band).real
    return np.clip(0.5 + 0.2 * field / field.std(), 0, 1)


def _scratches(random, count, longest):
    """Fine straight marks, from 0 to 1, wrapped round the tile's edges."""
    out = np.zeros((SIZE, SIZE))
    for _ in range(count):
        x, y = random.uniform(0, SIZE, 2)
        angle, length = random.normal(0.4, 0.9), random.uniform(0.15, 1) * longest
        steps = np.arange(0, length, 0.5)
        fade = np.sin(np.pi * steps / length) * random.uniform(0.3, 1)
        rows = np.round(y + steps * np.sin(angle)).astype(int) % SIZE
        columns = np.round(x + steps * np.cos(angle)).astype(int) % SIZE
        out[rows, columns] = np.maximum(out[rows, columns], fade)
    return out


def _wear(random):
    slow, middle, fine = _noise(random, 1, 4), _noise(random, 5, 18), _noise(random, 60, 200)
    scratches = _scratches(random, 90, 120)
    chips = np.clip((_noise(random, 24, 60) - 0.96) * 25, 0, 1) * (middle > 0.52)
    grime = np.clip((0.55 * slow + 0.45 * middle - 0.46) * 2.4, 0, 1)
    spots = np.clip((_noise(random, 30, 90) - 0.86) * 6, 0, 1) * grime
    shade = 1 - 0.24 * grime - 0.06 * (fine - 0.5) - 0.22 * scratches - 0.40 * chips - 0.30 * spots
    warm = np.array((1.0, 0.955, 0.87))
    color = shade[..., None] * (1 - grime[..., None] * 0.6 * (1 - warm))
    # Rubbed paint shines, grime does not; the material's roughness is at 0.6
    rough = np.clip(0.60 + 0.22 * (grime - 0.4) + 0.10 * (fine - 0.5) - 0.14 * middle * (1 - grime) + 0.2 * chips, 0.2, 1)
    height = 0.12 * fine + 0.05 * _noise(random, 100, 240) - 0.7 * scratches - 1.2 * chips
    _save("gear_wear_color", _encoded(color), True)
    _save("gear_wear_orm", np.stack([np.ones_like(rough), rough, np.ones_like(rough)], -1))
    _save("gear_wear_normal", _normals(height, 1.1))


def _rubber(random):
    slow, middle, fine = _noise(random, 1, 5), _noise(random, 8, 30), _noise(random, 80, 220)
    scuffs = _scratches(random, 160, 60)
    shade = 0.62 + 0.30 * slow + 0.16 * (middle - 0.5) + 0.25 * scuffs + 0.10 * (fine - 0.5)
    _save("gear_rubber_color", _encoded(np.repeat(shade[..., None], 3, 2) * (1.0, 0.985, 0.955)), True)
    _save("gear_rubber_normal", _normals(0.5 * fine + 0.3 * middle - 0.4 * scuffs, 1.0))


def _encoded(linear):
    linear = np.clip(linear, 0, 1)
    return np.where(linear < 0.0031308, linear * 12.92, 1.055 * linear ** (1 / 2.4) - 0.055)


def _normals(height, strength):
    dx = (np.roll(height, -1, 1) - np.roll(height, 1, 1)) * strength
    dy = (np.roll(height, -1, 0) - np.roll(height, 1, 0)) * strength
    normal = np.stack([-dx, -dy, np.ones_like(dx)], -1)
    return 0.5 + 0.5 * normal / np.linalg.norm(normal, axis=-1, keepdims=True)


def _save(name, pixels, is_color=False):
    FOLDER.mkdir(parents=True, exist_ok=True)
    image = bpy.data.images.new(name, SIZE, SIZE, alpha=False)
    image.colorspace_settings.name = "sRGB" if is_color else "Non-Color"
    rgba = np.concatenate([np.clip(pixels, 0, 1), np.ones((SIZE, SIZE, 1))], -1).astype(np.float32)
    image.pixels.foreach_set(rgba.ravel())
    image.filepath_raw = str(FOLDER / f"{name}.png")
    image.file_format = "PNG"
    image.save()
    bpy.data.images.remove(image)


if __name__ == "__main__":
    main()
