"""What the jet's skin reflects: the baked hangar all around, in HDR."""

import math

import bpy
from mathutils import Vector

# Over the jet's back, where the strips' highlights matter most
PLACE = Vector((0.0, 0.6, 0.9))
SIZE = (1024, 512)
SAMPLES = 48


def _camera():
    camera = bpy.data.objects.get("Environment")
    if camera:
        return camera
    data = bpy.data.cameras.new("Environment")
    data.type = "PANO"
    data.panorama_type = "EQUIRECTANGULAR"
    data.clip_start, data.clip_end = 0.05, 200
    camera = bpy.data.objects.new("Environment", data)
    camera.location = PLACE
    # The middle of the picture is +X, as three.js reads it
    camera.rotation_euler = (math.radians(90), 0, math.radians(-90))
    bpy.context.scene.collection.objects.link(camera)
    return camera


def capture(path, share_of_samples=1.0):
    scene = bpy.context.scene
    scene.camera = _camera()
    scene.render.resolution_x, scene.render.resolution_y = SIZE
    scene.cycles.samples = max(8, int(SAMPLES * share_of_samples))
    scene.cycles.use_denoising = True
    settings = scene.render.image_settings
    settings.file_format = "OPEN_EXR"
    settings.color_mode, settings.color_depth, settings.exr_codec = "RGB", "16", "DWAA"
    scene.render.filepath = str(path)
    bpy.ops.render.render(write_still=True)
