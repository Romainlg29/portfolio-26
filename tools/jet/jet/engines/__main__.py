"""Previews of the engines alone, in `/tmp/jet/engines/`.

`python -m jet.engines [view ...]`, with every view when none is named.
"""

import sys
from pathlib import Path

import bpy
import numpy as np

from .. import airframe, preview, rig
from . import build

FOLDER = Path("/tmp/jet/engines")


def scene(detail, with_airframe=False, is_joined=True):
    """An empty scene with the engines at a level of detail, in the skin or not."""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    root = rig.empty("ROOT_Jet")
    if with_airframe:
        airframe.build(root, detail)
    build(root, detail, is_joined)
    return root


def triangles():
    total = 0
    for node in bpy.data.objects:
        if node.type == "MESH":
            total += sum(len(face.vertices) - 2 for face in node.data.polygons)
    return total


def set_petals(degrees):
    for node in bpy.data.objects:
        if node.name.startswith("CTRL_Nozzle") and "Petal" in node.name:
            rig.pose(node, degrees)


def vector(pitch, yaw):
    for name in "LR":
        rig.pose(bpy.data.objects[f"CTRL_Nozzle_{name}_Pitch"], pitch)
        rig.pose(bpy.data.objects[f"CTRL_Nozzle_{name}_Yaw"], yaw)


def torch(eye, watts):
    """A small lamp beside the eye, to see into the dark."""
    lamp = bpy.data.objects.get("Torch")
    if not lamp:
        lamp = bpy.data.objects.new("Torch", bpy.data.lights.new("Torch", "POINT"))
        lamp.data.shadow_soft_size = 0.05
        bpy.context.scene.collection.objects.link(lamp)
    lamp.location = np.array(eye) + (0.12, 0, 0.12)
    lamp.data.energy = watts


# Petals, pitch, yaw, eye, target, lens, watts of the torch
VIEWS = {
    "rest": (0, 0, 0, (2.6, -9.0, 1.3), (0.62, -6.85, 0.05), 55, 0),
    "closed": (-5, 0, 0, (2.6, -9.0, 1.3), (0.62, -6.85, 0.05), 55, 0),
    "open": (20, 0, 0, (2.6, -9.0, 1.3), (0.62, -6.85, 0.05), 55, 0),
    "close_up": (6, 0, 0, (1.6, -7.75, 0.75), (0.80, -6.85, 0.12), 60, 0),
    "tailpipe": (20, 0, 0, (0.83, -8.0, 0.14), (0.75, -6.0, 0.05), 50, 60),
    "turbine": (20, 0, 0, (0.80, -6.35, 0.10), (0.75, -5.2, 0.05), 24, 15),
    "exit_down": (20, 4, 0, (6.5, -6.9, 0.05), (0.0, -6.9, 0.05), 70, 0),
    "exit_right": (6, 0, 9.5, (0.0, -7.0, 6.0), (0.0, -6.99, 0.0), 70, 0),
    "intake": (0, 0, 0, (1.45, 4.6, -0.55), (1.15, 2.2, -0.30), 28, 25),
    "fan": (0, 0, 0, (0.80, -0.55, 0.10), (0.75, -1.8, 0.05), 24, 40),
}


def main(names):
    FOLDER.mkdir(parents=True, exist_ok=True)
    for detail in (2, 1, 0):
        scene(detail)
        print(f"detail {detail}: {triangles()} triangles")
    preview.light()
    for name, (petals, pitch, yaw, eye, target, lens, watts) in VIEWS.items():
        if names and name not in names:
            continue
        set_petals(petals)
        vector(pitch, yaw)
        torch(eye, watts)
        preview.still(str(FOLDER / f"{name}.png"), eye, target, lens, (800, 500), 14)


if __name__ == "__main__":
    main(sys.argv[1:])
