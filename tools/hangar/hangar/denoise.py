"""Intel's denoiser, reached through Blender's compositor."""

import tempfile
from pathlib import Path

import bpy
import numpy

SCENE = "Denoise"


def _scene(width, height, image):
    scene = bpy.data.scenes.new(SCENE)
    # Anything else asks for a graphics card
    scene.render.engine = "CYCLES"
    scene.render.compositor_device = scene.render.compositor_denoise_device = "CPU"
    scene.cycles.samples = 1
    scene.render.resolution_x, scene.render.resolution_y = width, height
    scene.render.resolution_percentage = 100
    scene.view_settings.view_transform = "Raw"
    camera = bpy.data.objects.new(SCENE, bpy.data.cameras.new(SCENE))
    scene.collection.objects.link(camera)
    scene.camera = camera
    tree = bpy.data.node_groups.new(SCENE, "CompositorNodeTree")
    tree.interface.new_socket("Image", in_out="OUTPUT", socket_type="NodeSocketColor")
    source = tree.nodes.new("CompositorNodeImage")
    source.image = image
    clean = tree.nodes.new("CompositorNodeDenoise")
    out = tree.nodes.new("NodeGroupOutput")
    tree.links.new(source.outputs["Image"], clean.inputs["Image"])
    tree.links.new(clean.outputs["Image"], out.inputs[0])
    scene.compositing_node_group = tree
    scene.render.use_compositing = True
    scene.render.image_settings.file_format = "OPEN_EXR"
    scene.render.image_settings.color_depth = "32"
    scene.render.image_settings.color_mode = "RGB"
    return scene, camera, tree


def denoised(values):
    """Linear values without their grain, the same shape."""
    height, width, _ = values.shape
    image = bpy.data.images.new(SCENE, width, height, alpha=False, float_buffer=True)
    image.colorspace_settings.name = "Non-Color"
    image.pixels.foreach_set(numpy.dstack([values, numpy.ones((height, width))]).astype(numpy.float32).ravel())
    image.pack()
    scene, camera, tree = _scene(width, height, image)
    with tempfile.TemporaryDirectory() as directory:
        path = Path(directory) / "clean.exr"
        scene.render.filepath = str(path)
        bpy.ops.render.render(write_still=True, scene=scene.name)
        result = bpy.data.images.load(str(path))
        result.colorspace_settings.name = "Non-Color"
        flat = numpy.empty(len(result.pixels), dtype=numpy.float32)
        result.pixels.foreach_get(flat)
        clean = flat.reshape(height, width, -1)[..., :3].copy()
        bpy.data.images.remove(result)
    bpy.data.scenes.remove(scene)
    bpy.data.node_groups.remove(tree)
    bpy.data.images.remove(image)
    bpy.data.cameras.remove(camera.data)
    return clean
