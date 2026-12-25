"""The named clips, laid out so that glTF gets one animation a name.

A clip moves many nodes. However a module keyed it (an action a node, one
action with a slot a node, or tracks), it leaves here as a muted track of the
clip's name on every node it moves, which the exporter joins by name.
"""

import re

import bpy

CLIP = re.compile(r"^(ANIM_\w+?)(?:\.\d{3})?$")


def _clip_name(*names):
    for name in names:
        found = CLIP.match(name or "")
        if found:
            return found.group(1)
    return None


def _slot_for(action, node):
    named = [slot for slot in action.slots if slot.name_display == node.name]
    return named[0] if named else None


def _from_animation_data(node):
    """A node's own action and strips, as (clip, action, slot)."""
    data = node.animation_data
    if not data:
        return
    if data.action:
        yield _clip_name(data.action.name), data.action, data.action_slot
    for track in data.nla_tracks:
        for strip in track.strips:
            if strip.action:
                slot = strip.action_slot
                yield _clip_name(track.name, strip.name, strip.action.name), strip.action, slot


def _collect(root, problems):
    """Every (clip, node): (action, slot) there is."""
    found = {}
    for node in root.children_recursive:
        for clip, action, slot in _from_animation_data(node):
            if clip:
                found[clip, node.name] = (action, slot)
            else:
                problems.append(f"node {node.name}: action {action.name} is no ANIM_ clip")
        # Slots of an action the node is not on now, a second clip's
        for action in bpy.data.actions:
            clip = _clip_name(action.name)
            slot = _slot_for(action, node)
            if clip and slot:
                found.setdefault((clip, node.name), (action, slot))
    return found


def _curves(action, slot):
    for layer in action.layers:
        for strip in layer.strips:
            bag = strip.channelbag(slot or action.slots[0])
            yield from bag.fcurves if bag else ()


def _stand_at_start(node, action, slot):
    """Leave a node as its clip begins: keying it left it as the clip ends."""
    start = action.frame_range[0]
    for curve in _curves(action, slot):
        if curve.data_path in ("location", "rotation_euler", "rotation_quaternion", "scale"):
            getattr(node, curve.data_path)[curve.array_index] = curve.evaluate(start)


def normalize(root, problems):
    """Lay every clip out as tracks. Returns each clip's nodes."""
    found = _collect(root, problems)
    names = {}
    for (_, name), (action, slot) in found.items():
        # A control stands at zero, and aeronautic poses it at its rest
        if not name.startswith("CTRL_"):
            _stand_at_start(bpy.data.objects[name], action, slot)
    for node in root.children_recursive:
        node.animation_data_clear()
    for (clip, name), (action, slot) in sorted(found.items(), key=lambda each: each[0]):
        data = bpy.data.objects[name].animation_data_create()
        track = data.nla_tracks.new()
        track.name = clip
        strip = track.strips.new(clip, round(action.frame_range[0]), action)
        if slot:
            strip.action_slot = slot
        track.mute = True
        names.setdefault(clip, []).append(name)
    return names
