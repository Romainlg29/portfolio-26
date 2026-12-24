"""The primed backs of the airframe's doors, handed over to the gear's insides.

The rails stand on them and they move together. On the door's own mesh the export
shades them as they lie shut, black, and the rails would read as a bright ladder.
"""

import bmesh
import bpy
import numpy as np
from mathutils.bvhtree import BVHTree

from .. import rig
from . import kit
from .liner import PRIMER


def take(name, letter, control):
    """A door's back as it lies shut, taken off the airframe's mesh; nothing
    when the airframe has made none."""
    door = bpy.data.objects.get(f"DOOR_{name}_{letter}")
    slot = door.data.materials.find(PRIMER) if door else -1
    if slot < 0:
        return None
    data = door.data
    shut = np.array(rig.world_matrix(control.parent) @ rig.world_matrix(control).inverted() @ rig.world_matrix(door))
    faces = [tuple(face.vertices) for face in data.polygons if face.material_index == slot]
    used, corners = np.unique(np.concatenate(faces), return_inverse=True)
    points = np.array([data.vertices[index].co for index in used]) @ shut[:3, :3].T + shut[:3, 3]
    ends = np.cumsum([len(face) for face in faces])
    back = kit.solid(points, [tuple(each) for each in np.split(corners, ends[:-1])], PRIMER)
    _strip(data, slot)
    return back


def surface(back):
    """What rails are laid on: a tree to cast rays at."""
    return BVHTree.FromPolygons(back.vertices.tolist(), back.fans())


def _strip(data, slot):
    """Remove a material with its faces. The normals are set by hand, so they
    have to be carried across."""
    kept = np.repeat([face.material_index != slot for face in data.polygons], [face.loop_total for face in data.polygons])
    normals = np.empty(len(data.loops) * 3, dtype=np.float32)
    data.corner_normals.foreach_get("vector", normals)
    shell = bmesh.new()
    shell.from_mesh(data)
    bmesh.ops.delete(shell, geom=[face for face in shell.faces if face.material_index == slot], context="FACES")
    shell.to_mesh(data)
    shell.free()
    data.materials.pop(index=slot)
    data.normals_split_custom_set(normals.reshape(-1, 3)[kept].tolist())
