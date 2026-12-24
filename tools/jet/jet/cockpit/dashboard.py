"""The main panel: the panoramic screen and its bezel, the hood over them, the
standby pod below and the glare shield running forward to the windscreen."""

import numpy as np

from . import layout
from .fittings import corner_places, screws, stitches
from .part import Part
from .solids import basis, box, grid, loft, mirror_x, prism, round_rectangle

BEZEL = 0.012
STANDBY_SIZE = (0.104, 0.078)
STANDBY_LIFT = 0.0075
POD_DEPTH = 0.004


def add(part, detail):
    _bezel(part, detail)
    _hood(part, detail)
    _cheeks(part, detail)
    _lip(part, detail)
    _pod(part, detail)
    _glare_shield(part, detail)
    _tracker(part, detail)


# --- Screens --------------------------------------------------------------------
def make_screens(parent, detail):
    """The two displays: meshes of their own, each over the whole of its UVs."""
    width, height = layout.SCREEN_SIZE
    u = np.linspace(0, 1, detail.pick(49, 25, 13))
    v = np.array([1.0, 0.5, 0.0]) if detail.is_hero else np.array([1.0, 0.0])
    across, up = np.meshgrid((u - 0.5) * width, layout.SCREEN_CENTRE_Z + (v - 0.5) * height)
    _screen(
        "CKPT_Screen_Main_C",
        "Screen_Main",
        parent,
        layout.on_cylinder(across, up),
        u,
        v,
        {
            "ctrl_id": "screen_main",
            "label": "Panoramic touchscreen",
            "resolution_hint": "3840x1152",
            "size_m": [width, height],
            "curved": True,
            "curve_radius_m": layout.SCREEN_RADIUS,
            "curve_axis_point": [layout.EYE[0], layout.EYE[1], layout.SCREEN_CENTRE_Z],
            "uv_origin": "bottom_left",
            "portals": 4,
        },
    )
    pod = layout.pod_matrix()
    u, v = np.array([0.0, 1.0]), np.array([1.0, 0.0])
    x, y = np.meshgrid((u - 0.5) * STANDBY_SIZE[0], (v - 0.5) * STANDBY_SIZE[1])
    points = np.stack([x, y, np.full_like(x, STANDBY_LIFT)], -1) @ np.array(pod)[:3, :3].T
    _screen(
        "CKPT_Screen_Standby_C",
        "Screen_Standby",
        parent,
        points + np.array(pod)[:3, 3],
        u,
        v,
        {
            "ctrl_id": "screen_standby",
            "label": "Standby display",
            "resolution_hint": "1024x768",
            "size_m": list(STANDBY_SIZE),
            "curved": False,
            "uv_origin": "bottom_left",
            "portals": 1,
        },
    )


def _screen(name, material, parent, points, u, v, extras):
    uv = np.stack(np.meshgrid(u, v), -1)
    solid = grid(points, uv=uv)
    part = Part()
    part.add_exact(solid, material)
    return part.finish(
        name, parent, {"interactive": True, "ctrl_kind": "touchscreen", **extras}, shaded=False
    )


def _bezel(part, detail):
    """A frame of black plastic, bent to the screen's arc."""
    width, height = layout.SCREEN_SIZE
    count = detail.steps(40)

    def loop(offset, towards):
        x, y = width / 2 + offset, height / 2 + offset
        across = np.concatenate([np.linspace(-x, x, count), np.linspace(x, -x, count)])
        up = np.concatenate([np.full(count, -y), np.full(count, y)]) + layout.SCREEN_CENTRE_Z
        return layout.on_cylinder(across, up, layout.SCREEN_RADIUS - towards)

    rings = [
        (0.0, -0.001),
        (0.0004, 0.0022),
        (0.0014, 0.0032),
        (BEZEL - 0.002, 0.0032),
        (BEZEL, 0.0014),
        (BEZEL + 0.001, -0.012),
    ]
    if detail.is_far:
        rings = [rings[0], rings[3], rings[5]]
    points = np.stack([loop(*ring) for ring in rings])
    part.add(grid(points, closed=True), "Cockpit_MetalDark")


# --- Hood -----------------------------------------------------------------------
def _hood_path(detail):
    """Up one side of the screen, over it and down the other: metres along the
    arc, height, and which way is out."""
    x = layout.SCREEN_SIZE[0] / 2 + BEZEL + 0.001
    top = layout.SCREEN_CENTRE_Z + layout.SCREEN_SIZE[1] / 2 + BEZEL + 0.001
    bottom, radius = 0.462, 0.034
    corner = np.linspace(0, np.pi / 2, detail.pick(9, 5, 4))
    left = np.column_stack([np.full(detail.steps(8), -x), np.linspace(bottom, top - radius, detail.steps(8))])
    turn = np.column_stack([-x + radius - radius * np.cos(corner), top - radius + radius * np.sin(corner)])
    half = detail.steps(20)
    over = np.column_stack([np.linspace(-x + radius, 0, half), np.full(half, top)])
    path = np.vstack([left[:-1], turn, over[1:]])
    path = np.vstack([path, path[-2::-1] * (-1, 1)])
    out = np.vstack(
        [
            np.tile((-1.0, 0.0), (len(left) - 1, 1)),
            np.column_stack([-np.cos(corner), np.sin(corner)]),
            np.tile((0.0, 1.0), (half - 1, 1)),
        ]
    )
    return path, np.vstack([out, out[-2::-1] * (-1, 1)])


HOOD_SECTION = np.array(
    [
        # Towards the pilot, out from the screen
        (-0.055, 0.000),
        (0.046, 0.000),
        (0.0535, 0.0025),
        (0.0575, 0.0080),
        (0.0575, 0.0150),
        (0.0530, 0.0205),
        (0.0440, 0.0235),
        (0.0150, 0.0255),
        (-0.055, 0.0245),
    ]
)


def _hood_points(path, out, towards, outward):
    angle = path[:, 0] / layout.SCREEN_RADIUS
    inward = np.stack([-np.sin(angle), -np.cos(angle), np.zeros_like(angle)], 1)
    tangent = np.stack([np.cos(angle), -np.sin(angle), np.zeros_like(angle)], 1)
    normal = tangent * out[:, :1] + np.array([0, 0, 1.0]) * out[:, 1:]
    # The overhang shrinks down the sides, clear of the hands on the consoles
    low = np.clip((path[:, 1] - 0.47) / 0.24, 0, 1)
    reach = np.where(np.asarray(towards) > 0, 0.50 + 0.50 * low, 1.0)
    base = layout.on_cylinder(path[:, 0], path[:, 1])
    return base + inward * (towards * reach)[:, None] + normal * outward, normal


def _hood(part, detail):
    path, out = _hood_path(detail)
    section = HOOD_SECTION[[0, 1, 3, 5, 8]] if detail.is_far else HOOD_SECTION
    rings = np.stack([_hood_points(path, out, *point)[0] for point in section], 1)
    along = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(path, axis=0), axis=1))])
    around = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(section, axis=0), axis=1)), [0.25]])
    uv = [[(x, y) for x in around] for y in along]
    part.add(grid(rings, closed=True, uv=uv), "Cockpit_Rubber")
    # A skirt behind it, down into the shield. Longer than the corner is round,
    # it would cross itself there
    skirt = np.stack([_hood_points(path, out, -0.053, down)[0] for down in (0.004, -0.032)], 1)
    part.add(grid(skirt), "Cockpit_Rubber")
    for towards, outward in ((0.0405, 0.0238), (0.0330, 0.0245)):
        line, normal = _hood_points(path, out, towards, outward)
        stitches(part, line[3:-3], normal[3:-3], detail)


def _cheeks(part, detail):
    """What closes the gap between the hood's sides and the walls."""
    z = np.linspace(0.462, float(layout.ledge_z(4.36)) - 0.004, detail.pick(5, 3, 2))
    inner = layout.on_cylinder(np.full_like(z, 0.414), z, layout.SCREEN_RADIUS + 0.012)
    outer = inner.copy()
    outer[:, 0] = float(layout.clear_half_width(inner[0, 1])) + 0.001
    cheek = grid(np.stack([inner, outer], 1)[::-1])
    part.add(cheek, "Cockpit_Interior")
    part.add(mirror_x(cheek), "Cockpit_Interior")


def _lip(part, detail):
    """The rounded edge under the bezel, back into the dark above the knees."""
    across = np.linspace(-0.425, 0.425, detail.steps(36))
    profile = [
        (0.7240, 0.4950),
        (0.7130, 0.4910),
        (0.7080, 0.4840),
        (0.7090, 0.4750),
        (0.7160, 0.4690),
        (0.8200, 0.4660),
    ]
    if detail.is_far:
        profile = [profile[0], profile[2], profile[5]]
    points = np.stack([layout.on_cylinder(across, z, radius) for radius, z in profile])
    part.add(grid(points), "Cockpit_Interior")


# --- Pod --------------------------------------------------------------------------
def _pod(part, detail):
    """The housing of the standby display and its buttons."""
    pod = layout.pod_matrix()
    steps = detail.pick(4, 2, 1)
    shell = prism(
        round_rectangle(0.424, 0.116, 0.022, steps), 0.0, 0.006, detail.bevel, bottom=-0.060, floor=True
    )
    # Narrower at the foot, as it hangs from the panel
    narrow = 1 - 0.10 * np.clip(-shell.vertices[:, 1:2] / 0.058, 0, 1)
    shell.vertices = shell.vertices * np.hstack([narrow, np.ones_like(narrow), np.ones_like(narrow)])
    part.add(shell.at(pod), "Cockpit_Interior")
    if detail.is_far:
        return
    for side in (-1, 1):
        part.add(_knob_housing(side, steps), "Cockpit_Interior")
    width, height = STANDBY_SIZE
    outer = round_rectangle(width + 0.018, height + 0.016, 0.006, steps)
    rings = [
        np.column_stack([outer, np.full(len(outer), POD_DEPTH - 0.002)]),
        np.column_stack([outer, np.full(len(outer), STANDBY_LIFT + 0.0012)]),
        np.column_stack([outer * (0.985, 0.98), np.full(len(outer), STANDBY_LIFT + 0.0024)]),
    ]
    inner = round_rectangle(width, height, 0.0004, steps)
    rings += [
        np.column_stack([inner, np.full(len(inner), z)])
        for z in (STANDBY_LIFT + 0.0018, STANDBY_LIFT - 0.001)
    ]
    frame = grid(np.stack(rings), closed=True)
    frame.faces = [face[::-1] for face in frame.faces]
    part.add(frame.at(pod), "Cockpit_MetalDark")


def _knob_housing(side, steps):
    """A wedge that grows out of the pod's end to a knob's own panel."""
    pod, face = (np.array(each) for each in (layout.pod_matrix(), layout.pod_knob_matrix(side)))
    foot = round_rectangle(0.060, 0.082, 0.010, steps, (side * 0.176, 0.006))
    rings = [
        ring @ frame[:3, :3].T + frame[:3, 3]
        for frame, ring in (
            (pod, np.column_stack([foot, np.full(len(foot), -0.004)])),
            (face, _at_height(round_rectangle(0.056, 0.056, 0.006, steps), -0.002)),
            (face, _at_height(round_rectangle(0.054, 0.054, 0.005, steps), 0.0)),
        )
    ]
    return loft(rings, cap_start=False)


def _at_height(outline, height):
    return np.column_stack([outline, np.full(len(outline), height)])


# --- Glare shield -------------------------------------------------------------------
def _crown(y):
    """The shield's height along the centre line."""
    stations = [(4.38, 0.772), (4.52, 0.773), (4.72, 0.757), (5.0, 0.706), (5.4, 0.632), (5.93, 0.560)]
    return np.interp(y, *np.array(stations).T)


def shield_z(x, y):
    """The glare shield's height."""
    wide = np.maximum(layout.clear_half_width(y), 1e-3)
    share = np.clip(np.abs(x) / wide, 0, 1)
    power = np.interp(y, (4.37, 4.50, 4.80, 5.90), (26, 14, 5, 2.6))
    ledge = layout.ledge_z(y) - 0.004
    return ledge + np.maximum(_crown(y) - ledge, 0) * (1 - share**power)


def _glare_shield(part, detail):
    share = np.sin(np.linspace(-np.pi / 2, np.pi / 2, detail.pick(33, 17, 9)))
    start_wide = float(layout.clear_half_width(4.37)) + 0.001
    x0 = share * start_wide
    # Just under the hood's back edge
    tucked = layout.SCREEN_RADIUS + detail.pick(0.051, 0.047, 0.030)
    y0 = layout.EYE[1] + np.sqrt(tucked**2 - x0**2)
    t = np.linspace(0, 1, detail.pick(22, 11, 5))[:, None] ** 1.3
    y = y0 + (5.935 - y0) * t
    x = share * np.maximum(layout.clear_half_width(y) + 0.001, 0.002)
    # A coarse hood cuts its corners: the shield stays under them
    points = np.stack([x, y, shield_z(x, y) - detail.pick(0, 0.002, 0.009)], -1)
    part.add(grid(points[::-1]), "Cockpit_Interior")
    if detail.is_far:
        return
    # Hot-air slots that keep the windscreen clear
    for side in (-1, 1):
        for index in range(detail.pick(16, 0, 0)):
            y = 4.90 + index * 0.034
            x = side * (float(layout.clear_half_width(y)) * 0.80)
            z = float(shield_z(x, y))
            slope = float(shield_z(x + 0.004, y) - shield_z(x - 0.004, y)) / 0.008
            fall = float(shield_z(x, y + 0.01) - shield_z(x, y - 0.01)) / 0.02
            slot = box((0.012, 0.024, 0.0045))
            part.add(slot.at(basis((x, y, z - 0.0014), (1, 0, slope), (0, 1, fall))), "Panel_Black")
    # Two seams where the covering's pieces meet
    for side in (-1, 1):
        y = np.linspace(4.53, 5.55, 60)
        x = side * layout.clear_half_width(y) * 0.52
        line = np.stack([x, y, shield_z(x, y) + 0.0006], 1)
        stitches(part, line, np.tile((0, 0, 1.0), (len(y), 1)), detail, 0.008)


def _tracker(part, detail):
    """The helmet tracker's low box on the hood, with its two windows."""
    y, x = 4.585, 0.0
    z = float(shield_z(x, y))
    base = prism(
        round_rectangle(0.150, 0.075, 0.012, detail.pick(4, 2, 1)), 0.016, 0.005, detail.bevel, bottom=-0.006
    )
    base.vertices[:, 0] *= 1 - 0.12 * np.clip(base.vertices[:, 1] / 0.0375, -1, 1)
    part.add(base.at((x, y, z)), "Cockpit_MetalDark")
    if detail.is_far:
        return
    for across in (-0.045, 0.045):
        glass = box((0.026, 0.004, 0.0075), (across, y - 0.0372, z + 0.0065), 0.001, detail.fine_bevel)
        part.add(glass, "Panel_Black")
    frame = basis((x, y, z + 0.0155), (1, 0, 0), (0, 1, 0))
    screws(part, frame, corner_places(0.118, 0.058, 0.004), detail)
