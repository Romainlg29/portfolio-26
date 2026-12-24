"""Build the gear, check it and draw its previews.

`python -m jet.gear [--detail 0] [--airframe] [--check] [view ...]` writes to
/tmp/jet/gear/. With no view named it draws them all.
"""

import argparse
import math
from pathlib import Path

import bpy

from .. import airframe, preview, rig, stores
from ..engines import intake
from . import build, checks, clips, finish, kit

FOLDER = Path("/tmp/jet/gear")
GROUND_Z = -2.426
FRAMES_PER_SECOND = 30
FAR = 40.0

# Eye, target, lens, and the clip to show with its second
VIEWS = {
    "main": ((4.3, 0.9, -1.75), (1.45, -2.3, -1.35), 42, None),
    "main-back": ((3.2, -5.6, -1.6), (1.3, -2.1, -1.35), 42, None),
    "main-left": ((-0.1, 0.2, -1.75), (-1.45, -2.45, -1.35), 34, None),
    "main-well": ((1.75, -0.9, -2.2), (1.35, -1.75, -0.2), 24, None),
    "nose": ((1.25, 8.4, -1.95), (0, 6.0, -1.25), 42, None),
    "nose-well": ((0.55, 3.9, -2.0), (0, 5.7, -0.6), 32, None),
    "retracting": ((4.2, 4.6, -2.0), (0.6, -0.2, -0.7), 30, ("ANIM_Gear_Retract", 2.0)),
    "stowed": ((1.9, -1.4, -2.2), (1.5, -1.4, -0.3), 24, ("ANIM_Gear_Retract", 3.1)),
    "stowed-left": ((-1.9, -1.4, -2.2), (-1.5, -1.4, -0.3), 24, ("ANIM_Gear_Retract", 3.1)),
    "bay": ((1.6, 5.2, -2.0), (0, 1.2, -0.5), 26, ("ANIM_Bay_Open", 1.5)),
    "gun": ((0.75, 3.0, 1.25), (1.42, 2.38, 0.28), 50, ("ANIM_Gun_Deploy", 1.33)),
    "at-5-metres": ((4.6, 2.6, -1.3), (1.0, -1.6, -1.2), 35, None),
    "at-30-metres": ((13.0, 28.0, -0.5), (0.0, 1.5, -1.1), 110, None),
}
# Where each store stands for its still: x, height
STORES = {
    "STORE_Missile_LongRange": (0.0, 0.54),
    "STORE_Missile_ShortRange": (0.75, 0.40),
    "STORE_Bomb_Small": (-0.70, 0.45),
    "STORE_Fuel_Tank": (2.2, 1.0),
    "STORE_Cruise_Missile": (3.4, 0.9),
    "STORE_Pylon": (-1.6, 0.8),
    "STORE_Trolley": (0.0, 0.0),
}


def _empty_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.scene.render.fps = FRAMES_PER_SECOND


def _ground(z):
    kit.place("Ground", kit.box((FAR, FAR, 0.02), "Metal_Dark", 0).moved(0, 0, z - 0.01), None)


def _light():
    """The studio, with a sheet of light on the ground for the undersides."""
    preview.light()
    lamp = bpy.data.lights.new("Bounce", "AREA")
    lamp.energy, lamp.size = 160, 8
    node = bpy.data.objects.new("Bounce", lamp)
    node.location, node.rotation_euler = (0, 1, GROUND_Z + 0.02), (math.pi, 0, 0)
    bpy.context.scene.collection.objects.link(node)


def _show_vertex_colors():
    """Multiply the vertex colours in, as glTF viewers do and Blender does not."""
    meshes = [node for node in bpy.data.objects if node.type == "MESH"]
    for node in meshes:
        # A mesh without the layer would read as black, not white
        if "Color" not in node.data.color_attributes:
            layer = node.data.color_attributes.new("Color", "BYTE_COLOR", "CORNER")
            layer.data.foreach_set("color", [1.0] * len(layer.data) * 4)
    own = [node for node in meshes if finish.is_own(node)]
    for material in {slot.material for node in own for slot in node.material_slots}:
        tree = material.node_tree
        base = tree.nodes["Principled BSDF"].inputs["Base Color"]
        mix = tree.nodes.new("ShaderNodeMix")
        mix.data_type, mix.blend_type = "RGBA", "MULTIPLY"
        mix.inputs[0].default_value = 1
        mix.inputs[6].default_value = base.default_value
        if base.is_linked:
            tree.links.new(base.links[0].from_socket, mix.inputs[6])
        tree.links.new(tree.nodes.new("ShaderNodeVertexColor").outputs[0], mix.inputs[7])
        tree.links.new(mix.outputs[2], base)


def _free_nodes():
    """Let the nodes be posed: a render puts keyed ones back to the frame."""
    for node in bpy.data.objects:
        node.animation_data_clear()


def _count():
    counts = checks.triangles()
    print(sum(counts.values()), "triangles")
    for name, count in sorted(counts.items(), key=lambda item: -item[1])[:12]:
        print(f"  {count:6d} {name}")


def _check():
    """What the stowed legs leave to the skin, and what crosses on the way."""
    close = {name: gaps for name, gaps in checks.stowed_clearance().items() if min(gaps) < 0.03}
    print("stowed within 3 cm of the skin:", close or "none")
    found = checks.summary(checks.gear_report())
    print("crossing as the legs fold:", *(found or ["nothing"]), sep="\n  ")


def _draw(name, eye, target, lens):
    path = FOLDER / f"{name}.png"
    preview.still(str(path), eye, target, lens, (960, 600), 12)
    print("still", path)


def _draw_gear(wanted):
    for name, (eye, target, lens, shown) in VIEWS.items():
        if wanted and name not in wanted:
            continue
        if shown:
            clips.pose_at(*shown)
        _draw(name, eye, target, lens)
        if shown:
            clips.pose_at(shown[0], 0)


def _draw_stores(detail):
    _empty_scene()
    stores.build(rig.empty("ROOT_Stores"), detail)
    _count()
    for name, (x, height) in STORES.items():
        bpy.data.objects[name].location = (x, 0, height)
    _ground(0)
    preview.light()
    _draw("stores", (1.9, 2.9, 1.2), (0, 0, 0.3), 38)


def main():
    parser = argparse.ArgumentParser(prog="jet.gear")
    parser.add_argument("views", nargs="*", metavar="view", help=", ".join([*VIEWS, "stores"]))
    parser.add_argument("--detail", type=int, default=0)
    parser.add_argument("--airframe", action="store_true", help="build the skin, doors and ducts round it")
    parser.add_argument("--check", action="store_true", help="look for parts that cross")
    options = parser.parse_args()
    FOLDER.mkdir(parents=True, exist_ok=True)
    if set(options.views) != {"stores"}:
        _empty_scene()
        root = rig.empty("ROOT_Jet")
        if options.airframe:
            airframe.build(root, options.detail)
            for side in (-1, 1):
                intake.build(root, side, options.detail)
        build(root, options.detail)
        _count()
        if options.check:
            _check()
        _free_nodes()
        _show_vertex_colors()
        _ground(GROUND_Z)
        _light()
        _draw_gear(options.views)
    if not options.views or "stores" in options.views:
        _draw_stores(options.detail)


if __name__ == "__main__":
    main()
