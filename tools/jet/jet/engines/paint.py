"""Paints the hot section's textures and the duct's, with numpy alone.

`python -m jet.engines.paint` writes them to `textures/engine_*.png`.
"""

from pathlib import Path

import numpy as np
from PIL import Image

from .. import rig
from . import atlas, plate
from . import numbers as eng

FOLDER = Path(__file__).resolve().parents[2] / "textures"
DUCT_SIZE = (512, 1024)
SOOT_SIZE = (512, 512)

# Linear colours. Titanium's oxide goes straw, bronze, purple, blue as it gets
# hotter, and carbon covers the rest
BARE = np.array([0.36, 0.335, 0.30])
STRAW = np.array([0.34, 0.255, 0.155])
BRONZE = np.array([0.215, 0.140, 0.090])
PURPLE = np.array([0.120, 0.085, 0.092])
BLUE = np.array([0.075, 0.090, 0.125])
BURNT = np.array([0.075, 0.070, 0.066])
SOOT = np.array([0.020, 0.0185, 0.0175])
CERAMIC = np.array([0.30, 0.285, 0.255])
# What the heat leaves of the paint next to the shield, and of the shield's edge
SCORCHED = np.array([0.030, 0.0245, 0.0205])
# The skin's own at the intake's lip
COATING = rig.MATERIALS["Airframe_RAM_Grey"][0]


def noise(shape, sigma, rng):
    """Smooth noise that tiles, one standard deviation tall."""
    rows, columns = shape
    down, across = np.broadcast_to(sigma, 2)
    spectrum = np.fft.rfft2(rng.standard_normal(shape))
    fy = np.fft.fftfreq(rows)[:, None]
    fx = np.fft.rfftfreq(columns)[None]
    spectrum *= np.exp(-2 * np.pi**2 * ((fy * down) ** 2 + (fx * across) ** 2))
    field = np.fft.irfft2(spectrum, s=shape)
    return (field - field.mean()) / (field.std() + 1e-12)


def ramp(value, stops):
    """Colours between stops of (position, colour)."""
    at = [position for position, _ in stops]
    colors = np.array([color for _, color in stops])
    return np.stack([np.interp(value, at, colors[:, k]) for k in range(3)], axis=-1)


def mix(a, b, share):
    share = np.asarray(share)[..., None]
    return a * (1 - share) + b * share


def muted(color, share):
    """A colour drawn towards its own grey."""
    grey = color @ np.array([0.2126, 0.7152, 0.0722])
    return mix(color, np.repeat(grey[..., None], 3, axis=-1), np.full(grey.shape, share))


def smooth_step(low, high, value):
    t = np.clip((value - low) / (high - low), 0, 1)
    return t * t * (3 - 2 * t)


class Patch:
    """One rectangle's colour, roughness, metalness and height, in metres."""

    def __init__(self, rect, rng):
        rows, columns = rect.pixels
        self.shape = (rows.stop - rows.start, columns.stop - columns.start)
        self.rows, self.columns = rows, columns
        self.rng = rng
        self.y = (np.arange(self.shape[0])[:, None] + 0.5) / self.shape[0] * rect.meters[1]
        self.x = (np.arange(self.shape[1])[None] + 0.5) / self.shape[1] * rect.meters[0]
        self.per_meter = (self.shape[0] / rect.meters[1], self.shape[1] / rect.meters[0])
        self.color = np.zeros((*self.shape, 3))
        self.roughness = np.full(self.shape, 0.4)
        self.metalness = np.full(self.shape, 0.9)
        self.height = np.zeros(self.shape)

    def noise(self, down_meters, across_meters):
        """Noise with features this many metres long and wide."""
        sigma = (down_meters * self.per_meter[0], across_meters * self.per_meter[1])
        return noise(self.shape, sigma, self.rng)

    def rivets(self, xs, ys, radius=0.0019, lift=0.0004):
        """Flush heads, each in its own small ring of dirt."""
        for x in np.atleast_1d(xs):
            for y in np.atleast_1d(ys):
                self._rivet(x, y, radius, lift)

    def _rivet(self, x, y, radius, lift):
        rows = self._near(self.y[:, 0], y, 3 * radius)
        columns = self._near(self.x[0], x, 3 * radius)
        window = np.ix_(rows, columns)
        away = np.hypot(self.x[0, columns][None] - x, self.y[rows, 0][:, None] - y)
        head = 1 - smooth_step(radius * 0.75, radius * 1.1, away)
        ring = np.exp(-(((away - radius * 1.25) / (radius * 0.35)) ** 2))
        self.height[window] += lift * head - lift * 0.8 * ring
        self.color[window] *= (1 + 0.18 * head - 0.45 * ring)[..., None]

    @staticmethod
    def _near(values, center, reach):
        return np.where(np.abs(values - center) < reach)[0]

    def groove(self, distance, width=0.0012, depth=0.0006, dirt=0.6):
        """A seam where a distance field is nothing."""
        line = np.exp(-((distance / width) ** 2))
        self.height -= depth * line
        self.color *= (1 - dirt * line)[..., None]
        self.roughness += 0.15 * line

    def ridge(self, distance, width, lift):
        self.height += lift * np.exp(-((distance / width) ** 2))

    def scratches(self, count, long_meters, light=0.35):
        """Bright hairlines, mostly along the flow."""
        marks = np.zeros(self.shape)
        for _ in range(count):
            row, column = self.rng.integers(self.shape[0]), self.rng.integers(self.shape[1])
            length = int(long_meters * self.per_meter[0] * self.rng.uniform(0.2, 1))
            rows = np.arange(row, min(row + length, self.shape[0]))
            lean = self.rng.normal(0, 0.05)
            columns = (column + lean * (rows - row)).astype(int) % self.shape[1]
            marks[rows, columns] = np.maximum(marks[rows, columns], self.rng.uniform(0.3, 1))
        self.color = mix(self.color, np.maximum(self.color, BARE * 0.8), light * marks)
        self.roughness -= 0.06 * marks

    def packed(self):
        """Occlusion, roughness and metalness, as glTF packs them."""
        return np.stack(
            [np.ones(self.shape), np.clip(self.roughness, 0.18, 1), np.clip(self.metalness, 0, 1)], -1
        )

    def normal(self):
        """A tangent-space normal map from the height."""
        down = np.gradient(self.height, axis=0) * self.per_meter[0]
        across = np.gradient(self.height, axis=1) * self.per_meter[1]
        normal = np.stack([-across, -down, np.ones(self.shape)], axis=-1)
        return normal / np.linalg.norm(normal, axis=-1, keepdims=True)


def outer_flap(rect, rng):
    """A petal's outside: tinted by heat from its hinge to its burnt tip."""
    patch = Patch(rect, rng)
    s = patch.y - 0.01
    x = patch.x + atlas.PETAL_LEFT
    warm = s / eng.PETAL_LENGTH + rng.uniform(-0.10, 0.10)
    warm = warm + 0.055 * patch.noise(0.05, 0.012) + 0.05 * patch.noise(0.03, 0.03)
    tint = ramp(
        warm,
        [
            (-0.05, BARE * 0.62),
            (0.14, STRAW * 0.66),
            (0.32, BRONZE * 0.85),
            (0.48, PURPLE),
            (0.62, BLUE),
            (0.78, BURNT),
            (0.98, SOOT * 1.5),
        ],
    )
    patch.color = tint * (1 + 0.10 * patch.noise(0.09, 0.0016) + 0.10 * patch.noise(0.012, 0.012))[..., None]
    patch.color = muted(patch.color, 0.30) * rng.uniform(0.80, 1.22)
    # Oxide rubbed thin along the flow, down to paler metal
    worn = smooth_step(0.6, 2.6, patch.noise(0.045, 0.0022) + 0.7 * patch.noise(0.02, 0.012))
    patch.color = mix(
        patch.color, mix(BARE, STRAW, 0.6) * 0.7, 0.34 * worn * (1 - 0.6 * smooth_step(0.6, 0.9, warm))
    )
    smoke = smooth_step(0.2, 1.6, patch.noise(0.06, 0.010) + 2.2 * (warm - 0.62))
    patch.color = mix(patch.color, SOOT, 0.72 * smoke)
    patch.roughness = 0.40 + 0.05 * patch.noise(0.02, 0.004) + 0.34 * smoke - 0.07 * worn
    patch.metalness = 0.92 - 0.55 * smoke
    patch.height += 0.00045 * patch.noise(0.030, 0.018) + 0.00006 * patch.noise(0.02, 0.0012)

    half = np.interp(s, [0, eng.PETAL_LENGTH], [0.070, 0.042])
    for level in (0.158, 0.282):
        patch.groove(s - level, 0.0010, 0.0005)
        columns = np.linspace(-0.045, 0.045, 6 if level < 0.2 else 5) - atlas.PETAL_LEFT
        patch.rivets(columns, [level + 0.001, level + 0.019])
    for level in (0.105, 0.215):
        patch.rivets(np.linspace(-0.048, 0.048, 7) - atlas.PETAL_LEFT, [level + 0.01], 0.0022, 0.0004)
    for along in np.arange(0.022, 0.33, 0.0205):
        edge = float(np.interp(along, [0, eng.PETAL_LENGTH], [0.070, 0.042])) - 0.0085
        patch.rivets(np.array([-edge, edge]) - atlas.PETAL_LEFT, [along + 0.01], 0.0016)
    # Edges rub on the next seal and stay bright
    rub = np.exp(-(((np.abs(x) - half + 0.0015) / 0.0022) ** 2))
    patch.color = mix(patch.color, BARE * 0.55, 0.42 * rub * (0.6 + 0.4 * np.tanh(patch.noise(0.012, 0.004))))
    # The seal beyond the flap lives in shade and soot
    seal = smooth_step(0.001, 0.010, x - half)
    patch.color = mix(patch.color, patch.color * 0.65 + SOOT * 0.25, seal)
    patch.scratches(26, 0.10)
    return patch


def inner_flap(rect, rng):
    """A petal's inside: ceramic, burnt pale and streaked with carbon."""
    patch = Patch(rect, rng)
    s = patch.y + eng.CONVERGENT_START[0] - 0.02
    burnt = 0.5 + 0.22 * patch.noise(0.10, 0.006) + 0.16 * patch.noise(0.03, 0.02)
    patch.color = ramp(
        burnt, [(0.0, CERAMIC * 0.95), (0.45, CERAMIC * 0.58), (0.85, BURNT), (1.1, SOOT * 1.6)]
    )
    patch.color *= (
        rng.uniform(0.85, 1.15) * np.interp(s, [-0.15, 0.10, 0.2, 0.38], [0.5, 0.75, 1.0, 0.8])[..., None]
    )
    patch.roughness = 0.68 + 0.05 * patch.noise(0.03, 0.01)
    patch.metalness = np.full(patch.shape, 0.25)
    patch.height += 0.0003 * patch.noise(0.03, 0.02)
    for level in (-0.02, 0.145, 0.262):
        patch.groove(s - level, 0.0014, 0.0006)
    for along in np.arange(0.17, 0.35, 0.03):
        columns = np.linspace(-0.03, 0.03, 3) - atlas.PETAL_LEFT
        patch.rivets(columns, [along - eng.CONVERGENT_START[0] + 0.02], 0.0020, -0.0005)
    return patch


def collar(rect, rng):
    """The ring ahead of the petals: rolled titanium panels, bolted."""
    patch = Patch(rect, rng)
    panels = 18
    bay = patch.x / rect.meters[0] * panels
    number = np.broadcast_to(np.floor(bay).astype(int), patch.shape)
    tone = rng.uniform(0.78, 1.2, panels)[number]
    hot = rng.uniform(-0.12, 0.16, panels)[number]
    y = patch.y / rect.meters[1]
    warm = 0.22 + hot + 0.30 * (y - 0.4) + 0.05 * patch.noise(0.10, 0.10) + 0.02 * patch.noise(0.03, 0.003)
    patch.color = ramp(warm, [(0.0, BARE * 0.86), (0.22, STRAW * 0.92), (0.42, BRONZE), (0.6, PURPLE)])
    grain = (
        0.05 * patch.noise(0.0015, 0.08) + 0.06 * patch.noise(0.03, 0.0015) + 0.05 * patch.noise(0.003, 0.003)
    )
    patch.color = muted(patch.color, 0.42) * (tone * (1 + grain))[..., None]
    grime = smooth_step(0.6, 2.2, patch.noise(0.06, 0.006))
    patch.color = mix(patch.color, SOOT * 2, 0.45 * grime)
    patch.roughness = 0.33 + 0.05 * patch.noise(0.004, 0.05) + 0.2 * grime
    patch.metalness = 0.95 - 0.3 * grime
    patch.height += 0.0005 * patch.noise(0.025, 0.05) + 0.00004 * patch.noise(0.002, 0.03)
    away = (bay - np.round(bay)) / panels * rect.meters[0]
    patch.groove(away, 0.0016, 0.0008)
    for level in (0.30, 0.44, 0.86):
        patch.groove((y - level) * rect.meters[1], 0.0016, 0.0007)
    spots = np.arange(panels * 6) / (panels * 6) * rect.meters[0] + 0.012
    for level in (0.27, 0.47, 0.83):
        patch.rivets(spots, [level * rect.meters[1]], 0.0032, 0.0006)
    patch.scratches(150, 0.05)
    return patch


def leaf(rect, rng):
    """A plate over the petals' hinges."""
    patch = Patch(rect, rng)
    warm = 0.14 + rng.uniform(-0.10, 0.16) + 0.9 * patch.y
    warm = warm + 0.05 * patch.noise(0.07, 0.006) + 0.04 * patch.noise(0.06, 0.06)
    patch.color = ramp(
        warm, [(0.0, BARE * 0.80), (0.20, STRAW * 0.84), (0.38, BRONZE), (0.52, PURPLE), (0.7, BLUE)]
    )
    grain = 0.08 * patch.noise(0.08, 0.002) + 0.08 * patch.noise(0.012, 0.012)
    patch.color = muted(patch.color, 0.38) * (rng.uniform(0.78, 1.18) * (1 + grain))[..., None]
    smoke = smooth_step(0.9, 2.3, patch.noise(0.05, 0.010) + 3.0 * (patch.y - 0.2))
    patch.color = mix(patch.color, SOOT * 1.4, 0.6 * smoke)
    patch.roughness = 0.37 + 0.05 * patch.noise(0.03, 0.003) + 0.25 * smoke
    patch.metalness = 0.94 - 0.45 * smoke
    patch.height += 0.0005 * patch.noise(0.03, 0.03)
    for along in (0.022, 0.15, 0.285):
        patch.rivets(np.linspace(0.012, 0.166, 9), [along], 0.0021)
    patch.rivets([0.010, 0.168], np.arange(0.04, 0.28, 0.021), 0.0017)
    patch.groove(patch.y - 0.137, 0.0012, 0.0006)
    patch.scratches(20, 0.08)
    return patch


def liner(rect, rng):
    """One wave of the afterburner's liner, with its cooling holes."""
    patch = Patch(rect, rng)
    y = patch.y / rect.meters[1]
    shade = 0.62 + 0.08 * patch.noise(0.02, 0.03) + 0.05 * patch.noise(0.004, 0.10)
    patch.color = CERAMIC[None, None] * shade[..., None]
    patch.color = mix(patch.color, BRONZE * 0.6, np.clip(0.35 + 0.25 * patch.noise(0.05, 0.05), 0, 1))
    patch.color *= (0.55 + 0.45 * np.sin(np.pi * y) ** 2)[..., None]
    patch.roughness = 0.62 + 0.05 * patch.noise(0.02, 0.02)
    patch.metalness = np.full(patch.shape, 0.45)
    holes = 108
    for row, (level, shift) in enumerate(((0.25, 0.0), (0.5, 0.5), (0.75, 0.0))):
        bay = patch.x / rect.meters[0] * holes + shift
        away = np.hypot((bay - np.round(bay)) / holes * rect.meters[0], (y - level) * rect.meters[1])
        hole = 1 - smooth_step(0.0024, 0.0036, away)
        patch.color = mix(patch.color, SOOT * 0.3, hole)
        patch.metalness = patch.metalness * (1 - hole)
        patch.height -= 0.0012 * hole
    return patch


def swatches(draw, rng):
    """Small plain metals for bars, blades and what is only ever dark."""
    looks = {
        "titanium": (mix(BARE, STRAW, 0.6) * 0.34, 0.48, 0.9),
        "steel": (np.array([0.42, 0.41, 0.40]), 0.27, 1.0),
        "dark": (np.array([0.060, 0.061, 0.065]), 0.42, 0.75),
        "soot": (SOOT, 0.92, 0.0),
        "blade": (np.array([0.17, 0.162, 0.15]), 0.38, 0.9),
        "straw": (mix(STRAW, BURNT, 0.62) * 0.8, 0.5, 0.85),
        "ceramic": (CERAMIC * 0.5, 0.7, 0.2),
        "black": (np.array([0.004, 0.004, 0.0045]), 0.95, 0.0),
    }
    for name, (color, roughness, metalness) in looks.items():
        patch = Patch(atlas.SWATCH_CELL[name], rng)
        shade = 1 + 0.10 * noise(patch.shape, (6, 20), rng) + 0.05 * noise(patch.shape, (1, 6), rng)
        patch.color = color[None, None] * shade[..., None]
        patch.roughness = np.full(patch.shape, roughness) + 0.03 * noise(patch.shape, 5, rng)
        patch.metalness = np.full(patch.shape, metalness)
        draw(patch)


def hot_section():
    """The whole atlas: colour, occlusion-roughness-metalness, normal."""
    size = atlas.SIZE
    color, packed, normal = (np.zeros((size, size, 3)) for _ in range(3))

    def draw(patch):
        color[patch.rows, patch.columns] = np.clip(patch.color, 0.002, 1)
        packed[patch.rows, patch.columns] = patch.packed()
        normal[patch.rows, patch.columns] = patch.normal() * 0.5 + 0.5

    rng = np.random.default_rng(26)
    for rect in atlas.OUTER:
        draw(outer_flap(rect, rng))
    for rect in atlas.INNER:
        draw(inner_flap(rect, rng))
    for rect in atlas.LEAVES:
        draw(leaf(rect, rng))
    draw(collar(atlas.RING, rng))
    draw(liner(atlas.LINER, rng))
    swatches(draw, rng)
    return color, packed, normal


class Sheet(Patch):
    """A picture of its own, so many pixels by so many metres."""

    def __init__(self, size, meters, rng):
        super().__init__(atlas.Rect(0, 0, size[0] / atlas.SIZE, size[1] / atlas.SIZE, meters), rng)


# Of the bare metal's colour, what heat has left
PLATE_SHADE = 0.55


def deck():
    """The tail deck's plates: titanium under the nozzles, blackened aft."""
    rng = np.random.default_rng(41)
    patch = Sheet((1024, 1024), (0.95, 1.45), rng)
    rows, columns = 6, 5
    row = np.clip(patch.y / 1.45 * rows, 0, rows - 1e-6)
    bay = patch.x / 0.95 * columns + 0.5 * (np.floor(row) % 2)
    number = (np.floor(row).astype(int) * 7 + np.floor(bay).astype(int)) % 40
    tone = rng.uniform(0.90, 1.08, 40)[number]
    middle = np.abs(patch.x / 0.95 - 0.5) * 2
    warm = 0.10 + 0.42 * patch.y / 1.45 - 0.16 * middle
    # Drawn out along the flow, and faint: blotches would read as a print
    warm = warm + 0.025 * patch.noise(0.30, 0.09) + 0.012 * patch.noise(0.12, 0.03)
    tint = ramp(warm, [(0.0, BARE * 0.62), (0.2, STRAW * 0.62), (0.38, BRONZE * 0.8), (0.52, PURPLE)])
    patch.color = muted(tint, 0.62)
    patch.color *= (
        PLATE_SHADE * (tone * (1 + 0.05 * patch.noise(0.05, 0.0015) + 0.07 * patch.noise(0.02, 0.02)))[..., None]
    )
    # Blackest under the nozzle's lip, and thinning out aft over most of the plate
    smoke = 1 - smooth_step(0.10, 1.15, patch.y + 0.05 * patch.noise(0.35, 0.10) + 0.25 * middle)
    patch.color = mix(patch.color, SOOT * 1.3, 0.80 * smoke)
    # Its edges burn to what the paint beside them is burnt to
    long = patch.y / 1.45 + 0.02 * patch.noise(0.05, 0.02)
    edge = np.maximum(smooth_step(0.45, 0.98, middle), smooth_step(0.30, 0.70, long))
    patch.color = mix(patch.color, SOOT * 1.1, 0.92 * edge)
    smoke = np.maximum(smoke, 0.9 * edge)
    patch.roughness = 0.60 + 0.02 * patch.noise(0.03, 0.004) + 0.22 * smoke
    # Next to the paint's, or a lamp would show the plate as a pale patch on it
    patch.metalness = 0.45 - 0.40 * smoke
    patch.height += 0.0007 * patch.noise(0.05, 0.05)
    patch.groove((row - np.round(row)) / rows * 1.45, 0.0018, 0.0009)
    patch.groove((bay - np.round(bay)) / columns * 0.95, 0.0018, 0.0009)
    for level in np.arange(rows):
        shift = 0.5 * (level % 2)
        for edge in (0.016, 1.45 / rows - 0.016):
            patch.rivets(np.arange(0.012, 0.95, 0.0317), [level * 1.45 / rows + edge], 0.0028, 0.0005)
        seams = (np.arange(columns + 1) - shift) / columns * 0.95
        for along in np.linspace(0.045, 1.45 / rows - 0.045, 5):
            patch.rivets(np.r_[seams - 0.014, seams + 0.014], [level * 1.45 / rows + along], 0.0028, 0.0005)
    patch.scratches(40, 0.2, 0.2)
    return patch


def soot():
    """The stain on the paint round the deck's plates: colour, and how much of
    it there is. The sheet lies as `plate.sheet_uv` has it."""
    rng = np.random.default_rng(53)
    size = (plate.SHEET_X[1] - plate.SHEET_X[0], plate.SHEET_Y[1] - plate.SHEET_Y[0])
    patch = Sheet(SOOT_SIZE, size, rng)
    x, y = patch.x + plate.SHEET_X[0], patch.y + plate.SHEET_Y[0]
    points = np.stack(np.broadcast_arrays(x, y), axis=-1).reshape(-1, 2)
    outline = plate.outline(0)
    away = np.concatenate([plate.edge_distance(part, outline) for part in np.array_split(points, 64)])
    away = away.reshape(patch.shape)
    # Uneven at its edge, but in no streaks: those would read as scratches
    ragged = away + np.clip(away, 0, 0.2) * (
        0.05 * patch.noise(0.22, 0.05) + 0.15 * patch.noise(0.15, 0.12)
    )
    fall = 1 - smooth_step(0.0, 1.0, ragged / plate.FADE)
    opacity = 0.94 * fall * np.clip(1 + 0.04 * patch.noise(0.16, 0.08), 0, 1.05)
    # Nothing at the sheet's own front and outer edges, whatever the noise says
    opacity *= 1 - smooth_step(size[0] - 0.12, size[0] - 0.02, patch.x)
    opacity *= 1 - smooth_step(-0.22, -0.03, y - plate.SHEET_Y[1])
    opacity *= smooth_step(0.02, 0.16, y - plate.teeth_line_y(x))
    color = mix(SCORCHED, SOOT, smooth_step(0.04, 0.26, ragged))
    return np.dstack([color, np.clip(opacity, 0, 0.95)])


def duct():
    """The duct's paint: the skin's coating at the lip, paler over a metre."""
    width, height = DUCT_SIZE
    rng = np.random.default_rng(7)
    patch = Sheet((width, height), (3.2, 6.0), rng)
    depth = patch.y / 6.0
    coating, white = np.array(COATING), np.array([0.30, 0.302, 0.296])
    base = mix(coating[None, None], white[None, None], smooth_step(0.05, 1.5, patch.y))
    shade = np.interp(depth, [0, 0.35, 0.7, 1.0], [1.0, 0.9, 0.55, 0.35])
    streaks = 1 + 0.035 * patch.noise(0.5, 0.02) + 0.04 * patch.noise(0.15, 0.10)
    patch.color = base * (shade * streaks)[..., None]
    grime = smooth_step(0.8, 2.4, patch.noise(0.35, 0.03))
    patch.color = mix(patch.color, patch.color * np.array([0.62, 0.58, 0.52]), 0.6 * grime)
    patch.roughness = 0.42 + 0.03 * patch.noise(0.1, 0.1) + 0.15 * grime
    for level in np.arange(0.55, 6.0, 0.62):
        patch.groove(patch.y - level, 0.006, 0.0006, 0.45)
    return patch


def save(name, pixels, encode):
    """Bottom row first in the atlas, top row first in a picture."""
    if encode:
        light = pixels[..., :3]
        coded = np.where(
            light <= 0.0031308, 12.92 * light, 1.055 * np.clip(light, 0, None) ** (1 / 2.4) - 0.055
        )
        # Opacity, if there is any, is not light
        pixels = np.concatenate([coded, pixels[..., 3:]], axis=-1)
    picture = (np.clip(pixels[::-1], 0, 1) * 255 + 0.5).astype(np.uint8)
    FOLDER.mkdir(exist_ok=True)
    Image.fromarray(picture).save(FOLDER / f"{name}.png", optimize=True)


def main():
    color, packed, normal = hot_section()
    save("engine_hot_color", color, True)
    save("engine_hot_orm", packed, False)
    save("engine_hot_normal", normal, False)
    plates = deck()
    save("engine_deck_color", np.clip(plates.color, 0.002, 1), True)
    save("engine_deck_orm", plates.packed(), False)
    save("engine_deck_normal", plates.normal() * 0.5 + 0.5, False)
    save("engine_soot_color", soot(), True)
    paint = duct()
    save("engine_duct_color", paint.color, True)


if __name__ == "__main__":
    main()
