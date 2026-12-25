"""Blender's exporter, with this jet's settings."""

import bpy


def export(path):
    """Write the scene: Y up, extras, one animation a clip."""
    has_clips = any(
        node.animation_data and node.animation_data.nla_tracks
        for node in bpy.context.scene.objects
    )
    bpy.ops.export_scene.gltf(
        filepath=str(path),
        export_format="GLB",
        export_yup=True,
        export_apply=True,
        export_extras=True,
        export_animations=has_clips,
        export_animation_mode="NLA_TRACKS",
        export_force_sampling=True,
        export_optimize_animation_size=True,
        # Occlusion is painted on the vertices, mostly with no node that
        # reads them: glTF multiplies them in regardless
        export_vertex_color="ACTIVE",
        export_all_vertex_colors=False,
        # Three works out tangents where a normal map is read
        export_tangents=False,
        export_image_format="AUTO",
        export_cameras=False,
        export_lights=False,
        export_skins=False,
        export_morph=False,
    )
