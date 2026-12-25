"""Every material, made from the painted textures."""

import bpy
import numpy
from PIL import Image

from . import noise, palette

FLOOR_TILE_METERS = 7.0
# The waves are painted steep and read gently: 8 bits would leave steps in a mirror
FLOOR_WAVE_SCALE = 0.2
FLOOR_COLOR = (0.017, 0.0175, 0.019)
STRIP_COLOR = (0.86, 0.94, 1.0)
STRIP_RADIANCE = 34.0
DAYLIGHT_COLOR = (0.90, 0.95, 1.0)
DAYLIGHT_RADIANCE = 26.0
WORK_LAMP_RADIANCE = 30.0
OVERHEAD_RADIANCE = 34.0
# Light come round the visitor from the room behind: it shows the monitors' cases
FILL_RADIANCE = 0.40
SCREEN_RADIANCE = 0.35
KEY_GLOW_RADIANCE = 0.10


def _to_srgb(linear):
    linear = numpy.clip(linear, 0, 1)
    return numpy.where(linear <= 0.0031308, linear * 12.92, 1.055 * linear ** (1 / 2.4) - 0.055)


def save_image(path, values, is_color=False):
    """Write rows given from the bottom up as an 8 bit image."""
    if is_color:
        values = _to_srgb(values)
    Image.fromarray((numpy.clip(values, 0, 1)[::-1] * 255 + 0.5).astype(numpy.uint8)).save(path)


def _normal_map(height, strength):
    slope_x = (numpy.roll(height, -1, 1) - numpy.roll(height, 1, 1)) * strength
    slope_y = (numpy.roll(height, -1, 0) - numpy.roll(height, 1, 0)) * strength
    normal = numpy.dstack([-slope_x, -slope_y, numpy.ones_like(height)])
    normal /= numpy.linalg.norm(normal, axis=2, keepdims=True)
    return normal * 0.5 + 0.5


def _paint_floor(directory, pixels=1024):
    """Polished concrete: slow waves that stretch a reflection, worn dull patches."""
    waves = noise.tileable(pixels, 1, power=2.1)
    trowel = noise.tileable(pixels, 2, power=1.3, stretch=(1, 3))
    patches = noise.tileable(pixels, 3, power=1.7)
    fine = noise.tileable(pixels, 4, power=0.7)
    marks = noise.scratches(pixels, 5, 60)
    rough = 0.165 + 0.026 * patches + 0.018 * trowel + 0.010 * fine + 0.08 * marks
    surface = numpy.dstack([numpy.ones_like(rough), numpy.clip(rough, 0.07, 0.6), rough * 0])
    save_image(directory / "floor_orm.png", surface)
    height = waves * 0.9 + trowel * 0.16 + fine * 0.012
    save_image(directory / "floor_normal.png", _normal_map(height, 0.23 / FLOOR_WAVE_SCALE))


def _paint_armour(directory, pixels=256):
    """Spiral steel tape under rubber: repeats along a cable's length and around it."""
    along = numpy.linspace(0, 1, pixels, endpoint=False)[None, :]
    around = numpy.linspace(0, 1, pixels, endpoint=False)[:, None]
    turn = (along * 6 + around) % 1
    ridge = numpy.sin(numpy.pi * turn) ** 0.45
    grain = noise.tileable(pixels, 9, power=0.8)
    save_image(directory / "armour_normal.png", _normal_map(ridge, 2.4))
    shade = (0.35 + 0.65 * ridge) * (1 + 0.12 * grain)
    color = numpy.array((0.026, 0.027, 0.030))[None, None] * shade[..., None]
    save_image(directory / "armour_color.png", color, is_color=True)
    rough = numpy.clip(0.60 - 0.22 * ridge + 0.05 * grain, 0.2, 1)
    save_image(directory / "armour_orm.png", numpy.dstack([0.5 + ridge / 2, rough, rough * 0]))


def paint_textures(directory):
    directory.mkdir(parents=True, exist_ok=True)
    color, surface = palette.paint()
    save_image(directory / "palette_color.png", color, is_color=True)
    save_image(directory / "palette_orm.png", surface)
    _paint_floor(directory)
    _paint_armour(directory)


def shader_of(material):
    return material.node_tree.nodes["Principled BSDF"]


def flat(name, color=(0, 0, 0), roughness=0.5, emission=None, strength=1.0):
    """A material of one colour, glowing if it has an emission."""
    made = bpy.data.materials.new(name)
    made.use_nodes = True
    shader = shader_of(made)
    shader.inputs["Base Color"].default_value = (*color, 1)
    shader.inputs["Roughness"].default_value = roughness
    if emission:
        shader.inputs["Emission Color"].default_value = (*emission, 1)
        shader.inputs["Emission Strength"].default_value = strength
    return made


def image_node(material, path, is_color, name=None):
    tree = material.node_tree
    node = tree.nodes.new("ShaderNodeTexImage")
    node.image = bpy.data.images.load(str(path), check_existing=True)
    node.image.colorspace_settings.name = "sRGB" if is_color else "Non-Color"
    if name:
        node.name = name
    return node


def _link_surface(material, path):
    tree = material.node_tree
    split = tree.nodes.new("ShaderNodeSeparateColor")
    tree.links.new(image_node(material, path, False).outputs["Color"], split.inputs[0])
    tree.links.new(split.outputs["Green"], shader_of(material).inputs["Roughness"])
    tree.links.new(split.outputs["Blue"], shader_of(material).inputs["Metallic"])


def _link_normal(material, path, strength):
    tree = material.node_tree
    bend = tree.nodes.new("ShaderNodeNormalMap")
    bend.uv_map = "UVMap"
    bend.inputs["Strength"].default_value = strength
    tree.links.new(image_node(material, path, False).outputs["Color"], bend.inputs["Color"])
    tree.links.new(bend.outputs["Normal"], shader_of(material).inputs["Normal"])


def textured(name, directory, stem, color=None, normal_strength=1.0):
    """A material from `<stem>_color`, `<stem>_orm` and `<stem>_normal`."""
    made = flat(name, color or (1, 1, 1))
    tree = made.node_tree
    if color is None:
        paint = image_node(made, directory / f"{stem}_color.png", True)
        tree.links.new(paint.outputs["Color"], shader_of(made).inputs["Base Color"])
    _link_surface(made, directory / f"{stem}_orm.png")
    if normal_strength:
        _link_normal(made, directory / f"{stem}_normal.png", normal_strength)
    return made


def with_alpha(name, path, color, strength):
    """A glow whose shape is its texture's alpha, for haze. Lit by nothing."""
    made = flat(name, emission=color, strength=strength, roughness=1.0)
    paint = image_node(made, path, True)
    made.node_tree.links.new(paint.outputs["Alpha"], shader_of(made).inputs["Alpha"])
    shader_of(made).inputs["Specular IOR Level"].default_value = 0
    made.surface_render_method = "BLENDED"
    made.use_backface_culling = False
    return made


def make(directory):
    """Every material by the name the parts use, for each of the three files."""
    lamps = {
        "Strip_Light": flat("Strip_Light", emission=STRIP_COLOR, strength=STRIP_RADIANCE),
        "Daylight": flat("Daylight", emission=DAYLIGHT_COLOR, strength=DAYLIGHT_RADIANCE),
        "Work_Lamp": flat("Work_Lamp", emission=(1.0, 0.93, 0.82), strength=WORK_LAMP_RADIANCE),
        "Overhead_Light": flat("Overhead_Light", emission=STRIP_COLOR, strength=OVERHEAD_RADIANCE),
        "Indicator": flat("Indicator", emission=(0.75, 0.9, 1.0), strength=6.0),
        "Tunnel_Lamp": flat("Tunnel_Lamp", emission=(1.0, 0.62, 0.30), strength=1.6),
        "Tunnel_Liner": flat("Tunnel_Liner", (0.085, 0.080, 0.076), 0.55),
        "Tunnel_Frame": textured("Tunnel_Frame", directory, "palette", normal_strength=0),
        "Desk_Light": flat("Desk_Light", emission=(0.72, 0.88, 1.0), strength=5.0),
        "Key_Glow": flat("Key_Glow", emission=(0.60, 0.80, 1.0), strength=KEY_GLOW_RADIANCE),
        "Screen": flat("Screen", (0.004, 0.004, 0.005), 0.16),
        "Haze_Strips": with_alpha("Haze_Strips", directory / "haze_strips.png", STRIP_COLOR, 0.085),
        "Haze_Mist": with_alpha("Haze_Mist", directory / "haze_mist.png", STRIP_COLOR, 0.034),
        "Haze_Daylight": with_alpha("Haze_Daylight", directory / "haze_daylight.png", DAYLIGHT_COLOR, 0.42),
        "Key_Cap": _key_cap(directory),
        "Cable_Armour": textured("Cable_Armour", directory, "armour"),
        "Floor": textured("Floor", directory, "floor", FLOOR_COLOR, FLOOR_WAVE_SCALE),
    }
    return {
        owner: {**lamps, "Palette": textured(f"{owner}_Palette", directory, "palette", normal_strength=0)}
        for owner in ("Hangar", "Desk", "Cable")
    }


def _key_cap(directory):
    made = flat("Key_Cap", (0.012, 0.0125, 0.014), 0.50, emission=(1, 1, 1), strength=1.0)
    paint = image_node(made, directory / "legends_qwerty.png", True, "Legends")
    made.node_tree.links.new(paint.outputs["Color"], shader_of(made).inputs["Emission Color"])
    return made
