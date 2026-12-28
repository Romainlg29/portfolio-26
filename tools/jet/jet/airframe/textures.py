"""The airframe's paint, written with numpy: `python -m jet.airframe.textures`.

A matt absorbent coating shows by how it breaks up a light: so most of the
work is in the roughness and in the normal map, and the colour stays quiet.
Arrays here have V = 0 in their first row; pictures are flipped when saved.
"""

import itertools
from dataclasses import replace
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter

from .. import openings, shape
from . import atlas, frames, markings, panels, streaks
from .drawing import Drawing, dense
from .noise import Noise

SIZE = atlas.SIZE
FOLDER = Path(__file__).resolve().parents[2] / "textures"
NAMES = ("airframe_base_color.png", "airframe_normal.png", "airframe_orm.png")
# A tile for the app to lay over the atlas close up, and its size
DETAIL_NAME, DETAIL_METERS = "airframe_detail_normal.png", 0.40

# Metres. A line is never thinner than this many texels, or it would break up
GROOVE_WIDTH, GROOVE_DEPTH, FEWEST_TEXELS = 0.0065, 0.0005, 1.5
# What is drawn of a seam the mesh has a gap for, 0 to 255: far levels have none
GROOVE_STAIN = 190
# A close-set joint of a new airframe: as thin as holds, and half as dark
FINE_WIDTH, FINE_STAIN = 0.0040, 135
FASTENER_RADIUS, FASTENER_DEPTH = 0.0042, 0.0002
# One seam in so many shows its fasteners: the others are filled over. Beside the
# forebody and the intakes, where one stands next to the jet, every one does
FASTENED, NEAR_Y = 3, 0.5

# Their edges, which the texture runs on over, are rubbed bare by the crews
DOORS = ("Bay", "NoseGear", "NoseGearAft", "MainGear", "MainGearIn")


def _fastener_rows(joint, offset=0.017):
    points = dense(joint.points, joint.pitch)
    along = np.gradient(points, axis=0)
    along /= np.maximum(np.linalg.norm(along, axis=1), 1e-9)[:, None]
    normal = np.stack([-along[:, 1], along[:, 0]], 1)
    for side in (1, -1) if joint.both_sides else (1,):
        yield points + normal * offset * side


def _skin_joints(upper):
    for joint in panels.upper_joints() if upper else panels.lower_joints():
        yield joint
        yield replace(joint, points=panels.mirrored(joint.points))


def _draw():
    """Every drawn layer, 0 to 1."""
    grooves, tape, dots, bright = Drawing(), Drawing(1), Drawing(), Drawing()
    marks, run, rubbed = Drawing(), Drawing(1), Drawing(1)
    rims, slots, aerials = Drawing(), Drawing(), Drawing()
    for side, name in itertools.product((1, -1), DOORS):
        rubbed.line(openings.door_outline(name, side), False, 0.040, closed=True)
    random = np.random.default_rng(5)
    thin = {"fewest": FEWEST_TEXELS}
    for upper in (True, False):
        for index, joint in enumerate(_skin_joints(upper)):
            if joint.groove:
                grooves.line(joint.points, upper, GROOVE_WIDTH, GROOVE_STAIN if joint.is_cut else 255, **thin)
            if joint.tape:
                tape.line(joint.points, upper, joint.tape)
            # Both sides of the jet alike: they come in pairs
            is_near = not upper and joint.points[:, 1].mean() > NEAR_Y
            if joint.pitch and (joint.loose or is_near or index // 2 % FASTENED == 0):
                for row in _fastener_rows(joint, 0.017 + 0.3 * joint.tape):
                    dots.dots(row, upper, FASTENER_RADIUS)
                    worn = row[random.random(len(row)) < 0.10]
                    if len(worn):
                        bright.dots(worn, upper, FASTENER_RADIUS * 0.8)
        for line, side in itertools.product(panels.fine(upper), (1, -1)):
            grooves.line(line * (side, 1), upper, FINE_WIDTH, FINE_STAIN, **thin)
        for outline in markings.aerials(upper):
            aerials.fill(outline, upper)
            grooves.line(outline, upper, FINE_WIDTH, 220, closed=True, **thin)
            middle = outline.mean(0)
            dots.dots(dense(np.vstack([outline, outline[:1]]) * 0.90 + middle * 0.10, 0.055), upper, FASTENER_RADIUS * 0.7)
        for hatch in markings.hatches(upper):
            grooves.line(hatch, upper, GROOVE_WIDTH * 0.8, 220, closed=True, **thin)
            middle = hatch.mean(0)
            streaks.bleed(run, middle - (0, np.ptp(hatch[:, 1]) / 2), upper, random, 0.8)
        _draw_screws(rims, slots, upper, random)
        markings.draw_stencils(marks, upper, random)
        for place in streaks.leaking(upper, random):
            streaks.bleed(run, place, upper, random, 0.6)
    _draw_vents(grooves, slots)
    _draw_hardpoints(grooves, rims, slots)
    panel, patch = _panels(random)
    return {
        "groove": grooves.array(),
        # Soft at its edges: a hard one reads as a tube laid on the skin
        "tape": tape.array(3.5),
        "dots": dots.array(),
        "bright": bright.array(),
        "rims": rims.array(),
        "slots": slots.array(),
        "patch": patch,
        "aerials": aerials.array(),
        "marks": marks.array(),
        "streaks": run.array(2.2),
        "panel": panel,
        "rubbed": rubbed.array(2.0),
    }


def _draw_screws(rims, slots, upper, random):
    for row, side in itertools.product(frames.screw_rows(upper), (1, -1)):
        for point in row * (side, 1):
            rims.dots(point[None], upper, frames.HEAD_RADIUS, int(random.uniform(110, 255)))
            slots.dots(point[None], upper, frames.SLOT_RADIUS)


def _draw_vents(grooves, slots):
    outline, openings_ = frames.vent()
    for side in (1, -1):
        grooves.line(outline * (side, 1), False, GROOVE_WIDTH, closed=True, fewest=FEWEST_TEXELS)
        for each in openings_:
            slots.fill(each * (side, 1), False)


def _draw_hardpoints(grooves, rims, slots):
    for outline, screws, plugs in markings.hardpoint_plates():
        grooves.line(outline, False, GROOVE_WIDTH, closed=True, fewest=FEWEST_TEXELS)
        rims.dots(screws, False, frames.HEAD_RADIUS, 150)
        slots.dots(screws, False, frames.SLOT_RADIUS)
        for plug in plugs:
            grooves.line(plug, False, GROOVE_WIDTH, closed=True, fewest=FEWEST_TEXELS)


def _panels(random):
    """For every panel between the seams a shade of its own, and how much of its
    coating is renewed: both -1 to 1."""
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
    # Well off the middle either way: two alike side by side would be one panel
    shades = random.choice([-1, 1], len(size)) * random.uniform(0.35, 1, len(size)) * np.clip(size, 0.3, 1)
    shades = shades.astype(np.float32)
    # The walls themselves, the first label, take a neighbour's under the seam
    for _ in range(3):
        for axis, step in itertools.product((0, 1), (1, -1)):
            label = np.where(label == 0, np.roll(label, step, axis), label)
    renewed = np.zeros(len(shades), np.float32)
    for upper in (True, False):
        for place, amount in panels.repaired(upper):
            column, row = (atlas.uv(*place, upper) * SIZE).astype(int)
            renewed[label[row, column]] = amount
    return _per_panel(shades, label), _per_panel(renewed, label)


def _per_panel(values, label):
    levels = Image.fromarray(np.round(127.5 + 127.5 * values[label]).astype(np.uint8))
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
    # On top a strip light doubles every step of tone
    for name in ("panel", "patch"):
        drawn[name] = drawn[name] * np.where(upper, 0.75, 1)
    soot = np.where(upper, _soot(x, y), 0)
    # Wiped and blown along the body, then slow drifts, then the spray's grain
    fields = [noise.cloudy(1.6, 2), noise.cloudy(0.045, 2, along=0.9), noise.field(0.011), noise.grain()]
    # Those streaks would run down the tail deck as scratches
    fields[1] = fields[1] * np.where(upper & (y < shape.NACELLE_END_Y), 0.15, 1)
    height = _height(drawn, noise, y)
    return (
        _base_color(drawn, leading, hands, soot, upper & (shape.canopy_z(x, y) > -9), fields),
        _normals(height, y),
        _orm(drawn, leading, hands, soot, fields),
    )


# How much darker the deck is beside a nozzle, how far out that reaches from
# the nozzle's outer skin, and where along its axis the nozzle ends
SOOT_SHARE, SOOT_REACH, SOOT_FROM, NOZZLE_AFT_Y = 0.58, 1.25, 0.36, -7.15


def _soot(x, y):
    """Carbon round each nozzle, laid evenly: 1 beside it, 0 past its reach."""
    aft = np.maximum(NOZZLE_AFT_Y - y, 0)
    away = np.hypot(np.abs(x) - shape.NACELLE_X, aft) - SOOT_FROM
    share = np.clip(1 - away / SOOT_REACH, 0, 1)
    # The nacelle's own skin ahead of the nozzle stays clean
    behind = np.clip((shape.NACELLE_END_Y + 0.05 - y) / 0.10, 0, 1)
    return share * share * (3 - 2 * share) * behind


def _height(drawn, noise, y):
    """The skin's own relief, metres."""
    relief = noise.cloudy(0.55, 2) * 0.00026 - drawn["groove"] * GROOVE_DEPTH
    # The frames the skin is fastened to print through it
    relief -= np.exp(-((np.mod(y, 0.52) - 0.26) ** 2) / 0.035**2) * 0.00010
    relief -= drawn["dots"] * FASTENER_DEPTH + drawn["slots"] * 2 * frames.HEAD_HEIGHT
    relief += drawn["rims"] * frames.HEAD_HEIGHT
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
    shade = 1 + 0.075 * drawn["panel"] + 0.03 * broad + 0.032 * flow + 0.012 * peel + 0.012 * grain
    # An antenna's cover lets through what the rest of the coating soaks up
    shade -= 0.17 * drawn["aerials"]
    shade += 0.10 * drawn["patch"] + 0.07 * drawn["tape"] + 0.10 * leading + 0.035 * hands
    shade += 0.90 * drawn["rubbed"] * np.clip(0.35 + 0.5 * flow, 0, 1)
    shade *= 1 - 0.35 * drawn["streaks"]
    # A seam is a gap: next to no light comes back out of it
    shade *= 1 - 0.88 * drawn["groove"]
    shade *= 1 - 0.40 * drawn["dots"]
    # Tools have rubbed the big heads' rims down to a paler coat
    shade += 2.4 * drawn["rims"]
    shade *= 1 - 0.80 * drawn["slots"]
    shade += 1.6 * drawn["bright"]
    shade *= 1 - SOOT_SHARE * soot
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
    rough = 0.41 + 0.065 * drawn["panel"] + 0.012 * broad + 0.011 * flow + 0.003 * (peel + grain)
    rough += 0.07 * drawn["aerials"]
    rough += 0.030 * drawn["patch"] + 0.05 * drawn["tape"] - 0.06 * leading - 0.03 * hands
    rough -= 0.08 * drawn["streaks"]
    rough += 0.40 * drawn["groove"] + 0.10 * drawn["dots"] - 0.2 * drawn["bright"]
    rough += 0.35 * drawn["slots"] - 0.10 * drawn["rims"]
    rough += 0.32 * soot - 0.05 * drawn["marks"]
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
