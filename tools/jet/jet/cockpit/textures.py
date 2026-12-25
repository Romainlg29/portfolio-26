"""Paints the cockpit's textures. Run as `python -m jet.cockpit.textures`.

The tiles are noise shaped in the frequency domain, so they repeat without a
seam. The results are kept in the repository: building the cockpit only reads
them.
"""

import numpy as np
from PIL import Image, ImageDraw, ImageFont

from . import legends
from .materials import TEXTURES

TILE = 512
FONT = "/usr/share/fonts/opentype/inter/Inter-SemiBold.otf"
WHITE = (0.60, 0.60, 0.58)
OVERSAMPLE = 2


def _noise(size, coarsest, finest, seed, slope=1.0):
    """Repeating noise between two feature sizes in pixels, spread to one."""
    random = np.random.default_rng(seed)
    spectrum = np.fft.fft2(random.standard_normal((size, size)))
    across = np.fft.fftfreq(size)
    frequency = np.hypot(*np.meshgrid(across, across))
    band = (frequency >= 1 / coarsest) & (frequency <= 1 / finest)
    spectrum *= np.where(band, np.maximum(frequency, 1e-6) ** -slope, 0)
    field = np.fft.ifft2(spectrum).real
    return field / field.std()


def _scratches(size, count, seed, longest=120):
    """Fine lines that wrap round the tile, 0 to 1."""
    random = np.random.default_rng(seed)
    sheet = Image.new("L", (size * 3, size * 3))
    draw = ImageDraw.Draw(sheet)
    for _ in range(count):
        x, y = random.uniform(0, size, 2)
        angle, length = random.uniform(0, np.pi), random.uniform(10, longest)
        end = (x + np.cos(angle) * length, y + np.sin(angle) * length)
        shade = int(random.uniform(40, 200))
        for dx in range(3):
            for dy in range(3):
                shift = (dx * size, dy * size)
                draw.line(
                    [(x + shift[0], y + shift[1]), (end[0] + shift[0], end[1] + shift[1])],
                    fill=shade,
                )
    return np.asarray(sheet, float)[size : 2 * size, size : 2 * size] / 255


def _normal(height, pixels_per_height):
    """A normal map of a repeating height field, +Y up as glTF has it."""
    across = (np.roll(height, -1, 1) - np.roll(height, 1, 1)) / 2 * pixels_per_height
    # Rows count down, the map's green points up
    up = (np.roll(height, 1, 0) - np.roll(height, -1, 0)) / 2 * pixels_per_height
    normal = np.dstack([-across, -up, np.ones_like(height)])
    return normal / np.linalg.norm(normal, axis=2)[..., None] * 0.5 + 0.5


def _save(name, values):
    array = np.clip(np.asarray(values) * 255 + 0.5, 0, 255).astype(np.uint8)
    Image.fromarray(array).save(TEXTURES / f"cockpit_{name}.png", optimize=True)


def _surface(name, height, relief, roughness, metalness=0.0):
    ones = np.ones_like(height)
    _save(f"{name}_normal", _normal(height, relief))
    _save(f"{name}_orm", np.dstack([ones, np.clip(roughness, 0, 1), ones * metalness]))


def _paint():
    """Textured matt paint: a fine spatter, rubbed shiny where hands go."""
    grain = _noise(TILE, 9, 3, 1, slope=0.4)
    spatter = np.clip(grain, -0.6, 2.2)
    scratches = _scratches(TILE, 70, 2)
    rubbed = _noise(TILE, 260, 40, 3, slope=1.4)
    _surface(
        "paint", spatter - scratches * 1.4, 0.16, 0.95 + 0.012 * rubbed - 0.14 * scratches + 0.02 * grain
    )


def _leather():
    """The hood's anti-glare covering: small pebbles with creases between."""
    random = np.random.default_rng(5)
    points = random.uniform(0, TILE, (8200, 2))
    y, x = np.mgrid[0:TILE, 0:TILE]
    nearest = np.full((TILE, TILE), 1e9)
    second = nearest.copy()
    for px, py in points:
        x0, y0 = int(px), int(py)
        reach = 15
        rows = np.arange(y0 - reach, y0 + reach) % TILE
        columns = np.arange(x0 - reach, x0 + reach) % TILE
        window = np.ix_(rows, columns)
        dy = np.arange(-reach, reach)[:, None] - (py - y0)
        dx = np.arange(-reach, reach)[None] - (px - x0)
        distance = np.hypot(dx, dy)
        near, far = nearest[window], second[window]
        second[window] = np.where(distance < near, near, np.minimum(far, distance))
        nearest[window] = np.minimum(near, distance)
    del x, y
    pebble = np.clip((second - nearest) / 2.2, 0, 1) ** 0.6
    height = pebble + 0.10 * _noise(TILE, 60, 8, 6)
    _surface("leather", height, 0.62, 0.90 + 0.10 * (1 - pebble))


def _weave(name, thread, relief, roughness, seed, twill=1):
    """Threads over and under, one tile a whole number of repeats."""
    y, x = np.mgrid[0:TILE, 0:TILE].astype(float)
    count = TILE // thread
    column, row = (x / thread).astype(int), (y / thread).astype(int)
    over = ((column + row * twill) % (2 * twill)) < twill
    warp = np.sqrt(np.clip(1 - ((x / thread) % 1 * 2 - 1) ** 2, 0, 1))
    weft = np.sqrt(np.clip(1 - ((y / thread) % 1 * 2 - 1) ** 2, 0, 1))
    height = np.where(over, warp, weft) + np.where(over, weft, warp) * 0.35
    vary = np.random.default_rng(seed).normal(0, 0.12, (count, 2))
    height = height * (1 + vary[column % count, 0] + vary[row % count, 1])
    height += 0.15 * _noise(TILE, 7, 2, seed + 1, slope=0)
    height += 0.20 * _noise(TILE, 200, 40, seed + 2, slope=1.5)
    _surface(name, height, relief, roughness + 0.06 * np.clip(height - 0.7, -1, 1))


def _nonslip():
    """Grit in thick paint."""
    grit = np.clip(_noise(TILE, 14, 5, 11, slope=0.6), 0, 2.5)
    wear = _noise(TILE, 300, 90, 12, slope=1.5)
    _surface("nonslip", grit, 0.75, 0.95 - 0.05 * np.clip(wear, 0, 2))


def _glass(name, size_meters, prints, seed):
    """An etched anti-glare screen: it blurs what it mirrors, and a few finger
    marks blur it a little more. Nothing but roughness, so that it is as black
    with them as without."""
    per_meter = 1280
    columns, rows = (round(each * per_meter) for each in size_meters)
    random = np.random.default_rng(seed)
    wiped = _noise(1024, 500, 90, seed + 1, slope=1.6)[:rows, :columns]
    y, x = np.mgrid[0:rows, 0:columns] / per_meter
    marks = np.zeros((rows, columns))
    for _ in range(prints):
        across, up = random.uniform(0.06, 0.94) * size_meters[0], random.uniform(0.1, 0.9) * size_meters[1]
        lean = random.normal(0, 0.4)
        dx, dy = x - across, y - up
        along, aside = dy * np.cos(lean) + dx * np.sin(lean), dx * np.cos(lean) - dy * np.sin(lean)
        away = np.hypot(aside / 0.0065, along / random.uniform(0.009, 0.013))
        ridges = 0.75 + 0.25 * np.sin(np.hypot(aside, along * 0.8) / 0.0011 * np.pi)
        marks = np.maximum(marks, np.clip(1.5 - 1.5 * away, 0, 1) * ridges * random.uniform(0.3, 1))
    rough = 0.33 + 0.008 * np.clip(wiped, -2, 2) + 0.075 * marks
    _save(f"{name}_orm", np.dstack([np.ones_like(rough), rough, np.zeros_like(rough)]))


class _Sheet:
    """The atlas being painted: colour, light, height, roughness, metal."""

    def __init__(self):
        size = legends.SIZE * OVERSAMPLE
        self.scale = legends.pixels_per_meter() * OVERSAMPLE
        self.color = Image.new("RGB", (size, size), _bytes((0.018, 0.019, 0.021)))
        self.glow = Image.new("RGB", (size, size))
        self.groove = Image.new("L", (size, size))
        self.metal = Image.new("L", (size, size))
        self.layers = [ImageDraw.Draw(each) for each in (self.color, self.glow, self.groove)]
        self.fonts = {}

    def font(self, size):
        pixels = max(round(size * self.scale * 1.38), 6)
        if pixels not in self.fonts:
            self.fonts[pixels] = ImageFont.truetype(FONT, pixels)
        return self.fonts[pixels]

    def text(self, at, words, size, color=WHITE, glow=0.8, spacing=1.12):
        font = self.font(size)
        lines = words.split("\n")
        for index, line in enumerate(lines):
            y = at[1] + (index - (len(lines) - 1) / 2) * size * self.scale * spacing * 1.25
            for draw, fill in zip(self.layers, (color, tuple(c * glow for c in color), None)):
                if fill:
                    draw.text((at[0], y), line, font=font, fill=_bytes(fill), anchor="mm")


def _bytes(linear):
    """Linear light as an sRGB byte triple."""
    value = np.clip(np.asarray(linear, float), 0, 1)
    coded = np.where(value <= 0.0031308, value * 12.92, 1.055 * value ** (1 / 2.4) - 0.055)
    return tuple(round(c * 255) for c in coded)


def _paint_cell(sheet, name):
    left, top, width, height = (each * OVERSAMPLE for each in legends.packed()[name])
    cell = legends.CELLS[name]
    color, glow, groove = sheet.layers
    scale = sheet.scale

    def at(x, y):
        return left + width / 2 + x * scale, top + height / 2 - y * scale

    def around(x, y, half_x, half_y):
        x, y = at(x, y)
        return [x - half_x * scale, y - half_y * scale, x + half_x * scale, y + half_y * scale]

    whole = [left - MARGIN_FILL, top - MARGIN_FILL, left + width + MARGIN_FILL, top + height + MARGIN_FILL]
    if cell.base == "cap":
        color.rectangle(whole, fill=_bytes((0.035, 0.037, 0.040)))
    elif cell.base == "yellow":
        color.rectangle(whole, fill=_bytes((0.50, 0.33, 0.022)))
    thin = max(round(0.0005 * scale), 1)
    for kind, *rest in cell.marks:
        if kind == "frame":
            inset = 0.0028
            groove.rounded_rectangle(
                around(0, 0, cell.width / 2 - inset, cell.height / 2 - inset),
                radius=0.004 * scale,
                outline=150,
                width=thin,
            )
        elif kind == "text":
            x, y, words, size, *color_of = rest
            sheet.text(at(x, y), words, size, *color_of)
        elif kind == "cap":
            words = rest[0].replace(" ", "\n")
            size = 0.0040 if len(rest[0]) < 5 else 0.0033
            sheet.text(at(0, 0), words, size if len(rest[0]) > 1 else 0.0062, glow=1.0)
        elif kind == "dial":
            x, y, radius = rest
            for step in range(11):
                angle = np.radians(240 - step * 30)
                reach = 0.0032 if step % 5 == 0 else 0.0018
                ends = [at(x + np.cos(angle) * r, y + np.sin(angle) * r) for r in (radius, radius + reach)]
                color.line(ends, fill=_bytes(WHITE), width=thin)
                glow.line(ends, fill=_bytes([c * 0.7 for c in WHITE]), width=thin)
        elif kind == "ring":
            x, y, radius = rest
            groove.ellipse(around(x, y, radius, radius), outline=130, width=thin)
        elif kind == "box":
            x, y, w, h, radius, line = rest
            for draw, strength in ((color, 1), (glow, 0.6)):
                draw.rounded_rectangle(
                    around(x, y, w / 2, h / 2),
                    radius=radius * scale,
                    outline=_bytes([c * strength * 0.8 for c in WHITE]),
                    width=max(round(line * scale), 1),
                )
        elif kind == "line":
            x0, y0, x1, y1, line = rest
            for draw, strength in ((color, 1), (glow, 0.7)):
                draw.line(
                    [at(x0, y0), at(x1, y1)],
                    fill=_bytes([c * strength for c in WHITE]),
                    width=max(round(line * scale), 1),
                )
        elif kind == "hazard":
            _hazard(color, around, rest)
        elif kind == "fill":
            color.rectangle(whole, fill=_bytes(rest[0]))
        elif kind == "lit":
            color.rectangle(whole, fill=_bytes([c * 0.5 for c in rest[0]]))
            glow.rectangle(whole, fill=_bytes(rest[0]))
        elif kind == "stripes":
            _paste_stripes(color, whole, rest[0] * scale)
        elif kind == "triangle":
            x, y, size = rest
            points = [
                at(x + size * np.sin(a), y + size * np.cos(a) - size * 0.25)
                for a in np.radians((0, 120, 240))
            ]
            color.polygon(points, fill=_bytes((0.42, 0.02, 0.012)))
            sheet.text(at(x, y - 0.001), "!", 0.007, glow=0)
        elif kind == "guard":
            _guard(sheet, left, top, width, height, (cell.width, cell.height))
        elif kind == "worn":
            _worn(sheet, left, top, width, height)


MARGIN_FILL = legends.MARGIN * OVERSAMPLE // 2


def _paste_stripes(color, box, pitch, mask_of=None):
    """Stripes that stop at the box's edges."""
    left, top, right, bottom = (round(edge) for edge in box)
    patch = Image.new("RGB", (right - left, bottom - top))
    _stripes(ImageDraw.Draw(patch), [0, 0, *patch.size], pitch)
    color._image.paste(patch, (left, top), mask_of(patch) if mask_of else None)


def _hazard(color, around, mark):
    """Yellow and black bars round a guarded switch."""
    x, y, width, height, band = mark
    box = around(x, y, width / 2, height / 2)
    pitch = (box[2] - box[0]) / 7
    _paste_stripes(color, box, pitch, lambda patch: _border(patch.size, band / width))


def _border(size, share):
    mask = Image.new("L", size, 255)
    line = round(share * size[0])
    ImageDraw.Draw(mask).rounded_rectangle([line, line, size[0] - line, size[1] - line], radius=line, fill=0)
    return mask


def _stripes(color, box, pitch):
    left, top, right, bottom = box
    color.rectangle(box, fill=_bytes((0.50, 0.33, 0.022)))
    tall = bottom - top
    start = left - tall
    while start < right:
        color.polygon(
            [
                (start, bottom),
                (start + pitch / 2, bottom),
                (start + pitch / 2 + tall, top),
                (start + tall, top),
            ],
            fill=_bytes((0.012, 0.012, 0.012)),
        )
        start += pitch


def _worn(sheet, left, top, width, height):
    """An edge whose paint has gone to bare metal in places."""
    random = np.random.default_rng(31)
    grey = _bytes((0.060, 0.063, 0.068))
    sheet.layers[0].rectangle([left - 6, top - 6, left + width + 6, top + height + 6], fill=grey)
    metal = ImageDraw.Draw(sheet.metal)
    for _ in range(150):
        x = left + random.uniform(0, width)
        long, tall = random.exponential(9) + 1, random.uniform(1, height * 0.20)
        middle = top + height / 2 + random.normal(0, height * 0.07)
        box = [x, middle - tall / 2, x + long, middle + tall / 2]
        sheet.layers[0].ellipse(box, fill=_bytes((0.17, 0.17, 0.175)))
        metal.ellipse(box, fill=230)


def _guard(sheet, left, top, width, height, size_meters):
    """A guard's faded red, rubbed down to primer and metal where a glove lifts
    it and along the edges of its top."""
    from .switches import GUARD_SIZE

    margin = MARGIN_FILL
    rows, columns = round(height) + 2 * margin, round(width) + 2 * margin
    scale = width / size_meters[0]
    x = np.abs((np.arange(columns)[None] + 0.5 - columns / 2) / scale)
    y = (rows / 2 - np.arange(rows)[:, None] - 0.5) / scale
    size = 1024
    # Some of the wear is broad and some is chips
    broad = _noise(size, 220, 40, 61, slope=1.2)[:rows, :columns]
    chips = _noise(size, 26, 4, 62, slope=0.8)[:rows, :columns]
    drag = _noise(size, 400, 6, 63, slope=0.9)[:rows, :columns]
    edge = np.exp(-(((x - GUARD_SIZE[0] / 2 + 0.0015) / 0.0016) ** 2))
    pulled = np.exp(-(((y + GUARD_SIZE[1] / 2 - 0.001) / 0.0040) ** 2)) * (x < 0.017)
    wear = 0.95 * edge + 1.25 * pulled + 0.38 * chips + 0.20 * broad
    primer = np.clip((wear - 0.72) / 0.12, 0, 1)[..., None]
    metal = np.clip((wear - 1.18) / 0.15, 0, 1)
    red = np.array([0.120, 0.0105, 0.0085]) * (1 + 0.16 * broad + 0.07 * drag)[..., None]
    # Grime settles low on the sides and by the hinge
    red = (
        red
        * (1 - 0.45 * np.clip((x - 0.024) / 0.018, 0, 1) - 0.3 * np.clip((y - 0.012) / 0.02, 0, 1))[..., None]
    )
    color = red * (1 - primer) + np.array([0.050, 0.040, 0.034]) * primer
    color = color * (1 - metal[..., None]) + np.array([0.15, 0.15, 0.155]) * metal[..., None]
    coded = np.where(color <= 0.0031308, color * 12.92, 1.055 * np.clip(color, 1e-6, 1) ** (1 / 2.4) - 0.055)
    corner = (round(left) - margin, round(top) - margin)
    sheet.color.paste(Image.fromarray((np.clip(coded, 0, 1) * 255).astype(np.uint8)), corner)
    sheet.metal.paste(Image.fromarray((metal * 210).astype(np.uint8)), corner)


def _legends():
    sheet = _Sheet()
    for name in legends.CELLS:
        _paint_cell(sheet, name)
    small = (legends.SIZE, legends.SIZE)
    color = np.asarray(sheet.color.resize(small, Image.LANCZOS), float) / 255
    metal = np.asarray(sheet.metal.resize(small, Image.LANCZOS), float) / 255
    groove = np.asarray(sheet.groove.resize(small, Image.LANCZOS), float) / 255
    size = legends.SIZE
    dirt = _noise(size, 400, 30, 41, slope=1.3)
    grain = _noise(size, 7, 2, 42, slope=0.2)
    scratches = _scratches(size, 500, 43, 90)
    color = color * (1 + 0.05 * grain[..., None] + 0.02 * dirt[..., None])
    color = color + scratches[..., None] * 0.035
    _save("legends_color", color)
    height = 0.22 * grain - 3.0 * groove - 0.8 * scratches - 1.2 * metal

    def half(field):
        return field.reshape(size // 2, 2, size // 2, 2).mean((1, 3))

    _save("legends_normal", _normal(half(height), 0.55))
    rough = 0.58 + 0.014 * dirt + 0.03 * grain - 0.10 * scratches - 0.2 * metal
    _save("legends_orm", np.dstack([np.ones((size // 2,) * 2), half(rough), half(metal)]))
    sheet.glow.resize((size // 2,) * 2, Image.LANCZOS).save(
        TEXTURES / "cockpit_legends_glow.png", optimize=True
    )


def paint():
    """Paint every texture the cockpit's materials read."""
    TEXTURES.mkdir(exist_ok=True)
    _paint()
    _leather()
    _weave("fabric", 4, 0.75, 0.93, 7, twill=2)
    _weave("webbing", 8, 0.9, 0.90, 9, twill=2)
    _nonslip()
    _glass("glass", (0.80, 0.24), 13, 21)
    _glass("glass_small", (0.104, 0.078), 1, 25)
    _legends()


if __name__ == "__main__":
    paint()
