"""Build the airframe alone, check it and draw its previews.

`python -m jet.airframe [detail] [still ...]` writes to /tmp/jet/airframe/.
"""

import sys
from pathlib import Path

import bpy
from mathutils import Matrix

from .. import preview, rig
from . import build, canopy, checks

FOLDER = Path("/tmp/jet/airframe")
STUDIO = {
    "front": {"eye": (0, 30, 0.2), "target": (0, 0, 0.2), "ortho": 14.5},
    "tip": {"eye": (-3, 9.6, 0.5), "target": (0, 8.6, 0.0), "lens": 140},
    "side": {"eye": (-30, 0.9, 0), "target": (0, 0.9, 0), "ortho": 19},
    "nose": {"eye": (-5.2, 11.4, 1.1), "target": (-0.2, 5.0, 0.1), "lens": 42},
    "rear": {"eye": (-9, -15, 5), "target": (0, -2, 0), "lens": 42},
    "below": {"eye": (7, 11, -5), "target": (0, 2, -0.4), "lens": 42},
    "above": {"eye": (6.5, 3.5, 6.5), "target": (0.4, -1.5, 0), "lens": 42},
}
CANOPY = {
    "canopy": {"eye": (-3.0, 6.9, 1.9), "target": (0, 4.3, 0.75), "lens": 55},
    "canopy-back": {"eye": (-2.6, 0.9, 2.2), "target": (-0.1, 3.0, 0.9), "lens": 55},
    "pilot": {"eye": (0, 3.74, 1.0), "target": (0, 6.5, 0.75), "lens": 18},
}
MOVED = {
    "aft-right": {"eye": (9.5, -11, 3.2), "target": (2.6, -4.6, 0), "lens": 42},
    "aft-left": {"eye": (-9.5, -11, 3.2), "target": (-2.6, -4.6, 0), "lens": 42},
}
# Grey clay under strip lights: what the shape alone does to a highlight
CLAY = {
    "clay-nose": {"eye": (-4.6, 10.2, 1.3), "target": (-0.5, 4.2, 0.1), "lens": 45},
    "clay-shoulder": {"eye": (-5.2, 5.6, 2.2), "target": (-1.1, 2.6, 0.2), "lens": 45},
    "clay-notch": {"eye": (-3.6, 5.8, 1.7), "target": (-1.2, 4.25, 0.12), "lens": 75},
    "clay-shelf": {"eye": (-7.0, 3.2, 1.6), "target": (-2.2, 1.0, 0.15), "lens": 50},
    "clay-flank": {"eye": (-4.6, 7.6, -0.4), "target": (-1.9, 0.6, -0.25), "lens": 90},
    "clay-boom": {"eye": (-4.2, -8.6, 1.3), "target": (-1.9, -6.6, 0.05), "lens": 55},
    "clay-spine": {"eye": (-3.4, -0.6, 2.9), "target": (-0.2, 2.2, 0.8), "lens": 45},
    "clay-front": {"eye": (0, 16, 0.6), "target": (0, 0, 0.1), "lens": 60},
    "clay-lip": {"eye": (-3.2, 5.6, 0.2), "target": (-1.65, 3.8, -0.25), "lens": 70},
    "clay-foot": {"eye": (-2.6, 6.4, -0.1), "target": (-0.95, 4.4, -0.75), "lens": 60},
    "clay-below": {"eye": (-5.5, 8.5, -2.2), "target": (-1.2, 2.0, -0.4), "lens": 50},
    "clay-tail": {"eye": (-6.5, -14, 2.2), "target": (-0.6, -6, 0), "lens": 60},
    "clay-intake": {"eye": (-4.6, 7.6, -0.4), "target": (-1.4, 3.8, -0.35), "lens": 75},
}
HANGAR = {
    "hangar-hero": {"eye": (-7.6, 12.2, -0.75), "target": (-0.2, 3.9, -0.1), "lens": 34},
    "hangar-nose": {"eye": (-2.9, 8.7, 0.75), "target": (-0.3, 6.1, 0.2), "lens": 42},
    "hangar-spine": {"eye": (-3.6, 0.4, 1.7), "target": (0, -3.0, 0.5), "lens": 38},
}


def _hangar():
    """Black, with two rows of thin strip lights overhead and a wet floor."""
    for node in [each for each in bpy.data.objects if each.name.startswith("Studio")]:
        bpy.data.objects.remove(node)
    world = bpy.context.scene.world
    world.node_tree.nodes["Background"].inputs[0].default_value = (0.010, 0.011, 0.013, 1)
    world.node_tree.nodes["Background"].inputs[1].default_value = 1.0
    for x in (-3.0, 3.0):
        for index in range(11):
            lamp = bpy.data.lights.new("Strip", "AREA")
            lamp.shape, lamp.size, lamp.size_y, lamp.energy = "RECTANGLE", 0.12, 1.75, 95
            node = bpy.data.objects.new("Strip", lamp)
            node.matrix_world = Matrix.Translation((x, -12 + 2.1 * index, 4.6))
            bpy.context.scene.collection.objects.link(node)
    floor = [(-40, -40, -2.426), (40, -40, -2.426), (40, 40, -2.426), (-40, 40, -2.426)]
    rig.mesh("Floor", floor, [(0, 1, 2, 3)], "Metal_Dark", smooth=False)
    shader = bpy.data.materials["Metal_Dark"].node_tree.nodes["Principled BSDF"]
    shader.inputs["Roughness"].default_value = 0.2


def _strips(energy):
    """Unbroken lines of light: a dent anywhere breaks its reflection."""
    for x in (-3.0, 3.0):
        lamp = bpy.data.lights.new("Studio", "AREA")
        lamp.shape, lamp.size, lamp.size_y, lamp.energy = "RECTANGLE", 0.25, 26, energy
        node = bpy.data.objects.new("Studio", lamp)
        node.matrix_world = Matrix.Translation((x, 0, 5.0))
        bpy.context.scene.collection.objects.link(node)
    # One more low on each side, for the flanks
    for side in (-1, 1):
        lamp = bpy.data.lights.new("Studio", "AREA")
        lamp.shape, lamp.size, lamp.size_y, lamp.energy = "RECTANGLE", 0.12, 26, energy * 1.5
        node = bpy.data.objects.new("Studio", lamp)
        node.matrix_world = Matrix.Translation((side * 6.0, 0, -1.9)) @ Matrix.Rotation(side * 2.0, 4, "Y")
        bpy.context.scene.collection.objects.link(node)


def _clay(wanted):
    """The shape alone, all in one grey."""
    made = bpy.data.materials.new("Clay")
    made.use_nodes = True
    shader = made.node_tree.nodes["Principled BSDF"]
    shader.inputs["Base Color"].default_value = (0.10, 0.10, 0.10, 1)
    shader.inputs["Roughness"].default_value = 0.25
    layer = bpy.context.view_layer
    layer.material_override = made
    for lamp in [each for each in bpy.data.objects if each.name.startswith("Studio")]:
        bpy.data.objects.remove(lamp)
    _strips(1300)
    _draw(CLAY, wanted)
    layer.material_override = None


def _show_glass_from_its_own_side():
    """Cycles knows no back-face culling, which the glass's layers rely on."""
    for name, alpha in canopy.GLASS_ALPHA.items():
        tree = bpy.data.materials[name].node_tree
        side, clear = tree.nodes.new("ShaderNodeNewGeometry"), tree.nodes.new("ShaderNodeMath")
        clear.operation = "MULTIPLY_ADD"
        clear.inputs[1].default_value, clear.inputs[2].default_value = -alpha, alpha
        tree.links.new(side.outputs["Backfacing"], clear.inputs[0])
        tree.links.new(clear.outputs[0], tree.nodes["Principled BSDF"].inputs["Alpha"])


def _pose_all(which):
    for node in bpy.data.objects:
        if node.name.startswith("CTRL_") and node.get("group") != "gear_doors":
            rig.pose(node, node[which])


def _draw(stills, wanted, prefix="", samples=16):
    for name, view in stills.items():
        if not wanted or prefix + name in wanted:
            path = FOLDER / f"{prefix}{name}.png"
            preview.still(str(path), size=(900, 560), samples=samples, **view)
            print("still", path)


def main(detail=0, wanted=()):
    FOLDER.mkdir(parents=True, exist_ok=True)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    build(rig.empty("ROOT_Jet"), detail)
    meshes = [each for each in bpy.data.objects if each.type == "MESH"]
    print("detail", detail, "triangles", sum(len(p.vertices) - 2 for m in meshes for p in m.data.polygons), "meshes", len(meshes))
    print("moving the wrong way:", checks.wrong_senses() or "none")
    print("sensors across a gap:", checks.crossed_covers() or "none")
    print("doors that cut the skin:", checks.doors_in_skin() or "none")
    bpy.data.objects["CTRL_Canopy_C"].animation_data_clear()
    _show_glass_from_its_own_side()
    for node in meshes:
        node.hide_render = node.get("visible_default") is False
    preview.light(0.35 if any(each.startswith("clay") for each in wanted) else 1.0)
    if any(each.startswith("clay") for each in wanted):
        _clay(wanted)
        return
    _draw(STUDIO, wanted)
    _draw(CANOPY, wanted)
    rig.pose(bpy.data.objects["CTRL_Canopy_C"], 45)
    _draw(CANOPY, wanted, "open-")
    for limit in ("max", "min"):
        _pose_all(limit)
        _draw(MOVED, wanted, f"{limit}-")
    _pose_all("rest")
    _hangar()
    _draw(HANGAR, wanted, samples=32)


if __name__ == "__main__":
    arguments = sys.argv[1:]
    main(int(arguments[0]) if arguments else 0, arguments[1:])
