"""Build the airframe alone, check it and draw its previews.

`python -m jet.airframe [detail] [still ...]` writes to /tmp/jet/airframe/.
"""

import sys
from pathlib import Path

import bpy
from mathutils import Matrix

from .. import preview, rig
from . import build, checks

FOLDER = Path("/tmp/jet/airframe")
STUDIO = {
    "front": {"eye": (0, 30, 0.2), "target": (0, 0, 0.2), "ortho": 14.5},
    "side": {"eye": (-30, 0.9, 0), "target": (0, 0.9, 0), "ortho": 19},
    "nose": {"eye": (-5.2, 11.4, 1.1), "target": (-0.2, 5.0, 0.1), "lens": 42},
    "rear": {"eye": (-9, -15, 5), "target": (0, -2, 0), "lens": 42},
    "below": {"eye": (7, 11, -5), "target": (0, 2, -0.4), "lens": 42},
    "above": {"eye": (6.5, 3.5, 6.5), "target": (0.4, -1.5, 0), "lens": 42},
}
MOVED = {
    "aft-right": {"eye": (9.5, -11, 3.2), "target": (2.6, -4.6, 0), "lens": 42},
    "aft-left": {"eye": (-9.5, -11, 3.2), "target": (-2.6, -4.6, 0), "lens": 42},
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


def _pose_all(which):
    for node in bpy.data.objects:
        if node.name.startswith("CTRL_") and node.get("group") != "gear_doors":
            rig.pose(node, node[which])


def _draw(stills, wanted, prefix="", samples=16):
    for name, view in stills.items():
        if not wanted or name in wanted:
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
    glass = bpy.data.materials["Canopy_Glass_Gold"].node_tree.nodes["Principled BSDF"]
    glass.inputs["Alpha"].default_value = 0.8
    glass.inputs["Base Color"].default_value = (0.02, 0.018, 0.014, 1)
    for node in meshes:
        node.hide_render = node.get("visible_default") is False
    preview.light()
    _draw(STUDIO, wanted)
    for limit in ("max", "min"):
        _pose_all(limit)
        _draw(MOVED, wanted, f"{limit}-")
    _pose_all("rest")
    _hangar()
    _draw(HANGAR, wanted, samples=32)


if __name__ == "__main__":
    arguments = sys.argv[1:]
    main(int(arguments[0]) if arguments else 0, arguments[1:])
