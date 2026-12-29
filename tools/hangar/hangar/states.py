"""The two lights the hangar is baked in, and the jet that stands in them."""

import math
from contextlib import contextmanager

import bpy
from mathutils import Vector

from . import layout, materials, panel, tunnel, worklights
from .layout import CENTER_X, DOORS_Y, FLOOR_Z

STATES = ("lit", "daylight")
LAMPS = "Lamps"

FLOOD_RADIANCE = 23.0
FLOOD_COLOR = (1.0, 0.74, 0.46)

SUN_ELEVATION_DEGREES = 27
# From the doors towards the visitor, beside the jet
SUN_TOWARDS = Vector((-0.16, 1.0, 0))
SUN_IRRADIANCE = 20.0
SUN_ANGLE_DEGREES = 1.2


def import_jet(path):
    """The jet as it stands parked, and the height of its belly at the panel."""
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=str(path))
    jet = [node for node in bpy.data.objects if node not in before]
    collection = bpy.data.collections.new("Jet")
    bpy.context.scene.collection.children.link(collection)
    for node in jet:
        for owner in list(node.users_collection):
            owner.objects.unlink(node)
        collection.objects.link(node)
        node.animation_data_clear()
        if node.get("visible_default") is False or node.name.startswith("CKPT_Hit"):
            for each in (node, *node.children_recursive):
                each.hide_render = each.hide_viewport = True
    bpy.context.view_layer.update()
    return collection


def belly_height():
    """How high the skin is over the middle of the panel, by a ray from the floor."""
    graph = bpy.context.evaluated_depsgraph_get()
    is_hit, place, *_ = bpy.context.scene.ray_cast(
        graph, Vector((layout.PANEL_X, layout.PANEL_Y, FLOOR_Z + 0.01)), Vector((0, 0, 1))
    )
    if not is_hit:
        raise RuntimeError("no belly over the service panel: is this the jet?")
    return place.z


def _area(name, place, turn, size, radiance, color, state):
    lamp = bpy.data.lights.new(name, "AREA")
    lamp.shape = "RECTANGLE"
    lamp.size, lamp.size_y = size
    lamp.energy = radiance * math.pi * size[0] * size[1]
    lamp.color = color
    _lamp_node(name, lamp, place, turn, state)


def _lamp_node(name, lamp, place, turn, state):
    node = bpy.data.objects.new(name, lamp)
    node.location, node.rotation_euler = place, turn
    node["state"] = state
    # The glowing meshes are what a reflection shows
    node.visible_glossy = node.visible_camera = False
    collection = bpy.data.collections.get(LAMPS)
    if collection is None:
        collection = bpy.data.collections.new(LAMPS)
        bpy.context.scene.collection.children.link(collection)
    collection.objects.link(node)


def add_lamps(belly_z):
    """Lamps where the glowing meshes are: the same light with far less grain."""
    row = layout.STRIP_COUNT * layout.STRIP_PITCH
    # The gaps between the fittings are part of the row's light
    share = layout.STRIP_LENGTH / layout.STRIP_PITCH
    for x in layout.STRIP_ROWS_X:
        place = (x, layout.STRIP_FIRST_Y - row / 2, FLOOR_Z + layout.STRIP_HEIGHT - 0.03)
        _area(
            "Row", place, (0, 0, 0), (layout.STRIP_WIDTH, row),
            materials.STRIP_RADIANCE * share, materials.STRIP_COLOR, "lit",
        )
    gap = 2 * layout.DOOR_TRAVEL
    middle = FLOOR_Z + layout.DOOR_HEIGHT / 2
    _area(
        "Sky", (CENTER_X, DOORS_Y + 0.30, middle), (math.radians(90), 0, 0),
        (gap, layout.DOOR_HEIGHT), materials.DAYLIGHT_RADIANCE, materials.DAYLIGHT_COLOR, "daylight",
    )
    sun = bpy.data.lights.new("Sun", "SUN")
    sun.energy, sun.angle = SUN_IRRADIANCE, math.radians(SUN_ANGLE_DEGREES)
    sun.color = (1.0, 0.95, 0.88)
    down = SUN_TOWARDS.normalized() * math.cos(math.radians(SUN_ELEVATION_DEGREES))
    down.z = -math.sin(math.radians(SUN_ELEVATION_DEGREES))
    _lamp_node("Sun", sun, (0, 0, 20), down.to_track_quat("-Z", "Y").to_euler(), "daylight")
    lamp = layout.OVERHEAD
    _area(
        "Overhead", (lamp.x, lamp.y, lamp.z - 0.03), (0, 0, layout.DESK.to_euler().z),
        layout.OVERHEAD_SIZE, materials.OVERHEAD_RADIANCE, materials.STRIP_COLOR, "",
    )
    for x in tunnel.FLOODS_X:
        place = tunnel.PLACE @ Vector((x, tunnel.FLOOD_Y - 0.05, tunnel.FLOOD_DEPTH))
        # Its light leans aft, to the plate
        _area("Flood", place, (math.radians(-38), 0, 0), (0.34, 0.08), FLOOD_RADIANCE, FLOOD_COLOR, "")
    for place, turn, size in worklights.places():
        _area("Work", place, turn, size, worklights.RADIANCE, worklights.COLOR, "")
    fill = layout.from_view(-1.7, -1.0, 2.7)
    towards = (layout.DESK.translation + Vector((0, 0, 1)) - fill).to_track_quat("-Z", "Y")
    _area(
        "Fill", fill, towards.to_euler(), (2.4, 1.6),
        materials.FILL_RADIANCE, materials.STRIP_COLOR, "",
    )
    turn = math.radians(panel.LAMP_TURN_DEGREES)
    _area(
        # Clear of the glowing bar it stands for
        "Panel", panel.lamp_place(belly_z) + Vector((0, math.sin(turn), -math.cos(turn))) * 0.008, (turn, 0, 0),
        (panel.LAMP_LENGTH - 0.02, 0.012), materials.WORK_LAMP_RADIANCE, (1.0, 0.93, 0.82), "",
    )


# Where each door stands in the file, before a state moves it
_closed_doors_x = {}


def show(state):
    """Set the doors, the lamps and the glowing meshes to a state."""
    for node in bpy.data.objects:
        if "state" in node:
            node.hide_render = node["state"] not in ("", state)
        if "states" in node and not node.name.startswith("DOOR_Hangar"):
            node.hide_render = state not in node["states"]
        if node.name.startswith("DOOR_Hangar"):
            closed_x = _closed_doors_x.setdefault(node.name, node.location.x)
            node.location.x = closed_x + (node["travel_m"] if state == "daylight" else 0)
    bpy.context.view_layer.update()


def set_visible(prefix, is_visible):
    for node in bpy.data.objects:
        if node.name.startswith(prefix):
            node.hide_render = not is_visible


def hide_jet(is_hidden):
    bpy.data.collections["Jet"].hide_render = is_hidden


@contextmanager
def only_jet_over(floor):
    """The jet and the floor alone, for as long as it lasts."""
    jet = set(bpy.data.collections["Jet"].objects)
    others = [n for n in bpy.data.objects if n not in jet and n not in floor and not n.hide_render]
    for node in others:
        node.hide_render = True
    try:
        yield
    finally:
        for node in others:
            node.hide_render = False


def prepare_glowing_meshes():
    """They are seen and reflected, but the lamps beside them do the lighting."""
    for name in ("LIGHT_Strips", "LIGHT_Daylight", "LIGHT_Panel", "LIGHT_Overhead", "LIGHT_Tunnel", "LIGHT_Work"):
        node = bpy.data.objects[name]
        node.visible_diffuse = False
        node.visible_shadow = False
