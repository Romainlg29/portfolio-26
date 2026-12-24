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

# Metres. A line is never thinner than this many texels, or it would break up
GROOVE_WIDTH, GROOVE_DEPTH, FEWEST_TEXELS = 0.0055, 0.0005, 1.35
FASTENER_RADIUS, FASTENER_DEPTH = 0.0042, 0.0002
# One seam in so many shows its fasteners: the others are filled over
FASTENED = 3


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
        points = _dense(np.vstack([points, points[:1]]) if closed else points)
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
    grooves, tape, dots, bright = Drawing(), Drawing(1), Drawing(), Drawing()
    patches, marks, streaks = Drawing(1), Drawing(), Drawing(1)
    random = np.random.default_rng(5)
    thin = {"fewest": FEWEST_TEXELS}
    for upper in (True, False):
        for index, joint in enumerate(_skin_joints(upper)):
            if joint.groove:
                grooves.line(joint.points, upper, GROOVE_WIDTH, **thin)
            if joint.tape:
                tape.line(joint.points, upper, joint.tape)
            # Both sides of the jet alike: they come in pairs
            if joint.pitch and (joint.loose or index // 2 % FASTENED == 0):
                for row in _fastener_rows(joint, 0.017 + 0.3 * joint.tape):
                    dots.dots(row, upper, FASTENER_RADIUS)
                    worn = row[random.random(len(row)) < 0.10]
                    if len(worn):
                        bright.dots(worn, upper, FASTENER_RADIUS * 0.8)
        for hatch in panels.hatches(upper):
            grooves.line(hatch, upper, GROOVE_WIDTH * 0.8, 220, closed=True, **thin)
            middle = hatch.mean(0)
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
        # Soft at its edges: a hard one reads as a tube laid on the skin
        "tape": tape.array(3.5),
        "dots": dots.array(),
        "bright": bright.array(),
        "patch": np.where(patch > 0, patch * 2 - 1, 0) * (patch > 0),
        "marks": marks.array(),
        "streaks": streaks.array(2.2),
        "panel": _panels(random),
    }


def _panels(random):
    """A shade of its own for every panel between the seams: -1 to 1."""
    walls = Drawing(1)
    for upper in (True, False):
        for joint in _skin_joints(upper):
            if joint.groove:
                walls.line(joint.points, upper, 0, fewest=2)
        # The seams end on the centre line too, but the skin runs on across it
        for cut in (each for each in panels.cuts(upper) if np.abs(each[:, 0]).max() > 0):
            walls.line(cut, upper, 0, fewest=2)
            walls.line(panels.mirrored(cut), upper, 0, fewest=2)
    label = _labelled(np.asarray(walls.image) > 0)
    _, label = np.unique(label, return_inverse=True)
    label = label.reshape(SIZE, SIZE)
    # A small hatch keeps near its neighbours, or it would stand out as a patch
    size = np.bincount(label.ravel()) / 90_000
    shades = (random.uniform(-1, 1, len(size)) * np.clip(size, 0.3, 1)).astype(np.float32)
    # The walls themselves, the first label, take a neighbour's under the seam
    for _ in range(3):
        for axis, step in itertools.product((0, 1), (1, -1)):
            label = np.where(label == 0, np.roll(label, step, axis), label)
    levels = Image.fromarray(np.round(127.5 + 127.5 * shades[label]).astype(np.uint8))
    return np.asarray(levels.filter(ImageFilter.BoxBlur(1)), np.float32) / 127.5 - 1


def _labelled(walls, sweeps=60):
    """A number for every region the walls enclose, 0 for the walls: numbers
    spread along rows and columns until none changes."""
    label = np.where(walls, 0, np.arange(1, walls.size + 1).reshape(walls.shape))
    for _ in range(sweeps):
        before = label
        label = _spread(_spread(label).T).T
        if (label == before).all():
            break
    return label


def _spread(label):
    """The largest number of each unbroken run in a row, all along it."""
    flat, edge = label.ravel(), np.zeros(label.shape, bool)
    edge[:, 0] = True
    edge[:, 1:] = (label[:, 1:] == 0) != (label[:, :-1] == 0)
    starts = np.flatnonzero(edge.ravel())
    most = np.maximum.reduceat(flat, starts)
    return np.repeat(most, np.diff(np.append(starts, flat.size))).reshape(label.shape)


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
    sill = np.exp(-(((np.abs(x) - 0.86) / 0.18) ** 2)) * _between(y, 2.4, 5.6)
    hands = np.where(upper, np.maximum(walk, sill), 0.0)
    flank = np.exp(-(((np.abs(x) - 0.92) / 0.18) ** 2)) * _between(y, 4.8, 7.2)
    hands = np.where(upper, hands, 0.8 * flank)
    scuffs = np.clip(noise.cloudy(0.30, 2, along=0.6) * 0.45 + 0.45, 0, 1)
    return leading * (0.65 + 0.35 * np.clip(noise.cloudy(0.3, 2, along=0.9), -1, 1)), hands * scuffs


def _between(value, low, high, soft=0.5):
    return np.clip((value - low) / soft, 0, 1) * np.clip((high - value) / soft, 0, 1)


def _places():
    """Planform metres for every texel, its place unrolled, and which skin it is on."""
    upper, lower = atlas.planform(True), atlas.planform(False)
    on = upper[3]
    x, y, length = (np.where(on, one, other) for one, other in zip(upper[:3], lower[:3]))
    # The two skins are far apart in the noise, as they are on the jet
    return x, y, np.where(on, length, length + 20), on


def make():
    """The base colour, normal and ORM maps, as arrays from 0 to 1."""
    x, y, length, upper = _places()
    noise = Noise(11, length, y)
    drawn = _draw()
    leading, hands = _wear(x, y, upper, noise)
    soot = np.where(upper, np.clip((-5.4 - y) / 1.6, 0, 1) * np.clip((1.75 - np.abs(x)) / 0.4, 0, 1), 0)
    # Wiped and blown along the body, then slow drifts, then the spray's grain
    fields = noise.cloudy(1.6, 2), noise.cloudy(0.045, 2, along=0.9), noise.field(0.011), noise.grain()
    height = _height(drawn, noise, y)
    return (
        _base_color(drawn, leading, hands, soot, upper & (shape.canopy_z(x, y) > -9), fields),
        _normals(height, y),
        _orm(drawn, leading, hands, soot, fields),
    )


def _height(drawn, noise, y):
    """The skin's own relief, metres."""
    relief = noise.cloudy(0.55, 2) * 0.00026 - drawn["groove"] * GROOVE_DEPTH
    # The frames the skin is fastened to print through it
    relief -= np.exp(-((np.mod(y, 0.52) - 0.26) ** 2) / 0.035**2) * 0.00010
    relief -= drawn["dots"] * FASTENER_DEPTH
    # The spray's peel, and only where the atlas is fine enough to hold it
    fine = np.clip(atlas.texels_per_metre(y) / 370 - 0.4, 0, 1)
    return relief + (noise.field(0.011) * 0.000016 + noise.grain() * 0.000003) * fine


def _normals(height, y):
    """The relief's slopes, by each row's own scale."""
    per_metre = atlas.texels_per_metre(y[:, :1])
    du = (np.roll(height, -1, 1) - np.roll(height, 1, 1)) / 2 * per_metre
    dv = (np.roll(height, -1, 0) - np.roll(height, 1, 0)) / 2 * per_metre
    normal = np.stack([-du, -dv, np.ones_like(du)], -1)
    return normal / np.linalg.norm(normal, axis=-1, keepdims=True) * 0.5 + 0.5


# The canopy's frame is darker than the skin round it
FRAME_SHADE = 0.80


def _base_color(drawn, leading, hands, soot, frame, fields):
    broad, flow, peel, grain = fields
    shade = 1 + 0.06 * drawn["panel"] + 0.03 * broad + 0.032 * flow + 0.012 * peel + 0.012 * grain
    shade += 0.10 * drawn["patch"] + 0.08 * drawn["tape"] + 0.10 * leading + 0.035 * hands
    shade *= 1 - 0.35 * drawn["streaks"]
    # A seam is a gap: next to no light comes back out of it
    shade *= 1 - 0.88 * drawn["groove"]
    shade *= 1 - 0.40 * drawn["dots"]
    shade += 1.6 * drawn["bright"]
    shade *= 1 - 0.40 * soot * (0.8 + 0.2 * np.clip(flow, -1, 1))
    shade *= 1 - (1 - FRAME_SHADE) * frame
    shade = shade[..., None] * np.array([0.044, 0.0455, 0.050], np.float32)
    shade += drawn["marks"][..., None] * np.array([0.075, 0.078, 0.080], np.float32)
    # Handled paint browns a little, fresh paint is bluer
    warm = (0.012 * broad + 0.07 * hands - 0.08 * drawn["patch"])[..., None]
    shade *= 1 + warm * np.array([1.0, 0.2, -0.8], np.float32)
    return _to_srgb(np.clip(shade, 0, 1))


def _orm(drawn, leading, hands, soot, fields):
    """Even within a panel, and each panel its own: a strip light shows any
    mottling in the roughness as clay."""
    broad, flow, peel, grain = fields
    rough = 0.41 + 0.04 * drawn["panel"] + 0.012 * broad + 0.011 * flow + 0.003 * (peel + grain)
    rough += 0.030 * drawn["patch"] - 0.04 * drawn["tape"] - 0.06 * leading - 0.03 * hands
    rough -= 0.06 * drawn["streaks"]
    rough += 0.40 * drawn["groove"] + 0.10 * drawn["dots"] - 0.2 * drawn["bright"]
    rough += 0.16 * soot - 0.05 * drawn["marks"]
    occlusion = 1 - 0.8 * drawn["groove"] - 0.2 * drawn["dots"]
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
