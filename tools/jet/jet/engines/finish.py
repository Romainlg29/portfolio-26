"""The engines' materials, from the textures `paint.py` writes."""

import bpy

from .. import rig
from . import paint

HOT_SECTION = "Engine_Hot"
PETALS = "Engine_Petals"
DECK = "Engine_Deck"
SOOT = "Engine_Soot"
DUCT = "Intake_Interior"


def _image(name, is_color):
    path = paint.FOLDER / f"{name}.png"
    if not path.exists():
        paint.main()
    image = bpy.data.images.load(str(path), check_existing=True)
    image.colorspace_settings.name = "sRGB" if is_color else "Non-Color"
    return image


def _texture(tree, name, is_color):
    node = tree.nodes.new("ShaderNodeTexImage")
    node.image = _image(name, is_color)
    return node


def hot_section():
    """Heat-tinted titanium, carbon and ceramic, all in one atlas."""
    return _textured(HOT_SECTION, "engine_hot")


def petals():
    """The same, seen from both sides: open petals show their plates' backs."""
    return _textured(PETALS, "engine_hot", is_closed=False)


def deck_shield():
    """The tail deck's scorched plates."""
    return _textured(DECK, "engine_deck")


def _textured(name, files, is_closed=True):
    """A material from a colour, a roughness and metalness, and a normal map."""
    found = bpy.data.materials.get(name)
    if found:
        return found
    made = bpy.data.materials.new(name)
    made.use_nodes = True
    made.use_backface_culling = is_closed
    tree = made.node_tree
    shader = tree.nodes["Principled BSDF"]
    color = _texture(tree, f"{files}_color", True)
    tree.links.new(color.outputs["Color"], shader.inputs["Base Color"])
    split = tree.nodes.new("ShaderNodeSeparateColor")
    packed = _texture(tree, f"{files}_orm", False)
    tree.links.new(packed.outputs["Color"], split.inputs["Color"])
    tree.links.new(split.outputs["Green"], shader.inputs["Roughness"])
    tree.links.new(split.outputs["Blue"], shader.inputs["Metallic"])
    bend = tree.nodes.new("ShaderNodeNormalMap")
    normal = _texture(tree, f"{files}_normal", False)
    tree.links.new(normal.outputs["Color"], bend.inputs["Color"])
    tree.links.new(bend.outputs["Normal"], shader.inputs["Normal"])
    return made


def soot():
    """Black carbon on the paint, as thick as its texture is opaque."""
    found = bpy.data.materials.get(SOOT)
    if found:
        return found
    made = bpy.data.materials.new(SOOT)
    made.use_nodes = True
    made.surface_render_method = "BLENDED"
    made.use_backface_culling = True
    tree = made.node_tree
    shader = tree.nodes["Principled BSDF"]
    stain = _texture(tree, "engine_soot_color", True)
    tree.links.new(stain.outputs["Color"], shader.inputs["Base Color"])
    tree.links.new(stain.outputs["Alpha"], shader.inputs["Alpha"])
    shader.inputs["Roughness"].default_value = 0.92
    return made


def duct_paint():
    """The coating's own grey at the lip, paler further in."""
    made = rig.material(DUCT)
    shader = made.node_tree.nodes["Principled BSDF"]
    if shader.inputs["Base Color"].is_linked:
        return made
    color = _texture(made.node_tree, "engine_duct_color", True)
    made.node_tree.links.new(color.outputs["Color"], shader.inputs["Base Color"])
    shader.inputs["Roughness"].default_value = 0.55
    made.use_backface_culling = True
    return made
