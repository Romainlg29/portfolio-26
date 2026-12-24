"""The airframe's paint, written with numpy: `python -m jet.airframe.textures`.

A matt absorbent coating shows by how it breaks up a light: so most of the
work is in the roughness and in the normal map, and the colour stays quiet.
Arrays here have V = 0 in their first row; pictures are flipped when saved.
"""

import itertools
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

from .. import shape
from . import atlas, panels

SIZE = atlas.SIZE
FOLDER = Path(__file__).resolve().parents[2] / "textures"
NAMES = ("airframe_base_color.png", "airframe_normal.png", "airframe_orm.png")
SHARP = 2
# A tile for the app to lay over the atlas close up, and its size
DETAIL_NAME, DETAIL_METERS = "airframe_detail_normal.png", 0.40

# Metres
GROOVE_WIDTH, GROOVE_DEPTH = 0.0075, 0.0016
TAPE_HEIGHT = 0.00025
FASTENER_RADIUS, FASTENER_DEPTH = 0.0046, 0.0005


class Noise:
    """Smooth random fields over the atlas, about 0 with a spread near 1."""

    def __init__(self, seed):
        self.random = np.random.default_rng(seed)
        self.metres = atlas.metres_across()

    def field(self, across, along=None):
        """Blobs this many metres across the jet, and along it."""
        along = along or across
        cells = [min(max(int(self.metres / scale), 2), SIZE) for scale in (along, across)]
        grid = self.random.normal(0, 1, cells).astype(np.float32)
        if cells == [SIZE, SIZE]:
            return grid
        made = Image.fromarray(grid).resize((SIZE, SIZE), Image.BICUBIC)
        made = np.asarray(made)
        return made / made.std()

    def cloudy(self, across, octaves=4, along=None):
        total = np.zeros((SIZE, SIZE), np.float32)
        for octave in range(octaves):
            total += self.field(across / 2**octave, along and along / 2**octave) * 0.55**octave
        return total / total.std()


class Drawing:
    """Lines and shapes given in planform metres, drawn into the atlas."""

    def __init__(self, sharp=SHARP):
        self.sharp = sharp
        self.scale = SIZE * sharp
        self.image = Image.new("L", (self.scale, self.scale), 0)
        self.pen = ImageDraw.Draw(self.image)
        self.per_metre = SIZE * sharp / atlas.metres_across()

    def _places(self, points, upper):
        return atlas.uv(points[:, 0], points[:, 1], upper) * self.scale - 0.5

    def line(self, points, upper, width, value=255, closed=False):
        points = _dense(np.vstack([points, points[:1]]) if closed else points)
        places = [tuple(p) for p in self._places(points, upper)]
        self.pen.line(places, fill=value, width=max(round(width * self.per_metre), 1), joint="curve")

    def dots(self, points, upper, radius, value=255):
        r = radius * self.per_metre
        for x, y in self._places(points, upper):
            self.pen.ellipse((x - r, y - r, x + r, y + r), fill=value)

    def fill(self, points, upper, value=255):
        self.pen.polygon([tuple(p) for p in self._places(_dense(np.vstack([points, points[:1]])), upper)], fill=value)

    def array(self, blur=0.0):
        image = self.image.resize((SIZE, SIZE), Image.BOX) if self.sharp > 1 else self.image
        if blur:
            image = image.filter(ImageFilter.GaussianBlur(blur))
        return np.asarray(image, np.float32) / 255


def _dense(points, step=0.05):
    out = [points[:1]]
    for a, b in itertools.pairwise(points):
        count = max(int(np.linalg.norm(b - a) / step), 1)
        out.append(a + (b - a) * np.linspace(0, 1, count + 1)[1:, None])
    return np.vstack(out)


def _fastener_rows(joint, offset=0.017):
    points = _dense(joint.points, joint.pitch)
    along = np.gradient(points, axis=0)
    along /= np.maximum(np.linalg.norm(along, axis=1), 1e-9)[:, None]
    normal = np.stack([-along[:, 1], along[:, 0]], 1)
    for side in (1, -1) if joint.both_sides else (1,):
        yield points + normal * offset * side


def _skin_joints(upper):
    for joint in panels.upper_joints() if upper else panels.lower_joints():
        yield joint
        yield panels.Joint(panels.mirrored(joint.points), joint.tape, joint.pitch, joint.both_sides, joint.groove)


def _draw():
    """Every drawn layer, 0 to 1."""
    grooves, tape, dots = Drawing(), Drawing(1), Drawing()
    patches, marks, streaks = Drawing(1), Drawing(), Drawing(1)
    random = np.random.default_rng(5)
    for upper in (True, False):
        for joint in _skin_joints(upper):
            if joint.groove:
                grooves.line(joint.points, upper, GROOVE_WIDTH)
            if joint.tape:
                tape.line(joint.points, upper, joint.tape)
            if joint.pitch:
                for row in _fastener_rows(joint, 0.017 + 0.3 * joint.tape):
                    dots.dots(row, upper, FASTENER_RADIUS)
        for hatch in panels.hatches(upper):
            grooves.line(hatch, upper, GROOVE_WIDTH * 0.8, 200, closed=True)
            middle = hatch.mean(0)
            dots.dots(_dense(np.vstack([hatch, hatch[:1]]) * 0.86 + middle * 0.14, 0.04), upper, FASTENER_RADIUS * 0.9)
            _bleed(streaks, middle - (0, np.ptp(hatch[:, 1]) / 2), upper, random, 0.5)
        for outline, amount in panels.repaired(upper):
            patches.fill(outline, upper, int(128 + 127 * amount))
        for x, y, length, rows in panels.stencils(upper):
            _stencil(marks, x, y, length, rows, upper, random)
        for _ in range(70):
            x, y = random.uniform(-1.9, 1.9), random.uniform(-6.0, 6.5)
            if shape.inside_outline(np.abs(x) + 0.1, y):
                _bleed(streaks, (x, y), upper, random, 0.35)
    # Untouched skin is 0 in the picture and half way in what it stands for
    patch = patches.array(1.2)
    return {
        "groove": grooves.array(),
        "tape": tape.array(0.6),
        "dots": dots.array(),
        "patch": np.where(patch > 0, patch * 2 - 1, 0) * (patch > 0),
        "marks": marks.array(),
        "streaks": streaks.array(2.2),
    }


def _bleed(streaks, start, upper, random, strength):
    """What seeps from a joint and is blown aft."""
    x, y = start
    for _ in range(random.integers(1, 4)):
        length = random.uniform(0.15, 0.9)
        x0 = x + random.normal(0, 0.03)
        steps = np.linspace(0, 1, 6)
        points = np.stack([x0 + np.cumsum(random.normal(0, 0.004, 6)), y - steps * length], 1)
        for k in range(5):
            value = int(255 * strength * (1 - k / 5) * random.uniform(0.5, 1))
            streaks.line(points[k : k + 2], upper, 0.010 + 0.012 * k / 5, value)


def _stencil(marks, x, y, length, rows, upper, random):
    """Rows of unreadable ticks the size of lettering."""
    for row in range(rows):
        at = 0.0
        while at < length * (1 if row == 0 else random.uniform(0.5, 0.95)):
            width = random.uniform(0.004, 0.011)
            ticks = np.array([(x + at, y - row * 0.022), (x + at + width, y - row * 0.022)])
            marks.line(ticks, upper, 0.009, 150)
            at += width + random.choice([0.004, 0.004, 0.012])


def _wear(x, y, upper, noise):
    """Where crews walk, climb and lean, and what the air polishes: 0 to 1."""
    edge = np.minimum(
        np.where(np.abs(x) > 2.4, shape.leading_edge_distance(x, y), 9),
        np.where(y > 4.5, 3 * (shape.edge_x(y) - np.abs(x)), 9),
    )
    leading = np.exp(-np.maximum(edge, 0) / 0.16)
    walk = np.exp(-(((np.abs(x) - 1.95) / 0.42) ** 2)) * _between(y, -4.6, 1.6)
    sill = np.exp(-(((np.abs(x) - 0.78) / 0.20) ** 2)) * _between(y, 2.4, 5.6)
    hands = np.where(upper, np.maximum(walk, sill), 0.0)
    flank = np.exp(-(((np.abs(x) - 0.92) / 0.18) ** 2)) * _between(y, 4.8, 7.2)
    hands = np.where(upper, hands, 0.8 * flank)
    scuffs = np.clip(noise.cloudy(0.22, 4) * 0.45 + 0.45, 0, 1)
    return leading * (0.65 + 0.35 * np.clip(noise.cloudy(0.3, 3), -1, 1)), hands * scuffs


def _between(value, low, high, soft=0.5):
    return np.clip((value - low) / soft, 0, 1) * np.clip((high - value) / soft, 0, 1)


def _places():
    """Planform metres for every texel, and which skin it is on."""
    x_up, y_up, on_up = atlas.planform(True)
    x_low, y_low, _ = atlas.planform(False)
    return np.where(on_up, x_up, x_low), np.where(on_up, y_up, y_low), on_up


def make():
    """The base colour, normal and ORM maps, as arrays from 0 to 1."""
    noise = Noise(11)
    drawn = _draw()
    x, y, upper = _places()
    leading, hands = _wear(x, y, upper, noise)
    soot = np.where(upper, np.clip((-5.4 - y) / 1.6, 0, 1) * np.clip((1.75 - np.abs(x)) / 0.4, 0, 1), 0)
    flow = noise.cloudy(0.05, 3, along=0.9)
    broad, middle, grain = noise.cloudy(1.6, 3), noise.cloudy(0.28, 4), noise.cloudy(0.016, 2)
    speckle = noise.field(0.006)
    height = _height(drawn, noise, y)
    return (
        _base_color(drawn, leading, hands, soot, (broad, middle, flow, grain, speckle)),
        _normals(height),
        _orm(drawn, leading, hands, soot, (broad, middle, flow, grain, speckle)),
    )


def _height(drawn, noise, y):
    """The skin's own relief, metres."""
    waves = noise.cloudy(0.55, 2) * 0.00034 + noise.cloudy(0.16, 2) * 0.00005
    # The frames the skin is fastened to print through it
    frames = np.exp(-((np.mod(y, 0.52) - 0.26) ** 2) / 0.035**2) * -0.00014
    relief = waves + frames
    relief += drawn["tape"] * TAPE_HEIGHT - drawn["groove"] * GROOVE_DEPTH
    relief -= drawn["dots"] * FASTENER_DEPTH * (1 - 0.6 * drawn["tape"])
    return relief + noise.field(0.012) * 0.000010 + noise.field(0.006) * 0.000008


def _normals(height):
    pixel = atlas.metres_across() / SIZE
    du = (np.roll(height, -1, 1) - np.roll(height, 1, 1)) / (2 * pixel)
    dv = (np.roll(height, -1, 0) - np.roll(height, 1, 0)) / (2 * pixel)
    normal = np.stack([-du, -dv, np.ones_like(du)], -1)
    return normal / np.linalg.norm(normal, axis=-1, keepdims=True) * 0.5 + 0.5


def _base_color(drawn, leading, hands, soot, fields):
    broad, middle, flow, grain, speckle = fields
    shade = 1 + 0.035 * broad + 0.014 * middle + 0.018 * flow + 0.03 * grain + 0.02 * speckle
    shade += 0.12 * drawn["patch"] + 0.18 * drawn["tape"] + 0.10 * leading + 0.035 * hands
    chips = (leading > 0.75) & (middle + 0.6 * grain > 2.9)
    shade = np.where(chips, shade + 0.35, shade)
    shade *= 1 - 0.45 * drawn["streaks"]
    shade *= 1 - 0.72 * drawn["groove"]
    shade *= 1 - 0.34 * drawn["dots"]
    shade *= 1 - 0.40 * soot * (0.8 + 0.2 * np.clip(flow, -1, 1))
    shade = shade[..., None] * np.array([0.055, 0.057, 0.062], np.float32)
    shade += drawn["marks"][..., None] * np.array([0.075, 0.078, 0.080], np.float32)
    # Handled paint browns a little, fresh paint is bluer
    warm = (0.012 * middle + 0.07 * hands - 0.08 * drawn["patch"])[..., None]
    shade *= 1 + warm * np.array([1.0, 0.2, -0.8], np.float32)
    return _to_srgb(np.clip(shade, 0, 1))


def _orm(drawn, leading, hands, soot, fields):
    broad, middle, flow, grain, speckle = fields
    rough = 0.50 + 0.012 * broad + 0.006 * middle + 0.013 * flow + 0.022 * grain + 0.012 * speckle
    rough += 0.045 * drawn["patch"] - 0.10 * drawn["tape"] - 0.08 * leading - 0.035 * hands
    rough -= 0.12 * drawn["streaks"]
    rough += 0.25 * drawn["groove"] + 0.10 * drawn["dots"] + 0.16 * soot - 0.08 * drawn["marks"]
    occlusion = 1 - 0.55 * drawn["groove"] - 0.2 * drawn["dots"]
    return np.stack([occlusion, np.clip(rough, 0.24, 0.92), np.zeros_like(rough)], -1)


def _to_srgb(linear):
    return np.where(linear <= 0.0031308, linear * 12.92, 1.055 * linear ** (1 / 2.4) - 0.055)


def detail_normal(size=1024):
    """The coating's own grain, `DETAIL_METERS` across, which tiles: the atlas
    is too coarse to hold it. Sprayed orange peel, with a finer tooth on it."""
    random = np.random.default_rng(21)
    across = np.fft.fftfreq(size, DETAIL_METERS / size)
    waves = np.hypot(across[:, None], across[None])
    height = np.zeros((size, size))
    # Wavelength, spread, height: metres
    for length, spread, tall in ((0.0075, 0.45, 0.000022), (0.0024, 0.5, 0.0000055), (0.045, 0.5, 0.00004)):
        with np.errstate(divide="ignore"):
            band = np.exp(-((np.log(np.maximum(waves, 1e-9) * length) / spread) ** 2))
        field = np.fft.ifft2(np.fft.fft2(random.normal(0, 1, (size, size))) * band).real
        height += field / field.std() * tall
    pixel = DETAIL_METERS / size
    du = (np.roll(height, -1, 1) - np.roll(height, 1, 1)) / (2 * pixel)
    dv = (np.roll(height, -1, 0) - np.roll(height, 1, 0)) / (2 * pixel)
    normal = np.stack([-du, -dv, np.ones_like(du)], -1)
    return normal / np.linalg.norm(normal, axis=-1, keepdims=True) * 0.5 + 0.5


def write(folder=FOLDER):
    """Make the three maps and save them as pictures."""
    folder.mkdir(parents=True, exist_ok=True)
    # Half a level of dither keeps slow gradients from banding
    dither = np.random.default_rng(3).uniform(-0.5, 0.5, (SIZE, SIZE, 1)).astype(np.float32)
    for name, array in zip(NAMES, make()):
        pixels = np.clip(array[::-1] * 255 + 0.5 + dither, 0, 255).astype(np.uint8)
        Image.fromarray(pixels).save(folder / name, compress_level=6)
    fine = np.clip(detail_normal()[::-1] * 255 + 0.5, 0, 255).astype(np.uint8)
    Image.fromarray(fine).save(folder / DETAIL_NAME)


def attach():
    """Hang the maps on `Airframe_RAM_Grey`, making them when they are missing."""
    import bpy

    from .. import rig

    if not all((FOLDER / name).exists() for name in NAMES):
        write()
    material = rig.material("Airframe_RAM_Grey")
    tree = material.node_tree
    if tree.nodes.get("Airframe Normal"):
        return material
    shader = tree.nodes["Principled BSDF"]
    base, normal, orm = (bpy.data.images.load(str(FOLDER / name), check_existing=True) for name in NAMES)
    normal.colorspace_settings.name = orm.colorspace_settings.name = "Non-Color"
    made = []
    for image in (base, normal, orm):
        node = tree.nodes.new("ShaderNodeTexImage")
        node.image = image
        made.append(node)
    tree.links.new(made[0].outputs["Color"], shader.inputs["Base Color"])
    bend = tree.nodes.new("ShaderNodeNormalMap")
    bend.name = "Airframe Normal"
    tree.links.new(made[1].outputs["Color"], bend.inputs["Color"])
    tree.links.new(bend.outputs["Normal"], shader.inputs["Normal"])
    split = tree.nodes.new("ShaderNodeSeparateColor")
    tree.links.new(made[2].outputs["Color"], split.inputs["Color"])
    tree.links.new(split.outputs["Green"], shader.inputs["Roughness"])
    tree.links.new(split.outputs["Blue"], shader.inputs["Metallic"])
    return material


if __name__ == "__main__":
    write()
