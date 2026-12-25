"""The cockpit's materials: the rig's own, with textures and baked shading.

Colours stay the rig's factors. Textures add what a factor cannot: grain,
weave, legends. Only what the cockpit alone uses is touched.
"""

from pathlib import Path

import bpy
import numpy as np

from .. import rig
from . import occlusion

TEXTURES = Path(__file__).resolve().parents[2] / "textures"
# How much surface one repeat of a tiled texture covers
TILE_METERS = 0.25
ATLASED = {"Panel_Black", "Button_Plastic", "Button_Glow", "Guard_Red"}

# Linear colours where the rig's are too bright under a canopy: what is round a
# pilot is painted and woven to throw no light on the glass
SUBDUED = {
    "Cockpit_Grey": (0.030, 0.0315, 0.034),
    "Cockpit_Interior": (0.017, 0.018, 0.020),
    "Cockpit_Rubber": (0.016, 0.0165, 0.018),
    "Seat_Fabric": (0.018, 0.0195, 0.0165),
    "Seat_Harness": (0.085, 0.076, 0.055),
    "Paint_Yellow": (0.30, 0.21, 0.02),
    "Button_Glow": (0.018, 0.060, 0.032),
    "Screen_Main": (0.0035, 0.0035, 0.0037),
    "Screen_Standby": (0.0035, 0.0035, 0.0037),
}
GLASS = {"Screen_Main": "cockpit_glass_orm.png", "Screen_Standby": "cockpit_glass_small_orm.png"}

# material: the tile it wears, and how deep its relief looks
TILED = {
    "Cockpit_Grey": ("paint", 0.5),
    "Cockpit_Interior": ("paint", 0.55),
    "Cockpit_MetalDark": ("paint", 0.28),
    "Cockpit_Rubber": ("leather", 0.8),
    "Cockpit_NonSlip": ("nonslip", 1.0),
    "Seat_Fabric": ("fabric", 1.0),
    "Seat_Harness": ("webbing", 1.0),
}
# Past the hero's level, materials that differ in little but their colour are
# one: the first of each family, and what the others lack is in vertex colours
FAMILIES = (
    ("Cockpit_Grey", "Cockpit_Interior", "Cockpit_MetalDark", "Hose_Rubber"),
    ("Cockpit_Rubber", "Cockpit_NonSlip"),
    ("Seat_Fabric", "Seat_Harness"),
    ("Panel_Black", "Button_Plastic", "Guard_Red", "Button_Glow"),
    ("Metal_Steel", "Metal_Titanium", "Metal_Chrome"),
    ("Knob_Mark", "Paint_Yellow"),
)
# Between the roughest of the painted parts and the smoothest
FAMILY_ROUGHNESS = {"Cockpit_Grey": 0.62, "Metal_Steel": 0.38}
SHADED = {*TILED, *ATLASED, "Knob_Mark"}
GLOW = {"Panel_Black": 0.35, "Button_Plastic": 0.35, "Button_Glow": 0.55}


def _color(name):
    return np.array(SUBDUED.get(name, rig.MATERIALS[name][0]))


def _family(name):
    return next((family for family in FAMILIES if name in family), (name,))


def merged(name):
    """What stands in for a material when draw calls count, and the tint that
    gives its own colour back."""
    family = _family(name)
    if family[0] in ATLASED:
        # Their colours are in the atlas
        return family[0], np.ones(3)
    return family[0], _color(name) / np.max([_color(each) for each in family], axis=0)


def merged_moving(name, tint):
    """The same for a part that moves by itself, a draw call however small:
    its rubber is painted too."""
    if name != "Cockpit_Rubber":
        return name, tint
    brightest = [np.max([_color(each) for each in _family(of)], axis=0) for of in (name, "Cockpit_Grey")]
    return "Cockpit_Grey", np.minimum(tint * brightest[0] / brightest[1], 1)


def _prepare_merged(made, name):
    """A family's colour is its brightest member's: a tint only darkens."""
    shader = made.node_tree.nodes["Principled BSDF"]
    brightest = np.max([_color(each) for each in _family(name)], axis=0)
    shader.inputs["Base Color"].default_value = (*brightest, 1)
    if name in FAMILY_ROUGHNESS:
        shader.inputs["Roughness"].default_value = FAMILY_ROUGHNESS[name]


def prepare(names, is_merged=False):
    """Dress the materials of these names, once each."""
    for name in names:
        made = rig.material(name)
        # As the rig leaves it, a material is a shader and an output
        if len(made.node_tree.nodes) > 2:
            continue
        # Nothing in here is seen from behind
        made.use_backface_culling = True
        if name in SUBDUED:
            made.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (*SUBDUED[name], 1)
        is_family = is_merged and len(_family(name)) > 1
        if is_family and name not in ATLASED:
            _prepare_merged(made, name)
        if name in ATLASED:
            _dress_atlased(made, name)
        elif name in TILED:
            _dress_tiled(made, name)
        elif name in SHADED or is_family:
            _shade(made, made.node_tree.nodes["Principled BSDF"])
        elif name == "Hit_Invisible":
            _hide(made)
        elif name in GLASS:
            # Smudges, which also keep exporters from dropping the UVs an app needs
            shader = made.node_tree.nodes["Principled BSDF"]
            _surface(made, shader, _image(GLASS[name], False))


def _image(file, is_color):
    name = f"TEX_{Path(file).stem}"
    found = bpy.data.images.get(name)
    if found:
        return found
    image = bpy.data.images.load(str(TEXTURES / file))
    image.name = name
    if not is_color:
        image.colorspace_settings.name = "Non-Color"
    return image


def _texture(made, image):
    node = made.node_tree.nodes.new("ShaderNodeTexImage")
    node.image = image
    return node.outputs["Color"]


def _multiply(made, first, second):
    node = made.node_tree.nodes.new("ShaderNodeMix")
    node.data_type, node.blend_type = "RGBA", "MULTIPLY"
    node.inputs["Factor"].default_value = 1
    for socket, value in zip((node.inputs[6], node.inputs[7]), (first, second)):
        if hasattr(value, "node"):
            made.node_tree.links.new(value, socket)
        else:
            socket.default_value = value
    return node.outputs[2]


def _shade(made, shader, texture=None):
    """The base colour: factor, by texture, by baked occlusion."""
    colors = made.node_tree.nodes.new("ShaderNodeVertexColor")
    colors.layer_name = occlusion.LAYER
    base = tuple(shader.inputs["Base Color"].default_value)
    first = texture if texture is not None else base
    made.node_tree.links.new(_multiply(made, first, colors.outputs["Color"]), shader.inputs["Base Color"])


def _surface(made, shader, image):
    """Occlusion, roughness and metalness, in the channels glTF keeps them in."""
    parts = made.node_tree.nodes.new("ShaderNodeSeparateColor")
    links = made.node_tree.links
    links.new(_texture(made, image), parts.inputs["Color"])
    links.new(parts.outputs["Green"], shader.inputs["Roughness"])
    links.new(parts.outputs["Blue"], shader.inputs["Metallic"])


def _relief(made, shader, image, strength):
    node = made.node_tree.nodes.new("ShaderNodeNormalMap")
    node.inputs["Strength"].default_value = strength
    made.node_tree.links.new(_texture(made, image), node.inputs["Color"])
    made.node_tree.links.new(node.outputs["Normal"], shader.inputs["Normal"])


def _dress_tiled(made, name):
    shader = made.node_tree.nodes["Principled BSDF"]
    tile, depth = TILED[name]
    _shade(made, shader)
    _relief(made, shader, _image(f"cockpit_{tile}_normal.png", False), depth)
    # Roughness stays a factor by the tile's own, near white, variation
    parts = made.node_tree.nodes.new("ShaderNodeSeparateColor")
    scale = made.node_tree.nodes.new("ShaderNodeMath")
    scale.operation = "MULTIPLY"
    scale.inputs[1].default_value = shader.inputs["Roughness"].default_value
    links = made.node_tree.links
    links.new(_texture(made, _image(f"cockpit_{tile}_orm.png", False)), parts.inputs["Color"])
    links.new(parts.outputs["Green"], scale.inputs[0])
    links.new(scale.outputs["Value"], shader.inputs["Roughness"])


def _dress_atlased(made, name):
    shader = made.node_tree.nodes["Principled BSDF"]
    if name == "Button_Glow":
        _shade(made, shader)
    else:
        _shade(made, shader, _texture(made, _image("cockpit_legends_color.png", True)))
    _surface(made, shader, _image("cockpit_legends_orm.png", False))
    _relief(made, shader, _image("cockpit_legends_normal.png", False), 0.6)
    if name not in GLOW:
        return
    glow = _texture(made, _image("cockpit_legends_glow.png", True))
    made.node_tree.links.new(glow, shader.inputs["Emission Color"])
    shader.inputs["Emission Strength"].default_value = GLOW[name]


def _hide(made):
    made.node_tree.nodes["Principled BSDF"].inputs["Alpha"].default_value = 0
    made.surface_render_method = "DITHERED"
