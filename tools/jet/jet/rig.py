"""Nodes, hinges, anchors and materials every part of the jet is built with."""

import bpy
from mathutils import Matrix, Vector

# name: base colour (linear), roughness, metalness
MATERIALS = {
    "Airframe_RAM_Grey": ((0.055, 0.057, 0.062), 0.52, 0.0),
    "Bay_Primer": ((0.285, 0.325, 0.290), 0.55, 0.0),
    "Bay_Frame": ((0.215, 0.250, 0.222), 0.5, 0.1),
    "Gear_White": ((0.40, 0.395, 0.37), 0.42, 0.0),
    "Metal_Chrome": ((0.8, 0.8, 0.82), 0.1, 1.0),
    "Metal_Steel": ((0.55, 0.56, 0.58), 0.35, 1.0),
    "Metal_Dark": ((0.025, 0.025, 0.028), 0.6, 0.35),
    "Metal_Hot": ((0.10, 0.095, 0.09), 0.5, 0.85),
    "Metal_Titanium": ((0.15, 0.15, 0.155), 0.45, 0.8),
    "Metal_Soot": ((0.03, 0.028, 0.026), 0.95, 0.0),
    "Nozzle_Face": ((0.30, 0.29, 0.27), 0.35, 1.0),
    "Afterburner_Emissive": ((1.0, 0.55, 0.25), 0.5, 0.0),
    "Intake_Interior": ((0.30, 0.30, 0.29), 0.7, 0.0),
    "Rubber": ((0.025, 0.025, 0.027), 0.88, 0.0),
    "Wheel_Alloy": ((0.16, 0.165, 0.17), 0.48, 0.55),
    "Brake_Carbon": ((0.05, 0.05, 0.05), 0.55, 0.3),
    "Hydraulic_Line": ((0.08, 0.08, 0.09), 0.45, 0.2),
    "Hose_Rubber": ((0.02, 0.022, 0.025), 0.8, 0.0),
    "Wire_Loom": ((0.022, 0.022, 0.025), 0.62, 0.0),
    "Sensor_Window": ((0.02, 0.025, 0.03), 0.05, 0.6),
    "Canopy_Glass_Gold": ((0.010, 0.009, 0.007), 0.03, 0.0),
    "Canopy_Glass_Inner": ((0.010, 0.009, 0.007), 0.03, 0.0),
    "Canopy_Frame": ((0.040, 0.0415, 0.045), 0.5, 0.0),
    "Light_Nav_Red": ((0.6, 0.02, 0.02), 0.3, 0.0),
    "Light_Nav_Green": ((0.02, 0.6, 0.1), 0.3, 0.0),
    "Light_White": ((0.35, 0.36, 0.38), 0.1, 0.0),
    "Light_Formation": ((0.55, 0.62, 0.55), 0.35, 0.0),
    "Cockpit_Grey": ((0.06, 0.063, 0.068), 0.5, 0.0),
    "Cockpit_Interior": ((0.03, 0.032, 0.035), 0.8, 0.0),
    "Cockpit_MetalDark": ((0.025, 0.025, 0.028), 0.6, 0.35),
    "Cockpit_Rubber": ((0.025, 0.025, 0.027), 0.88, 0.0),
    "Cockpit_NonSlip": ((0.022, 0.023, 0.025), 0.92, 0.0),
    "Panel_Black": ((0.018, 0.019, 0.021), 0.55, 0.0),
    "Button_Plastic": ((0.035, 0.037, 0.04), 0.6, 0.0),
    "Button_Glow": ((0.05, 0.3, 0.1), 0.4, 0.0),
    "Knob_Mark": ((0.8, 0.8, 0.78), 0.5, 0.0),
    "Guard_Red": ((0.42, 0.012, 0.01), 0.3, 0.0),
    "Seat_Fabric": ((0.035, 0.042, 0.028), 0.9, 0.0),
    "Seat_Harness": ((0.20, 0.17, 0.10), 0.85, 0.0),
    "Paint_Yellow": ((0.6, 0.46, 0.04), 0.45, 0.0),
    "Paint_Warning": ((0.75, 0.08, 0.03), 0.5, 0.0),
    "Screen_Main": ((0.008, 0.009, 0.011), 0.12, 0.0),
    "Screen_Standby": ((0.008, 0.009, 0.011), 0.12, 0.0),
    "Hit_Invisible": ((1.0, 1.0, 1.0), 0.5, 0.0),
    "Missile_Grey": ((0.33, 0.34, 0.35), 0.45, 0.0),
    "Missile_Seeker": ((0.03, 0.03, 0.035), 0.08, 0.2),
}


def material(name):
    """The shared material of this name, made once."""
    found = bpy.data.materials.get(name)
    if found:
        return found
    color, roughness, metalness = MATERIALS[name]
    made = bpy.data.materials.new(name)
    made.use_nodes = True
    shader = made.node_tree.nodes["Principled BSDF"]
    shader.inputs["Base Color"].default_value = (*color, 1)
    shader.inputs["Roughness"].default_value = roughness
    shader.inputs["Metallic"].default_value = metalness
    return made


def _link(node, parent, matrix):
    bpy.context.scene.collection.objects.link(node)
    node.parent = parent
    # World matrices are stale until the view layer updates: work them out here
    node.matrix_basis = world_matrix(parent).inverted() @ matrix if parent else matrix
    return node


def world_matrix(node):
    """A node's world matrix, without waiting for the view layer."""
    matrix = Matrix.Identity(4)
    while node:
        matrix = node.matrix_parent_inverse @ node.matrix_basis @ matrix
        node = node.parent
    return matrix


def empty(name, parent=None, location=(0, 0, 0), extras=None, matrix=None):
    """An empty at a world position, or with a whole world matrix."""
    node = bpy.data.objects.new(name, None)
    node.empty_display_size = 0.05
    _link(node, parent, matrix or Matrix.Translation(Vector(location)))
    for key, value in (extras or {}).items():
        node[key] = value
    return node


def mesh(name, vertices, faces, materials, parent=None, face_materials=None, smooth=True):
    """A mesh given in world coordinates, put under a parent where it stands."""
    data = bpy.data.meshes.new(name)
    data.from_pydata([tuple(v) for v in vertices], [], [tuple(f) for f in faces])
    for each in [materials] if isinstance(materials, str) else materials:
        data.materials.append(material(each))
    if face_materials is not None:
        data.polygons.foreach_set("material_index", list(face_materials))
    if smooth:
        data.shade_smooth()
    data.validate()
    node = bpy.data.objects.new(name, data)
    return _link(node, parent, Matrix.Identity(4))


def adopt(node, parent):
    """Put an existing object under a parent, where it stands in the world."""
    matrix = world_matrix(node)
    node.parent = parent
    node.matrix_parent_inverse = Matrix.Identity(4)
    node.matrix_basis = world_matrix(parent).inverted() @ matrix
    return node


def frame(origin, x_axis, up=(0, 0, 1)):
    """A world matrix at a point with its X along an axis."""
    x = Vector(x_axis).normalized()
    z = Vector(up)
    z = (z - x * z.dot(x)).normalized()
    y = z.cross(x)
    matrix = Matrix((x, y, z)).transposed().to_4x4()
    matrix.translation = Vector(origin)
    return matrix


def control(
    name, origin, x_axis, limits, group, positive,
    parent=None, up=(0, 0, 1), rest=0, kind="rotation", unit="deg", **extras,
):
    """A `HINGE_` node on a hinge line with the `CTRL_` node that moves in it.

    `name` goes without a prefix. Returns the `CTRL_` node. Parts under it are
    modelled at zero, and `rest` poses it afterwards.
    """
    hinge = empty(f"HINGE_{name}", parent, matrix=frame(origin, x_axis, up))
    node = empty(f"CTRL_{name}", hinge, matrix=world_matrix(hinge))
    node["ctrl_type"] = kind
    node["axis"] = "X"
    node["min"], node["max"] = limits
    node["rest"] = rest
    node["group"] = group
    node["positive"] = positive
    node["unit"] = unit
    for key, value in extras.items():
        node[key] = value
    return node


def pose(node, value):
    """Move a control to a value in its own unit, from zero."""
    import math

    node.rotation_mode = "XYZ"
    if node["ctrl_type"] == "translation":
        node.location.x = value
    else:
        scale = node.get("deg_per_unit", 1) if node["unit"] == "normalized" else 1
        node.rotation_euler.x = math.radians(value * scale)
