"""Materials that glow with their baked light, as the page will show them."""

import bpy

from . import lightmap, materials

BAKED = {
    "Floor": "floor", "Hangar_Palette": "hangar", "Tunnel_Frame": "hangar",
    "Desk_Palette": "desk",
    "Cable_Palette": "cables", "Cable_Armour": "cables",
}

# The environment is what the jet sees, under the lights. Elsewhere in the room
# less of the strips is in sight, so a material takes only this much of it.
ENVIRONMENT_INTENSITY = {"floor": 0.0, "hangar": 0.12, "desk": 0.22, "cables": 0.35, "jet": 0.6}


def _wear(material):
    """Swap a material's paint for its paint times a lightmap, glowing."""
    tree = material.node_tree
    shader = materials.shader_of(material)
    where = tree.nodes.new("ShaderNodeUVMap")
    where.uv_map = lightmap.LIGHTMAP_UV
    light = tree.nodes.new("ShaderNodeTexImage")
    light.name = "Lightmap"
    tree.links.new(where.outputs["UV"], light.inputs["Vector"])
    product = tree.nodes.new("ShaderNodeMix")
    product.data_type, product.blend_type = "RGBA", "MULTIPLY"
    product.inputs["Factor"].default_value = 1
    paint = shader.inputs["Base Color"]
    if paint.is_linked:
        tree.links.new(paint.links[0].from_socket, product.inputs["A"])
        tree.links.remove(paint.links[0])
    else:
        product.inputs["A"].default_value = paint.default_value
    tree.links.new(light.outputs["Color"], product.inputs["B"])
    paint.default_value = (0, 0, 0, 1)
    tree.links.new(product.outputs["Result"], shader.inputs["Emission Color"])
    # Every wall glows a little now: none of them is a lamp to aim at
    material.cycles.emission_sampling = "NONE"


def wear(state, directory, scales):
    """Show the baked light of a state on everything that has some."""
    for name, layout in BAKED.items():
        material = bpy.data.materials[name]
        if "Lightmap" not in material.node_tree.nodes:
            _wear(material)
        image = bpy.data.images.load(str(directory / f"{state}_{layout}.webp"), check_existing=True)
        image.colorspace_settings.name = "sRGB"
        material.node_tree.nodes["Lightmap"].image = image
        materials.shader_of(material).inputs["Emission Strength"].default_value = scales[state][layout]
