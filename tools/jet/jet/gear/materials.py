"""Puts the wear's tiles on the materials the gear shares."""

import bpy
import numpy as np

from .. import rig
from . import kit, paint

WORN = ("Gear_White", "Bay_Primer", "Bay_Frame", "Missile_Grey")
# On solid shapes alone: their backs are never seen, so they need not be drawn
CLOSED = ("Gear_White", "Rubber", "Wheel_Alloy", "Brake_Carbon", "Metal_Chrome", "Hydraulic_Line", "Wire_Loom",
          "Missile_Grey", "Missile_Seeker")
# What the roughness tile averages, taken out of each material's own
ROUGHNESS_MEAN = 0.60
BUMP = 0.35


def dress():
    """Texture every material of ours that is in use and still plain."""
    if not (paint.FOLDER / "gear_rubber_normal.png").exists():
        paint.main()
    for name in WORN:
        _texture(name, "gear_wear", True)
    _texture("Rubber", "gear_rubber", False)
    for name in CLOSED:
        material = bpy.data.materials.get(name)
        if material:
            material.use_backface_culling = True


def fit_primer(root, ours):
    """Lay the airframe's primed faces, as its doors' backs, on the tiles.

    They come laid out on the skins' own atlas, where a tile would be metres
    across.
    """
    for node in root.children_recursive:
        if node.type != "MESH" or ours(node) or "Bay_Primer" not in node.data.materials:
            continue
        data = node.data
        slot = data.materials.find("Bay_Primer")
        layer = data.uv_layers.active
        if layer is None:
            continue
        points = np.empty(len(data.vertices) * 3, dtype=np.float32)
        data.vertices.foreach_get("co", points)
        points = points.reshape(-1, 3)
        for face in data.polygons:
            if face.material_index != slot:
                continue
            axis = max(range(3), key=lambda a: abs(face.normal[a]))
            u, v = [each for each in range(3) if each != axis]
            for corner in face.loop_indices:
                point = points[data.loops[corner].vertex_index]
                layer.uv[corner].vector = (point[u] * kit.UV_PER_METER, point[v] * kit.UV_PER_METER)


def _image(name, is_color):
    image = bpy.data.images.load(str(paint.FOLDER / f"{name}.png"), check_existing=True)
    image.colorspace_settings.name = "sRGB" if is_color else "Non-Color"
    return image


def _texture(name, files, has_roughness):
    material = bpy.data.materials.get(name)
    if not material:
        return
    tree = material.node_tree
    shader = tree.nodes["Principled BSDF"]
    if shader.inputs["Base Color"].is_linked:
        return
    tint = tree.nodes.new("ShaderNodeMix")
    tint.data_type, tint.blend_type = "RGBA", "MULTIPLY"
    tint.inputs["Factor"].default_value = 1
    # The exporter reads a texture times a constant as glTF's own two
    tint.inputs[7].default_value = (*rig.MATERIALS[name][0], 1)
    tree.links.new(_node(tree, f"{files}_color", True).outputs["Color"], tint.inputs[6])
    tree.links.new(tint.outputs[2], shader.inputs["Base Color"])
    if has_roughness:
        split = tree.nodes.new("ShaderNodeSeparateColor")
        scale = tree.nodes.new("ShaderNodeMath")
        scale.operation = "MULTIPLY"
        scale.inputs[1].default_value = min(rig.MATERIALS[name][1] / ROUGHNESS_MEAN, 1.0)
        tree.links.new(_node(tree, f"{files}_orm", False).outputs["Color"], split.inputs["Color"])
        tree.links.new(split.outputs["Green"], scale.inputs[0])
        tree.links.new(scale.outputs[0], shader.inputs["Roughness"])
    bend = tree.nodes.new("ShaderNodeNormalMap")
    bend.inputs["Strength"].default_value = BUMP
    tree.links.new(_node(tree, f"{files}_normal", False).outputs["Color"], bend.inputs["Color"])
    tree.links.new(bend.outputs["Normal"], shader.inputs["Normal"])


def _node(tree, name, is_color):
    node = tree.nodes.new("ShaderNodeTexImage")
    node.image = _image(name, is_color)
    return node
