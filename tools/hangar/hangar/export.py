"""Writes one root and all under it as a glTF file."""

import bpy


def write(root, path):
    bpy.ops.object.select_all(action="DESELECT")
    for node in (root, *root.children_recursive):
        node.hide_set(False)
        node.hide_render = False
        node.select_set(True)
    bpy.ops.export_scene.gltf(
        filepath=str(path),
        export_format="GLB",
        use_selection=True,
        export_yup=True,
        export_extras=True,
        export_animations=False,
        export_apply=False,
        export_tangents=False,
        export_image_format="AUTO",
    )
