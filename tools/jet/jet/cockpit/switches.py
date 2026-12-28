"""Everything that stands on a panel: buttons, knobs, toggles, guards, lamps.

All that moves gets its `HINGE_`, `CTRL_`, visible and hit nodes. Lamps and the
bases switches stand in are joined into the panel they are on.
"""

import numpy as np
from mathutils import Matrix, Vector

from .. import rig
from . import legends
from .fittings import corner_places, screws
from .panels import PANELS
from .part import Part
from .solids import Solid, basis, box, grid, joined, lathe, loft, prism, round_rectangle

PLATE = 0.0035
PRESS_METERS = 0.003
GUARD_HINGE = (0.030, 0.0045)
GUARD_SIZE = (0.030, 0.056, 0.027)

TOGGLE_DEGREES = 25

# Where the reference rig words a control otherwise than its panel does
LABELS = {
    "Knob_Console_R_01": "VOL COM1",
    "Knob_Console_R_02": "VOL COM2",
    "Knob_Panel_C_01": "DISP BRT",
    "Knob_Panel_C_02": "COM VOL",
}


def control_id(name):
    """`Btn_Panel_C_01` is `btn_panel_01` to an app."""
    if "MasterArm" in name:
        return "master_arm"
    return name.lower().replace("_c_", "_")


def axes(matrix):
    """A frame's origin and axes in the world."""
    return matrix.translation, *(Vector(matrix.col[k][:3]).normalized() for k in range(3))


def hit(parent, ctrl_id, size, matrix):
    """The unseen box a ray or a finger finds a control by."""
    solid = box(size).at(matrix)
    node = Part()
    node.add(solid, "Hit_Invisible")
    return node.finish(f"CKPT_Hit_{ctrl_id}", parent, {"hit_for": ctrl_id}, shaded=False)


def visible(part, control, name, ctrl_id, kind, label, detail, hit_id=None, **extras):
    """A control's visible mesh, with what an app reads off it."""
    return part.finish(
        name,
        control,
        {
            "interactive": True,
            "ctrl_id": ctrl_id,
            "ctrl_kind": kind,
            "label": label,
            "ctrl_node": control.name,
            # Far off there are no hit meshes to name
            **({} if detail.is_far else {"hit_mesh": f"CKPT_Hit_{hit_id or ctrl_id}"}),
            **extras,
        },
    )


# --- Shapes ------------------------------------------------------------------------
def knob_solids(size, detail):
    """A knurled knob on Z and the white line that says where it points."""
    radius, height = 0.0088 * size, 0.0165 * size
    if detail.is_far:
        return [(lathe([(radius, 0), (radius, height)], 6), "plain")]
    if not detail.is_hero:
        body = lathe([(radius * 1.32, 0), (radius * 1.02, height * 0.26), (radius * 0.9, height)], 8)
        line = box((0.0016, radius * 0.75, 0.0), (0, radius * 0.40, height + 0.0002))
        return [(body, "plain"), (Solid(line.vertices[4:], [(0, 1, 2, 3)]), "white")]
    ribs = 14
    angle = np.linspace(0, 2 * np.pi, ribs * 2, endpoint=False)
    grip = np.where(np.arange(ribs * 2) % 2, radius, radius * 0.92)
    rings = []
    for z, scale in ((height * 0.24, 1.0), (height * 0.88, 0.96), (height, 0.86)):
        rings.append(
            np.column_stack(
                [np.cos(angle) * grip * scale, np.sin(angle) * grip * scale, np.full(len(angle), z)]
            )
        )
    skirt = lathe(
        [(radius * 1.32, 0), (radius * 1.30, height * 0.12), (radius * 1.02, height * 0.26)],
        detail.sides(18),
        cap_end=False,
    )
    line = joined(
        box((0.0013, radius * 0.75, 0.0006), (0, radius * 0.46, height + 0.0001)),
        box((0.0013, 0.0006, height * 0.55), (0, radius * 0.985, height * 0.6)),
    )
    return [(loft(rings), "plain"), (skirt, "plain"), (line, "white")]


def toggle_base(detail):
    profile = [(0.0068, 0), (0.0066, 0.0018), (0.0046, 0.0026), (0.0040, 0.0040)]
    return lathe(detail.pick(profile, [profile[0], profile[2]], profile), detail.pick(12, 6, 6))


def toggle_solids(detail, tip):
    """A flat lever straight up its Z from the pivot, and the lit band round
    its end that says how it stands."""
    steps = detail.pick(2, 1, 1)

    def ring(width, thick, z):
        outline = round_rectangle(width, thick, min(width, thick) * 0.45, steps)
        return np.column_stack([outline, np.full(len(outline), z)])

    shaft = [ring(0.0036, 0.0034, 0), ring(0.0058, 0.0036, 0.0075), ring(0.0074, 0.0040, 0.0145)]
    end = [ring(0.0074, 0.0040, 0.0145), ring(0.0076, 0.0040, 0.0185), ring(0.0066, 0.0030, 0.0194)]
    if not detail.is_hero:
        shaft, end = [shaft[0], shaft[2]], end[:2]
    return [(loft(shaft, cap_start=False, cap_end=False), "plain"), (loft(end, cap_start=False), tip)]


def button_cap(label, size, height, detail):
    """A cap with its legend, its sides drawn in a little."""
    width, length, radius = size[0] - 0.0004, size[1] - 0.0004, 0.0018
    bevel = 0.0009 if detail.is_hero else 0
    rings = [(0, 0.0), (0, height - bevel)] + ([(bevel, height)] if bevel else [])
    outline = [
        np.column_stack(
            [
                round_rectangle(width - 2 * inset, length - 2 * inset, radius - inset, detail.pick(2, 1, 1)),
                np.full(4 * detail.pick(3, 2, 2), z),
            ]
        )
        for inset, z in rings
    ]
    return loft(outline, cap_start=False).planar()


def guard_lid(detail):
    """A hinged cover over a toggle: its hinge on X at the origin, its lid
    running back along -Y."""
    width, length, height = GUARD_SIZE
    half, thick, sink = width / 2, 0.0016, GUARD_HINGE[1] - 0.0006
    y = -np.linspace(0.0, length, detail.pick(9, 4, 2))
    rise = np.interp(-y / length, (0, 0.18, 0.6, 1), (0.010, height * 0.90, height, height * 0.86))
    round_steps = np.linspace(0, np.pi / 2, detail.pick(4, 2, 1))
    corner = 0.0045
    rings = []
    for at, top in zip(y, rise):

        def arc(cx, cz, radius, start):
            return [(cx + radius * np.cos(a + start), cz + radius * np.sin(a + start)) for a in round_steps]

        outer = [
            (half, -sink),
            *arc(half - corner, top - corner, corner, 0),
            *arc(-half + corner, top - corner, corner, np.pi / 2),
            (-half, -sink),
        ]
        small = corner - thick
        inner = [
            (half - thick, -sink),
            *arc(half - corner, top - corner, small, 0),
            *arc(-half + corner, top - corner, small, np.pi / 2),
            (-half + thick, -sink),
        ]
        rings.append([(x, at, z) for x, z in outer + inner[::-1]])
    shell = loft(rings, cap_start=False, cap_end=False)
    # Close the cut edges at the hinge and at the pilot's end
    count, half_count = len(rings[0]), len(rings[0]) // 2
    last = (len(rings) - 1) * count
    edges = []
    for start, flip in ((0, False), (last, True)):
        for index in range(half_count - 1):
            face = (start + index, start + index + 1, start + count - 2 - index, start + count - 1 - index)
            edges.append(face if flip else face[::-1])
    shell.faces += edges
    lip = box(
        (width * 0.92, 0.0018, height * 0.50), (0, -length + 0.0009, height * 0.52), 0.0006, detail.fine_bevel
    )
    tab = box((width * 0.56, 0.0060, 0.0018), (0, -length - 0.0024, height * 0.42), 0.0006, detail.fine_bevel)
    ribs = [
        box((width * 0.62, 0.0014, 0.0012), (0, -length * share, height * 0.985), 0.0004, detail.fine_bevel)
        for share in np.linspace(0.62, 0.86, detail.pick(5, 0, 0))
    ]
    lid = joined(shell, lip, tab, *ribs)
    # Unfolded: the top in the middle of its cell, a side to either hand
    return lid.mapped(
        lambda at: np.column_stack(
            [
                at[:, 0] + np.sign(at[:, 0]) * np.maximum(height * 0.96 - at[:, 2], 0),
                at[:, 1] + length / 2,
            ]
        )
    )


# --- Items ---------------------------------------------------------------------------
def add_panel(part, parent, name, matrix, detail, corner=0.004):
    """A panel, its legends, its screws and all that stands on it."""
    panel = PANELS[name]
    outline = round_rectangle(panel.width, panel.length, corner, detail.pick(4, 1, 1))
    part.add(prism(outline, PLATE, 0.0011, detail.fine_bevel).planar().at(matrix), "Panel_Black", name)
    face = matrix @ Matrix.Translation((0, 0, PLATE))
    if not detail.is_far:
        between = 1 if panel.length > 0.14 else 0
        screws(
            part, face, corner_places(panel.width, panel.length, 0.0062, -0.0002, between), detail, sides=detail.pick(8, 6, 6)
        )
    for item in panel.items:
        spot = face @ Matrix.Translation((item.x, item.y, 0))
        ITEMS[item.kind](part, parent, item, spot, detail)
    return face


def _knob(part, parent, item, spot, detail):
    solids = knob_solids(item.size, detail)
    if detail.is_far:
        return
    origin, _, up, out = axes(spot)
    ctrl_id = control_id(item.control)
    seen = "ccw_seen_by_pilot" if "Panel" in item.control else "ccw_from_above"
    node = rig.control(
        item.control,
        origin,
        out,
        (-150, 150),
        "knobs",
        seen,
        parent,
        up=up,
        rest=item.rest,
        ctrl_id=ctrl_id,
    )
    own = Part()
    for solid, cell in solids:
        own.add(solid.at(spot), "Button_Plastic", cell)
    visible(
        own, node, f"CKPT_{item.control}", ctrl_id, "rotary", LABELS.get(item.control, item.label), detail
    )
    hit(node.parent, ctrl_id, (0.036, 0.036, 0.028), spot @ Matrix.Translation((0, 0, 0.011)))


def _pressed(parent, item, spot, cap, size, detail):
    """A cap that goes into its panel, with what finds it."""
    origin, _, up, out = axes(spot)
    ctrl_id = control_id(item.control)
    group = "panel_buttons" if "Panel" in item.control else "console_buttons"
    node = rig.control(
        item.control,
        origin,
        -out,
        (0, PRESS_METERS),
        group,
        "press",
        parent,
        up=up,
        kind="translation",
        unit="m",
        ctrl_id=ctrl_id,
    )
    own = Part()
    own.add(cap.at(spot), "Button_Plastic", f"cap_{item.label}")
    visible(own, node, f"CKPT_{item.control}", ctrl_id, "button", item.label, detail)
    hit(node.parent, ctrl_id, size, spot @ Matrix.Translation((0, 0, 0.006)))


def _button(part, parent, item, spot, detail):
    width, length = legends.BUTTON_SIZE
    if detail.is_far:
        return
    outer = round_rectangle(width + 0.0052, length + 0.0052, 0.0026, detail.pick(3, 1, 1))
    inner = round_rectangle(width + 0.0004, length + 0.0004, 0.0018, detail.pick(3, 1, 1))
    rings = [(outer, 0), (outer * 0.985, 0.0030), (inner, 0.0030), (inner, 0)]
    frame = grid(np.stack([np.column_stack([ring, np.full(len(ring), z)]) for ring, z in rings]), closed=True)
    frame.faces = [face[::-1] for face in frame.faces]
    part.add(frame.at(spot), "Cockpit_MetalDark")
    cap = button_cap(item.label, (width, length), 0.0068, detail)
    _pressed(parent, item, spot, cap, (width + 0.012, length + 0.012, 0.020), detail)


def _key(part, parent, item, spot, detail):
    if detail.is_far:
        return
    width, length = legends.KEY_SIZE
    cap = button_cap(item.label, legends.KEY_SIZE, 0.0050, detail)
    _pressed(parent, item, spot, cap, (width + 0.004, length + 0.004, 0.020), detail)


def _lever(part, parent, item, spot, detail, **extras):
    """A toggle and the base it stands in: its node, its id and its pivot."""
    toggle_id = f"tgl_{control_id(item.control)}"
    pivot = spot @ Matrix.Translation((0, 0, 0.0030))
    _origin, right, _up, out = axes(spot)
    node = rig.control(
        f"Toggle_{item.control}",
        pivot.translation,
        right,
        (-TOGGLE_DEGREES, TOGGLE_DEGREES),
        "toggles",
        "aft",
        parent,
        up=out,
        rest=item.rest,
        ctrl_id=toggle_id,
    )
    part.add(toggle_base(detail).at(spot), "Cockpit_MetalDark")
    own = Part()
    for solid, cell in toggle_solids(detail, "white" if item.kind == "toggle" else "amber"):
        own.add(solid.at(pivot), "Button_Plastic", cell)
    visible(
        own,
        node,
        f"CKPT_Toggle_{item.control}",
        toggle_id,
        "toggle",
        item.label,
        detail,
        positions=[-TOGGLE_DEGREES, TOGGLE_DEGREES],
        **extras,
    )
    hit(node.parent, toggle_id, (0.026, 0.030, 0.034), spot @ Matrix.Translation((0, 0, 0.018)))
    return toggle_id


def _toggle(part, parent, item, spot, detail):
    if detail.is_far:
        return
    # Away from the pilot first, as they are written
    states = {"states": list(item.ends)} if item.ends else {}
    _lever(part, parent, item, spot, detail, **states)


def _lamp(part, parent, item, spot, detail):
    """A flat caption that is dark while all is well."""
    if detail.is_far:
        return
    width, length = legends.LAMP_SIZE
    frame = box((width + 0.0020, length + 0.0020, 0.0014), (0, 0, 0.0007), 0.0005, detail.fine_bevel)
    part.add(frame.at(spot), "Cockpit_MetalDark")
    lens = [(-width / 2, -length / 2), (width / 2, -length / 2), (width / 2, length / 2), (-width / 2, length / 2)]
    face = Solid(np.column_stack([lens, np.full(4, 0.0016)]), [(0, 1, 2, 3)]).planar()
    part.add(face.at(spot), "Panel_Black", f"lamp_{item.label}")


def _guard(part, parent, item, spot, detail):
    """A toggle under a red cover hinged on its far side."""
    if detail.is_far:
        return
    name, guard_id = item.control, f"grd_{control_id(item.control)}"
    is_arming = name.startswith("MasterArm")
    states = {"states": ["SAFE", "ARM"]} if is_arming else {}
    toggle_id = _lever(part, parent, item, spot, detail, guarded_by=guard_id, **states)
    _origin, right, _up, out = axes(spot)

    hinge = spot @ Matrix.Translation((0, *GUARD_HINGE))
    guard = rig.control(
        f"Guard_{name}",
        hinge.translation,
        -right,
        (0, 100),
        "guards",
        "open",
        parent,
        up=out,
        ctrl_id=guard_id,
    )
    own = Part()
    own.add(guard_lid(detail).at(hinge), "Guard_Red", "guard_arm" if is_arming else "guard")
    visible(
        own, guard, f"CKPT_Guard_{name}", guard_id, "guard", f"{item.label} guard", detail, guards=toggle_id
    )
    width, length, height = GUARD_SIZE
    hit(
        guard.parent,
        guard_id,
        (width + 0.006, length + 0.006, height + 0.020),
        hinge @ Matrix.Translation((0, -length / 2, height / 2 + 0.002)),
    )
    # The hinge it turns on: two lugs and a pin
    lugs = [
        box((0.0036, 0.0090, 0.0095), (side * (width / 2 + 0.0024), 0, 0.0002), 0.0012, detail.fine_bevel)
        for side in (-1, 1)
    ]
    pin = lathe([(0.0014, -width / 2 - 0.005), (0.0014, width / 2 + 0.005)], detail.sides(8), cap_start=True)
    part.add(joined(*lugs).at(hinge), "Cockpit_MetalDark")
    part.add(pin.at(hinge @ basis((0, 0, 0), (0, 1, 0), (0, 0, 1))), "Metal_Steel")


ITEMS = {
    "knob": _knob,
    "button": _button,
    "key": _key,
    "toggle": _toggle,
    "lamp": _lamp,
    "guard": _guard,
}
