"""Builds the cockpit alone and writes stills of it to /tmp/jet/cockpit.

`python -m jet.cockpit [detail] [view ...]`
"""

import sys
import time
from pathlib import Path

import bpy

from .. import preview, rig
from . import build, layout

OUT = Path("/tmp/jet/cockpit")
EYE = layout.EYE
VIEWS = {
    # eye, target, lens
    "ahead": (EYE, (0, 4.45, 0.62), 18),
    "left": (EYE, (-0.36, 3.98, 0.42), 26),
    "right": (EYE, (0.36, 4.02, 0.42), 26),
    "left_aft": ((0.05, 3.80, 1.0), (-0.36, 3.68, 0.40), 30),
    "right_aft": ((-0.05, 3.80, 1.0), (0.36, 3.62, 0.40), 30),
    "down": (EYE, (0, 4.15, 0.25), 20),
    "shoulder": ((0.30, 3.05, 1.22), (-0.05, 4.35, 0.50), 24),
    "outside": ((-1.55, 4.55, 1.35), (0.02, 3.78, 0.55), 38),
    "outside_right": ((1.45, 2.95, 1.55), (0.0, 3.85, 0.50), 36),
    "seat": ((0.55, 4.75, 1.25), (0.0, 3.62, 0.45), 34),
    "pod": (EYE, (0, 4.37, 0.424), 60),
    "guards": ((-0.22, 4.02, 0.72), (-0.32, 4.275, 0.455), 45),
    "hood_side": ((-0.95, 4.75, 1.15), (-0.40, 4.36, 0.62), 60),
    "grips_left": ((-0.05, 3.70, 0.80), (-0.37, 3.95, 0.52), 40),
    "grips_right": ((0.05, 3.80, 0.85), (0.37, 4.10, 0.55), 40),
    "pedals": ((0.0, 3.95, 0.45), (0.0, 4.95, -0.03), 26),
    "back": ((-0.7, 2.2, 1.7), (0.05, 3.2, 0.75), 34),
    "top": ((0.0, 3.9, 3.2), (0, 3.95, 0), 40),
}


def main():
    level = int(sys.argv[1]) if len(sys.argv) > 1 else 0
    names = sys.argv[2:] or list(VIEWS)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    OUT.mkdir(parents=True, exist_ok=True)
    began = time.time()
    root = rig.empty("ROOT_Jet")
    build(root, level)
    bpy.context.view_layer.update()
    print(f"detail {level}: {count():,} triangles, {time.time() - began:.0f} s")
    for node in bpy.data.objects:
        if node.name.startswith("CKPT_Hit"):
            node.hide_render = True
    preview.light(1.6)
    if "poses" in names:
        names.remove("poses")
        _montage()
    if "card" in names:
        names.remove("card")
        _test_card()
    for name in names:
        eye, target, lens = VIEWS[name]
        preview.still(str(OUT / f"{name}_{level}.png"), eye, target, lens, (960, 600), 16)


def _montage():
    """The controls at their lower and their upper limit."""
    controls = [node for node in bpy.data.objects if node.get("ctrl_type")]
    for limit in ("min", "max"):
        for node in controls:
            rig.pose(node, node[limit])
        for name in ("left", "right"):
            eye, target, lens = VIEWS[name]
            preview.still(str(OUT / f"pose_{limit}_{name}.png"), eye, target, lens, (800, 500), 14)
    for node in controls:
        rig.pose(node, node["rest"])


def _test_card():
    """Lights both screens with a card that shows which way up they are."""
    from PIL import Image, ImageDraw, ImageFont

    from .textures import FONT

    for material, size in (("Screen_Main", (3840, 1152)), ("Screen_Standby", (1024, 768))):
        card = Image.new("RGB", size, (6, 14, 18))
        draw = ImageDraw.Draw(card)
        step = size[1] // 8
        for x in range(0, size[0], step):
            draw.line([(x, 0), (x, size[1])], fill=(30, 90, 90), width=4)
        for y in range(0, size[1], step):
            draw.line([(0, y), (size[0], y)], fill=(30, 90, 90), width=4)
        font = ImageFont.truetype(FONT, size[1] // 6)
        for words, x, y in (
            ("TOP LEFT", 0.16, 0.14),
            ("TOP RIGHT", 0.83, 0.14),
            ("LOW LEFT", 0.16, 0.86),
            ("LOW RIGHT", 0.83, 0.86),
            ("ABC 123", 0.5, 0.5),
        ):
            draw.text((x * size[0], y * size[1]), words, font=font, fill=(150, 235, 225), anchor="mm")
        draw.ellipse(
            [size[0] / 2 - step * 3, size[1] / 2 - step * 3, size[0] / 2 + step * 3, size[1] / 2 + step * 3],
            outline=(240, 170, 60),
            width=8,
        )
        path = OUT / f"card_{material}.png"
        card.save(path)
        nodes = bpy.data.materials[material].node_tree
        shader = nodes.nodes["Principled BSDF"]
        picture = nodes.nodes.new("ShaderNodeTexImage")
        picture.image = bpy.data.images.load(str(path))
        nodes.links.new(picture.outputs["Color"], shader.inputs["Emission Color"])
        shader.inputs["Emission Strength"].default_value = 1.2


def count():
    """Triangles in every mesh of the scene."""
    total = 0
    for node in bpy.data.objects:
        if node.type == "MESH":
            node.data.calc_loop_triangles()
            total += len(node.data.loop_triangles)
    return total


if __name__ == "__main__":
    main()
