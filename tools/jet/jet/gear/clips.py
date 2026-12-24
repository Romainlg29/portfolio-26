"""The three clips, keyed at the reference's times, and the links baked to them."""

import math
from itertools import pairwise

import bpy

from .. import rig
from . import links, main_layout, nose

FRAMES_PER_SECOND = 30
LINK_STEP_FRAMES = 2

# clip: node: (second, value) in the control's own unit
GEAR = {
    **{f"CTRL_Door_MainGear_{s}": ((0, 102), (3.17, 102), (3.90, 0)) for s in "LR"},
    **{f"CTRL_Door_MainGearIn_{s}": ((0, 130), (3.17, 130), (3.90, 0)) for s in "LR"},
    # The tyre turns once it is through the doors
    **{f"CTRL_Gear_Main_{s}_Fold": ((0, 0), (0.83, 0), (2.80, main_layout.STOWED_FOLD_DEGREES)) for s in "LR"},
    **{f"CTRL_Gear_Main_{s}_Twist": ((0, 0), (2.40, 0), (2.95, main_layout.STOWED_TWIST_DEGREES)) for s in "LR"},
    **{f"CTRL_Gear_Main_{s}_Oleo": ((0, 0), (0.30, 0), (1.10, main_layout.STOWED_OLEO)) for s in "LR"},
    **{f"CTRL_Door_NoseGear_{s}": ((0, 92), (3.17, 92), (3.90, 0)) for s in "LR"},
    **{f"CTRL_Door_NoseGearAft_{s}": ((0, 92), (3.17, 92), (3.90, 0)) for s in "LR"},
    "CTRL_Gear_Nose_C_Fold": ((0, 0), (0.83, 0), (2.90, 90)),
    "CTRL_Gear_Nose_C_Oleo": ((0, 0), (0.30, 0), (1.10, nose.STOWED_OLEO)),
}
BAY = {f"CTRL_Door_Bay_{s}": ((0, 0), (0.14, 8), (0.80, 104), (1.10, 100)) for s in "LR"}
GUN = {"CTRL_Gun_Door_R": ((0, 0), (0.50, 115)), "CTRL_Gun_Raise_R": ((0, 0), (0.30, 0), (1.03, 0.16))}
CLIPS = {
    "ANIM_Gear_Retract": (GEAR, 4.0),
    "ANIM_Bay_Open": (BAY, 1.5),
    "ANIM_Gun_Deploy": (GUN, 1.33),
}


def build():
    bpy.context.scene.render.fps = FRAMES_PER_SECOND
    for name, (channels, seconds) in CLIPS.items():
        _clip(name, channels, seconds)


def value_at(keys, second):
    """A channel's value, eased between its keys."""
    if second <= keys[0][0]:
        return keys[0][1]
    for (t0, v0), (t1, v1) in pairwise(keys):
        if second <= t1:
            t = (second - t0) / (t1 - t0)
            return v0 + (v1 - v0) * t * t * (3 - 2 * t)
    return keys[-1][1]


def pose_at(name, second):
    """Everything a clip moves, where it is at a time."""
    for node_name, keys in CLIPS[name][0].items():
        node = bpy.data.objects.get(node_name)
        if node:
            rig.pose(node, value_at(keys, second))
    links.settle()


def _clip(name, channels, seconds):
    action = bpy.data.actions.new(name)
    action.use_fake_user = True
    last = 1 + round(seconds * FRAMES_PER_SECOND)
    for node_name, keys in channels.items():
        node = bpy.data.objects.get(node_name)
        if node:
            _key_control(action, node, keys, last)
    _key_links(action, name, last)


def _curve(action, node, path, index, points, interpolation):
    slot = _slot(action, node)
    curve = action.fcurve_ensure_for_datablock(node, path, index=index)
    curve.keyframe_points.add(len(points))
    for key, (frame, value) in zip(curve.keyframe_points, points):
        key.co = (frame, value)
        key.interpolation = interpolation
        key.handle_left_type = key.handle_right_type = "AUTO_CLAMPED"
    curve.update()
    return slot


def _slot(action, node):
    data = node.animation_data_create()
    if data.action != action:
        data.action = action
        named = next((slot for slot in action.slots if slot.name_display == node.name), None)
        data.action_slot = named or action.slots.new("OBJECT", node.name)
    return data.action_slot


def _key_control(action, node, keys, last):
    translates = node["ctrl_type"] == "translation"
    scale = 1 if translates else math.pi / 180
    points = [(1 + second * FRAMES_PER_SECOND, value * scale) for second, value in keys]
    points.append((last, points[-1][1]))
    node.rotation_mode = "XYZ"
    _curve(action, node, "location" if translates else "rotation_euler", 0, points, "BEZIER")


def _key_links(action, name, last):
    """Sample every link along the clip and key those that turn."""
    nodes = [link.node for link in links.LINKS]
    nodes += [end for scissor in links.SCISSORS for end in (scissor.upper, scissor.lower)]
    frames = sorted({*range(1, last, LINK_STEP_FRAMES), last})
    samples = {node: [] for node in nodes}
    for frame in frames:
        pose_at(name, (frame - 1) / FRAMES_PER_SECOND)
        for node in nodes:
            samples[node].append(node.rotation_quaternion.copy())
    pose_at(name, 0)
    for node, turns in samples.items():
        if max((turn - turns[0]).magnitude for turn in turns) < 1e-4:
            continue
        for index in range(4):
            _curve(action, node, "rotation_quaternion", index, [(f, q[index]) for f, q in zip(frames, turns)], "LINEAR")
