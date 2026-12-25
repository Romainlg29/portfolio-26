"""What is painted, welded and scratched on the front of the exhaust tunnel.

One picture laid over all that faces the jet, 5.7 mm a pixel. Red is how much of
its paint's light a place gives, 0.5 for all of it and more for a stencil; green
is how far it stands out, 0.5 for the plate; blue is where it is painted yellow.
"""

import math

import numpy
from PIL import Image, ImageDraw, ImageFilter, ImageFont

from . import noise
from .tunnel_frame import FRAME_BOTTOM, FRAME_HALF_WIDTH, FRAME_TOP, LIP_RADIUS

NAME = "tunnel_plate"
WIDTH, HEIGHT = 1024, 960
# Seen from the jet +x is on the left: where the picture's upper left corner is
LEFT_X, TOP_Y = 2.9, 2.92
METERS = 5.8
FONT = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"
# Drawn this much larger, for edges that are smooth
FINER = 2
_PIXELS = WIDTH * FINER / METERS

SEAM_RADII = (2.46,)
STENCIL, FAINT = 0.86, 0.72


def _at(x, y):
    return ((LEFT_X - x) * _PIXELS, (TOP_Y - y) * _PIXELS)


def _sheet(value):
    image = Image.new("L", (WIDTH * FINER, HEIGHT * FINER), int(value * 255))
    return image, ImageDraw.Draw(image)


def _line(draw, points, value, meters):
    draw.line([_at(*p) for p in points], fill=int(value * 255), width=max(1, round(meters * _PIXELS)), joint="curve")


def _dot(draw, x, y, radius, value):
    (a, b), reach = _at(x, y), radius * _PIXELS
    draw.ellipse((a - reach, b - reach, a + reach, b + reach), fill=int(value * 255))


def _stencil(draw, text, x, y, height, value=STENCIL, bridge=True):
    """Letters about a point, cut through as a stencil's are."""
    font = ImageFont.truetype(FONT, int(height * _PIXELS / 0.73))
    middle, level = _at(x, y)
    left = middle - font.getlength(text) / 2
    draw.text((middle, level), text, font=font, fill=int(value * 255), anchor="mm")
    if not bridge:
        return
    for index, letter in enumerate(text):
        if letter in "ABDGOPQR04689":
            center = left + font.getlength(text[:index]) + font.getlength(letter) / 2
            half = max(1, height * _PIXELS * 0.035)
            draw.rectangle((center - half, level - height * _PIXELS, center + half, level + height * _PIXELS), fill=0)


def _warning(draw, x, y, size):
    """A triangle with its mark."""
    top, left, right = _at(x, y + size * 0.58), _at(x + size / 2, y - size * 0.29), _at(x - size / 2, y - size * 0.29)
    draw.polygon((top, left, right), fill=255)
    inner = [((p[0] * 0.70 + _at(x, y)[0] * 0.30), (p[1] * 0.70 + _at(x, y)[1] * 0.30)) for p in (top, left, right)]
    draw.polygon(inner, fill=0)
    _line(draw, [(x, y + size * 0.24), (x, y + size * 0.0)], 1, size * 0.09)
    _dot(draw, x, y - size * 0.10, size * 0.05, 1)


def _letters():
    image, draw = _sheet(0)
    middle = 2.09
    _stencil(draw, "EXHAUST AUGMENTER", 0, FRAME_TOP - 0.002, 0.115)
    _stencil(draw, "04", -middle, 2.33, 0.36)
    _stencil(draw, "DANGER", -middle, 2.045, 0.085)
    _stencil(draw, "HOT SURFACE", -middle - 0.02, 1.945, 0.050, bridge=False)
    _stencil(draw, "KEEP CLEAR", middle, -2.03, 0.082)
    _stencil(draw, "ENGINE RUNNING", middle, -2.14, 0.045, bridge=False)
    _stencil(draw, "INSPECT 50 H", 2.24, 2.40, 0.036, FAINT, bridge=False)
    # What its maker riveted to it
    corner, size = (-1.98, -2.05), (0.30, 0.19)
    draw.rectangle((*_at(corner[0] + size[0] / 2, corner[1] + size[1] / 2), *_at(corner[0] - size[0] / 2, corner[1] - size[1] / 2)), fill=int(0.74 * 255))
    for index in range(6):
        level = corner[1] + 0.065 - index * 0.026
        _line(draw, [(corner[0] + 0.12, level), (corner[0] + 0.12 - (0.24, 0.15, 0.21, 0.24, 0.10, 0.19)[index], level)], 0.3, 0.010)
    # Lift here
    for x in (-FRAME_HALF_WIDTH, FRAME_HALF_WIDTH):
        _stencil(draw, "LIFT", x, FRAME_TOP - 0.86, 0.05, FAINT, bridge=False)
    return numpy.asarray(image, float) / 255


def _yellow():
    image, draw = _sheet(0)
    low, high = FRAME_BOTTOM - 0.1, FRAME_TOP - 0.55
    for x in (-FRAME_HALF_WIDTH, FRAME_HALF_WIDTH):
        for index in range(int((high - low) / 0.34)):
            start, half = low + index * 0.34, 0.115
            draw.polygon([_at(x + half, start), _at(x - half, start + 0.2), _at(x - half, start + 0.37), _at(x + half, start + 0.17)], fill=235)
    # Round the ring's foot, as on the ones that yellow collars mark
    for index in range(72):
        if index % 2:
            continue
        first, last = 2 * math.pi * index / 72, 2 * math.pi * (index + 1) / 72
        band = [(r * math.cos(a), r * math.sin(a)) for r, a in ((2.425, first), (2.425, last), (2.475, last + 0.02), (2.475, first + 0.02))]
        draw.polygon([_at(*p) for p in band], fill=210)
    _warning(draw, 2.14, -1.83, 0.26)
    return numpy.asarray(image, float) / 255


def _seams():
    """The plate's sheets: eight, welded, and riveted along the frame."""
    image, draw = _sheet(0.5)
    reach = FRAME_HALF_WIDTH
    for angle in range(0, 360, 45):
        a = math.radians(angle + 22.5)
        far = min(reach / abs(math.cos(a)), reach / abs(math.sin(a)))
        points = [(r * math.cos(a), r * math.sin(a)) for r in (LIP_RADIUS, far)]
        _line(draw, points, 0.34, 0.034)
        _line(draw, points, 0.72, 0.018)
        for index in range(12):
            r = LIP_RADIUS + (far - LIP_RADIUS) * (index + 0.5) / 12
            _dot(draw, r * math.cos(a), r * math.sin(a), 0.009, 0.82)
    for radius in SEAM_RADII:
        ring = [(radius * math.cos(2 * math.pi * i / 180), radius * math.sin(2 * math.pi * i / 180)) for i in range(181)]
        _line(draw, ring, 0.36, 0.012)
    inside = reach - 0.165
    for index in range(44):
        along = -inside + 2 * inside * (index + 0.5) / 44
        for x, y in ((inside, along), (-inside, along), (along, inside), (along, FRAME_BOTTOM + 0.155)):
            _dot(draw, x, y, 0.011, 0.76)
    # The inspection door's inset, and the posts' edges
    door = (2.26, 2.24)
    for half, value in ((0.27, 0.40), (0.245, 0.55)):
        corners = [(door[0] + half * a, door[1] + half * 0.93 * b) for a, b in ((1, 1), (-1, 1), (-1, -1), (1, -1), (1, 1))]
        _line(draw, corners, value, 0.012)
    return numpy.asarray(image.filter(ImageFilter.GaussianBlur(1.2)), float) / 255


def _drips(seed=5):
    """What water and rust ran down, from bolts, seams and the ring."""
    image, draw = _sheet(0)
    chance = numpy.random.default_rng(seed)
    for _ in range(150):
        angle = chance.uniform(0, 2 * math.pi)
        radius = chance.choice((2.27, 2.40, 2.46, 2.75))
        x, y = radius * math.cos(angle), radius * math.sin(angle)
        length, width = chance.uniform(0.08, 0.75), chance.uniform(0.006, 0.022)
        for step in range(12):
            share = step / 12
            _line(draw, [(x, y - length * share), (x, y - length * (share + 1 / 12))], chance.uniform(0.45, 0.8) * (1 - share), width * (1 - 0.5 * share))
    return numpy.asarray(image.filter(ImageFilter.GaussianBlur(1.6)), float) / 255


def _fitted(tile):
    return tile[:HEIGHT * FINER, :WIDTH * FINER]


def paint(path):
    """Writes the picture, as numbers and not as colours."""
    pixels = WIDTH * FINER
    blotches = _fitted(noise.tileable(pixels, 21, power=1.7))
    fine = _fitted(noise.tileable(pixels, 22, power=0.9))
    chips = _fitted(noise.tileable(pixels, 23, power=1.2))
    scratches = _fitted(noise.scratches(pixels, 24, 190))
    letters, yellow, height, drips = _letters(), _yellow(), _seams(), _drips()
    whole = numpy.clip((1.75 - chips) * 3, 0, 1)
    shade = 0.42 + 0.05 * blotches + 0.022 * fine
    shade *= 1 - 0.55 * drips
    shade *= 1 - 0.6 * numpy.clip((0.5 - height) * 4, 0, 1)
    shade += 0.16 * numpy.clip(scratches, 0, 1) + 0.07 * numpy.clip((height - 0.6) * 5, 0, 1)
    shade = numpy.where(letters > 0.02, shade + (letters * (1 - 0.35 * drips) - shade) * numpy.clip(letters * 1.4, 0, 1) * whole, shade)
    yellow = yellow * whole * (1 - 0.5 * drips)
    height = height + 0.012 * blotches - 0.05 * numpy.clip(scratches, 0, 1) + 0.03 * (whole - 1) * (yellow + letters)
    values = numpy.clip(numpy.dstack([shade, height, yellow]), 0, 1)
    picture = Image.fromarray((values * 255 + 0.5).astype(numpy.uint8)).resize((WIDTH, HEIGHT), Image.LANCZOS)
    picture.save(path, lossless=True)
