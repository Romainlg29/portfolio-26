"""The paint of many materials, baked into one small atlas."""

import bpy

from ..cockpit import occlusion
from . import merge

MARGIN_PIXELS = 4
SAMPLES = 8
ISLAND_MARGIN = 0.006
ANGLE_LIMIT_RADIANS = 1.15


def _image(name, pixels, is_color):
    image = bpy.data.images.new(name, pixels, pixels, alpha=False, float_buffer=False)
    image.colorspace_settings.name = "sRGB" if is_color else "Non-Color"
    return image


def _unwrap(lows):
    """One layout for all of them, the same size of texel everywhere."""
    for low in lows:
        while low.data.uv_layers:
            low.data.uv_layers.remove(low.data.uv_layers[0])
        low.data.uv_layers.new(name=merge.UV)
    merge._select(lows)
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(
        angle_limit=ANGLE_LIMIT_RADIANS, island_margin=ISLAND_MARGIN, scale_to_bounds=False
    )
    bpy.ops.uv.select_all(action="SELECT")
    bpy.ops.uv.average_islands_scale()
    bpy.ops.uv.pack_islands(margin=ISLAND_MARGIN, rotate=True)
    bpy.ops.object.mode_set(mode="OBJECT")


def _shader(material):
    return next(
        (node for node in material.node_tree.nodes if node.type == "BSDF_PRINCIPLED"), None
    )


def _input(tree, socket):
    """What feeds a shader's input, a node's output or a fixed value."""
    if socket.is_linked:
        return socket.links[0].from_socket
    value = tree.nodes.new("ShaderNodeRGB" if socket.type == "RGBA" else "ShaderNodeValue")
    value.outputs[0].default_value = socket.default_value
    return value.outputs[0]


def _show(material, channel):
    """Make a material glow with one thing it is painted with."""
    tree = material.node_tree
    shader = _shader(material)
    output = next(node for node in tree.nodes if node.type == "OUTPUT_MATERIAL")
    glow = tree.nodes.new("ShaderNodeEmission")
    if channel == "color":
        # No renderer multiplies them in for a texture
        shade = tree.nodes.new("ShaderNodeVertexColor")
        shade.layer_name = occlusion.LAYER
        shaded = tree.nodes.new("ShaderNodeVectorMath")
        shaded.operation = "MULTIPLY"
        tree.links.new(_input(tree, shader.inputs["Base Color"]), shaded.inputs[0])
        tree.links.new(shade.outputs["Color"], shaded.inputs[1])
        source = shaded.outputs[0]
    else:
        # As glTF packs it: nothing in red, roughness in green, metal in blue
        packed = tree.nodes.new("ShaderNodeCombineColor")
        packed.inputs[0].default_value = 1
        tree.links.new(_input(tree, shader.inputs["Roughness"]), packed.inputs[1])
        tree.links.new(_input(tree, shader.inputs["Metallic"]), packed.inputs[2])
        source = packed.outputs[0]
    tree.links.new(source, glow.inputs["Color"])
    tree.links.new(glow.outputs[0], output.inputs["Surface"])


def _set_up():
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.render.threads_mode = "FIXED"
    scene.render.threads = 2
    scene.cycles.samples = SAMPLES
    scene.cycles.use_denoising = False
    scene.view_settings.view_transform = "Standard"


def _bake(low, source, target, *, reach_meters, is_first):
    target_node = low.data.materials[0].node_tree.nodes["Target"]
    target_node.image = target
    merge._select([low, source])
    bpy.ops.object.bake(
        type="EMIT",
        use_selected_to_active=True,
        cage_extrusion=reach_meters,
        max_ray_distance=3 * reach_meters,
        margin=MARGIN_PIXELS,
        use_clear=is_first,
        target="IMAGE_TEXTURES",
    )


def _bake_material():
    """What the low meshes wear while baking: only a target."""
    material = bpy.data.materials.new("BAKE_Target")
    material.use_nodes = True
    node = material.node_tree.nodes.new("ShaderNodeTexImage")
    node.name = "Target"
    material.node_tree.nodes.active = node
    return material


def _atlas_material(color, packed):
    material = bpy.data.materials.new("Jet_Atlas")
    material.use_nodes = True
    tree = material.node_tree
    shader = _shader(material)
    color_node = tree.nodes.new("ShaderNodeTexImage")
    color_node.image = color
    packed_node = tree.nodes.new("ShaderNodeTexImage")
    packed_node.image = packed
    split = tree.nodes.new("ShaderNodeSeparateColor")
    tree.links.new(color_node.outputs[0], shader.inputs["Base Color"])
    tree.links.new(packed_node.outputs[0], split.inputs[0])
    tree.links.new(split.outputs[1], shader.inputs["Roughness"])
    tree.links.new(split.outputs[2], shader.inputs["Metallic"])
    return material


def atlas(lows, sources, pixels, reach_meters):
    """Bake every source's paint onto its reduced mesh, no further than this off
    it. Returns the material."""
    nodes = list(lows.values())
    _set_up()
    _unwrap(nodes)
    target = _bake_material()
    for low in nodes:
        low.data.materials.clear()
        low.data.materials.append(target)
    images = {
        "color": _image("TEX_Jet_Atlas_BaseColor", pixels, True),
        "packed": _image("TEX_Jet_Atlas_ORM", pixels, False),
    }
    worn = {slot.material for source in sources.values() for slot in source.material_slots}
    for channel, image in images.items():
        for material in worn - {None}:
            _show(material, channel)
        for index, (name, low) in enumerate(lows.items()):
            _bake(low, sources[name], image, reach_meters=reach_meters, is_first=index == 0)
        image.pack()
    return _atlas_material(images["color"], images["packed"])
