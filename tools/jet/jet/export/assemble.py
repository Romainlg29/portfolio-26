"""The modules' parts under one root, and what went wrong making them."""

import importlib
import re
import traceback

import bpy

from .. import rig
from . import shade

# In this order: the gear and the engines meet openings the airframe makes
MODULES = ("airframe", "cockpit", "gear", "engines")

EYE = (0, 3.74, 1.00)
GROUND_OFFSET_METERS = 2.426
DUPLICATE_NAME = re.compile(r"\.\d{3}$")


def _length_and_span():
    from .. import shape

    outline = [*shape.LEADING_EDGE, *shape.TIP, *shape.TRAILING_EDGE, *shape.TAIL]
    along = [float(y) for _, y in outline]
    out = [float(x) for x, _ in outline]
    return round(max(along) - min(along), 2), round(2 * max(out), 2)


def _root():
    length_meters, span_meters = _length_and_span()
    return rig.empty(
        "ROOT_Jet",
        extras={
            "ground_offset": GROUND_OFFSET_METERS,
            "length_m": length_meters,
            "span_m": span_meters,
            "pilot_eye_point": list(EYE),
            "cg_note": "origin = approx. centre of gravity",
            "asset_version": "1.0",
            "vr_ready": True,
            "vr_eye_anchor": "VR_Eye_C",
            "hud": "none (helmet-mounted display)",
        },
    )


def _build(name, problems, *arguments):
    """One module's parts; what a failing one half made is taken out again."""
    before = set(bpy.data.objects)
    try:
        importlib.import_module(f"jet.{name}").build(*arguments)
    except ModuleNotFoundError as error:
        # A missing dependency of the module's own is a failure of it
        is_missing = error.name == f"jet.{name}"
        reason = "is missing" if is_missing else f"failed: {error}"
        problems.append(f"module {name} {reason}")
    except Exception as error:
        traceback.print_exc()
        problems.append(f"module {name} failed: {type(error).__name__}: {error}")
    else:
        return sorted(node.name for node in set(bpy.data.objects) - before)
    for node in set(bpy.data.objects) - before:
        bpy.data.objects.remove(node, do_unlink=True)
    return []


def _find_loose_ends(root, problems):
    """Names Blender had to change, and parts nobody put under the root."""
    bpy.context.view_layer.update()
    inside = {root, *root.children_recursive}
    for node in bpy.context.scene.objects:
        if node.type in {"CAMERA", "LIGHT"}:
            continue
        if DUPLICATE_NAME.search(node.name) and node.type == "EMPTY":
            problems.append(f"node {node.name}: its name is taken")
        if node not in inside:
            problems.append(f"node {node.name}: not under {root.name}, left out")
            bpy.data.objects.remove(node, do_unlink=True)


def rest_at_zero(root):
    """Every control at zero, as the reference is written: aeronautic measures
    a control's travel from the pose it finds, then poses it at its rest."""
    for node in root.children_recursive:
        if node.name.startswith("CTRL_") and "ctrl_type" in node:
            # Whichever way it turns its mode stays: its clip is keyed in it
            node.rotation_euler.x = 0
            node.rotation_quaternion = (1, 0, 0, 0)
            node.location.x = 0


def jet(detail):
    """The whole jet at a detail, 0 to 2. Returns its root and a report."""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    problems = []
    root = _root()
    owners = {}
    for name in MODULES:
        for node in _build(name, problems, root, detail):
            owners[node] = name
    _find_loose_ends(root, problems)
    rest_at_zero(root)
    bpy.context.view_layer.update()
    shade.bake(owners)
    return root, {"detail": detail, "owners": owners, "problems": problems}


def stores():
    """The missiles and trolleys of `stores.py`, each a root of its own."""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    problems = []
    root = rig.empty("ROOT_Stores")
    names = _build("stores", problems, root, 0)
    bpy.context.view_layer.update()
    return {"owners": dict.fromkeys(names, "stores"), "problems": problems}
