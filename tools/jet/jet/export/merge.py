"""Meshes out of the node tree: one object in the jet's frame for many."""

import bpy

UV = "UVMap"


def _baked_out(node, graph):
    """A node's mesh as it stands: modifiers applied, in the jet's frame."""
    data = bpy.data.meshes.new_from_object(node.evaluated_get(graph), depsgraph=graph)
    data.transform(node.matrix_world)
    if node.matrix_world.determinant() < 0:
        data.flip_normals()
    # Joining matches layers by name, and the materials read the first
    if data.uv_layers:
        data.uv_layers.active.name = UV
    return data


def _select(nodes):
    bpy.ops.object.select_all(action="DESELECT")
    for node in nodes:
        node.select_set(True)
    bpy.context.view_layer.objects.active = nodes[0]


def joined(name, nodes):
    """One object of all these meshes, their materials kept."""
    bpy.context.view_layer.update()
    graph = bpy.context.evaluated_depsgraph_get()
    parts = []
    for node in nodes:
        part = bpy.data.objects.new(name, _baked_out(node, graph))
        bpy.context.scene.collection.objects.link(part)
        parts.append(part)
    if len(parts) > 1:
        _select(parts)
        bpy.ops.object.join()
    parts[0].name = name
    return parts[0]


def copy(node, name):
    """A free copy of an object and its mesh."""
    made = bpy.data.objects.new(name, node.data.copy())
    bpy.context.scene.collection.objects.link(made)
    return made
