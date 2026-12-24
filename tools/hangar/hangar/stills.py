"""Pictures of the views with the baked light on, to hold against the references."""

import math

import bpy
import numpy
from mathutils import Matrix, Vector
from PIL import Image, ImageDraw, ImageFont

from . import materials, monitors, stations

SAMPLES = 24
EXPOSURE = 0.0
MAIN = ("desk-wide", "console-wide", "jet-wide", "doors-wide", "cockpit-wide", "desk-portrait")
SIZES = {"wide": (1280, 720), "portrait": (416, 900)}
FONT = "/usr/share/fonts/opentype/inter/Inter-Regular.otf"


def _paint_screen(path, title, is_grid):
    """A stand-in for what the page draws."""
    width, height = monitors.RESOLUTION
    image = Image.new("L", (width, height), 6)
    draw = ImageDraw.Draw(image)
    large, small = ImageFont.truetype(FONT, 58), ImageFont.truetype(FONT, 38)
    draw.text((70, 60), title, fill=225, font=large)
    draw.line((70, 160, width - 70, 160), fill=95, width=3)
    random = numpy.random.default_rng(4)
    if is_grid:
        for column in range(26):
            for row in range(9):
                level = int(24 + 215 * max(0, random.random() - 0.45) * (0.4 + column / 26))
                x, y = 70 + column * 54, 270 + row * 60
                draw.rectangle((x, y, x + 46, y + 50), fill=min(level, 245))
    else:
        for row in range(5):
            y = 220 + row * 150
            draw.text((80, y + 30), f"0{row + 1}", fill=95, font=small)
            draw.rectangle((190, y + 28, 250, y + 74), outline=150, width=4)
            draw.rectangle((300, y + 34, 300 + 170 + 60 * ((row * 7) % 5), y + 66), fill=200)
            draw.rectangle((width - 260, y + 40, width - 110, y + 58), fill=110)
            draw.line((70, y + 128, width - 70, y + 128), fill=48, width=2)
    image.convert("RGB").save(path)


def light_screens(directory):
    """Give each screen its own picture."""
    for name, title, is_grid in (("Left", "PROJECTS", False), ("Right", "CONTRIBUTIONS", True)):
        path = directory / f"screen_{name}.png"
        _paint_screen(path, title, is_grid)
        node = bpy.data.objects[f"SCREEN_{name}"]
        material = bpy.data.materials["Screen"].copy()
        paint = materials.image_node(material, path, True)
        shader = materials.shader_of(material)
        material.node_tree.links.new(paint.outputs["Color"], shader.inputs["Emission Color"])
        shader.inputs["Emission Strength"].default_value = 0.55
        node.material_slots[0].link = "OBJECT"
        node.material_slots[0].material = material


def print_legends():
    """Move each key to its own legend, as the page does for each instance."""
    for node in bpy.data.objects:
        if node.name.startswith("KEY_"):
            node["legend_u"], node["legend_v"] = node["legend_uv_offset"][0], -node["legend_uv_offset"][1]
    tree = bpy.data.materials["Key_Cap"].node_tree
    where, join = tree.nodes.new("ShaderNodeUVMap"), tree.nodes.new("ShaderNodeCombineXYZ")
    where.uv_map = "UVMap"
    for axis in "uv":
        read = tree.nodes.new("ShaderNodeAttribute")
        read.attribute_type, read.attribute_name = "OBJECT", f'["legend_{axis}"]'
        tree.links.new(read.outputs["Fac"], join.inputs["XYZ"["uv".index(axis)]])
    move = tree.nodes.new("ShaderNodeVectorMath")
    tree.links.new(where.outputs["UV"], move.inputs[0])
    tree.links.new(join.outputs[0], move.inputs[1])
    tree.links.new(move.outputs[0], tree.nodes["Legends"].inputs["Vector"])


def _camera():
    camera = bpy.data.objects.get("Still")
    if camera is None:
        camera = bpy.data.objects.new("Still", bpy.data.cameras.new("Still"))
        camera.data.sensor_fit = "VERTICAL"
        camera.data.clip_start = 0.02
        bpy.context.scene.collection.objects.link(camera)
    return camera


def shoot(framing, path, size, share_of_samples=1.0):
    scene, camera = bpy.context.scene, _camera()
    turn = (framing.target - framing.eye).to_track_quat("-Z", "Y").to_matrix().to_4x4()
    camera.matrix_world = Matrix.Translation(framing.eye) @ turn
    camera.data.angle_y = math.radians(framing.fov)
    scene.camera = camera
    scene.render.resolution_x, scene.render.resolution_y = size
    scene.cycles.samples = max(8, int(SAMPLES * share_of_samples))
    scene.cycles.use_denoising = True
    scene.view_settings.view_transform = "AgX"
    scene.view_settings.exposure = EXPOSURE
    settings = scene.render.image_settings
    settings.file_format, settings.quality, settings.color_mode = "JPEG", 92, "RGB"
    scene.render.filepath = str(path)
    bpy.ops.render.render(write_still=True)


def wanted(names):
    """(file name, station, framing, size) of the views asked for."""
    names = names or MAIN
    for name, station in stations.STATIONS.items():
        for shape, size in SIZES.items():
            label = f"{name}-{shape}"
            if name in names or label in names:
                yield label, station, getattr(station, shape), size
