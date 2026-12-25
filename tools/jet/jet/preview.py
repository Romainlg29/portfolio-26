"""Quick stills of what is in the scene, to look a part over."""

import bpy
from mathutils import Vector


def light(strength=1.0):
    """A soft grey studio."""
    scene = bpy.context.scene
    world = bpy.data.worlds.new("Studio")
    world.use_nodes = True
    background = world.node_tree.nodes["Background"]
    background.inputs[0].default_value = (0.5, 0.5, 0.52, 1)
    background.inputs[1].default_value = 0.7 * strength
    scene.world = world
    for position, energy, size in (((6, 9, 11), 2600, 7), ((-9, 3, 6), 900, 5)):
        lamp = bpy.data.lights.new("Studio", "AREA")
        lamp.energy, lamp.size = energy * strength, size
        node = bpy.data.objects.new("Studio", lamp)
        node.location = position
        node.rotation_euler = (-Vector(position)).to_track_quat("-Z", "Y").to_euler()
        scene.collection.objects.link(node)


def still(path, eye, target, lens=45, size=(960, 600), samples=24, ortho=None, up="Y"):
    """One still, on two threads: other builds share the machine."""
    scene = bpy.context.scene
    camera = bpy.data.objects.get("Preview") or bpy.data.objects.new(
        "Preview", bpy.data.cameras.new("Preview")
    )
    if camera.name not in scene.collection.objects:
        scene.collection.objects.link(camera)
    camera.location = eye
    camera.rotation_euler = (Vector(target) - Vector(eye)).to_track_quat("-Z", up).to_euler()
    camera.data.lens = lens
    camera.data.clip_start = 0.01
    camera.data.type = "ORTHO" if ortho else "PERSP"
    if ortho:
        camera.data.ortho_scale = ortho
    scene.camera = camera
    scene.render.engine = "CYCLES"
    scene.render.threads_mode = "FIXED"
    scene.render.threads = 2
    scene.cycles.samples = samples
    scene.cycles.use_denoising = True
    scene.render.resolution_x, scene.render.resolution_y = size
    scene.render.filepath = path
    bpy.ops.render.render(write_still=True)
