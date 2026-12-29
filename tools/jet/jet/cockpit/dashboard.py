"""The main panel: the panoramic screen and its bezel, the hood over them, the
standby pod below and the glare shield running forward to the windscreen."""

import numpy as np
from mathutils import Matrix

from .. import rig
from . import layout, legends
from .fittings import corner_places, screws, stitches
from .part import Part
from .solids import Solid, basis, box, grid, lathe, loft, mirror_x, prism, round_rectangle

BEZEL = 0.012
STANDBY_SIZE = (0.104, 0.078)
STANDBY_LIFT = 0.0075
POD_DEPTH = 0.004


def add(part, root, detail):
    _bezel(part, detail)
    _hood(part, detail)
    _shoulders(part, detail)
    _lip(part, detail)
    _pod(part, detail)
    _glare_shield(part, detail)
    _tracker(part, detail)
    _compass(part, root, detail)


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


# Thin at the edge the pilot sees, and as thick as its frame only further in
HOOD_SECTION = np.array(
    [
        # Towards the pilot, out from the screen
        (-0.055, 0.0000),
        (0.0480, 0.0000),
        (0.0560, 0.0004),
        (0.0592, 0.0020),
        (0.0602, 0.0046),
        (0.0588, 0.0072),
        (0.0550, 0.0088),
        (0.0400, 0.0112),
        (0.0120, 0.0155),
        (-0.055, 0.0205),
    ]
)
# How far in from the edge a seam runs along it, and where others cross it
HOOD_SEAMS = (0.0470, 0.0415)
HOOD_CROSS_SEAMS = (0.115, 0.290)


def _hood_top(towards):
    """The covering's upper side, metres out from the screen's opening."""
    top = HOOD_SECTION[6:][::-1]
    return np.interp(towards, top[:, 0], top[:, 1])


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
    section = HOOD_SECTION[[0, 1, 4, 6, 9]] if detail.is_far else HOOD_SECTION
    rings = np.stack([_hood_points(path, out, *point)[0] for point in section], 1)
    along = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(path, axis=0), axis=1))])
    around = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(section, axis=0), axis=1)), [0.25]])
    uv = [[(x, y) for x in around] for y in along]
    part.add(grid(rings, closed=True, uv=uv), "Cockpit_Rubber")
    # A skirt behind it, down into the shield. Longer than the corner is round,
    # it would cross itself there
    skirt = np.stack([_hood_points(path, out, -0.053, down)[0] for down in (0.004, -0.032)], 1)
    part.add(grid(skirt), "Cockpit_Rubber")
    for towards in HOOD_SEAMS:
        line, normal = _hood_points(path, out, towards, _hood_top(towards) + 0.0002)
        stitches(part, line[3:-3], normal[3:-3], detail)
    _hood_cross_seams(part, detail)


def _hood_cross_seams(part, detail):
    """Where the covering's pieces meet: two rows of thread, from its edge back."""
    towards = np.linspace(0.036, -0.050, 12)
    top = layout.SCREEN_CENTRE_Z + layout.SCREEN_SIZE[1] / 2 + BEZEL + 0.001
    for middle in HOOD_CROSS_SEAMS:
        for across in (middle - 0.003, middle + 0.003, -middle - 0.003, -middle + 0.003):
            place, out = np.array([[across, top]]), np.array([[0.0, 1.0]])
            line = [_hood_points(place, out, at, _hood_top(at) + 0.0002)[0][0] for at in towards]
            stitches(part, np.array(line), np.tile((0, 0, 1.0), (len(line), 1)), detail)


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
    stations = [(4.38, 0.7705), (4.52, 0.772), (4.72, 0.757), (5.0, 0.706), (5.4, 0.632), (5.93, 0.560)]
    return np.interp(y, *np.array(stations).T)


def shield_z(x, y):
    """The glare shield's height: level behind the hood, then down a shoulder on
    either side to the sill."""
    wide = np.maximum(layout.clear_half_width(y), 1e-3)
    share = np.clip(np.abs(x) / wide, 0, 1)
    level = np.interp(y, (4.38, 4.60, 4.95), (0.855, 0.70, 0.0))
    power = np.interp(y, (4.30, 4.60, 4.90, 5.90), (2.0, 2.2, 4.0, 2.6))
    ledge = layout.ledge_z(y) - 0.004
    fall = np.clip((share - level) / (1 - level), 0, 1) ** power
    return ledge + np.maximum(_crown(y) - ledge, 0) * (1 - fall)


def front_y(x, detail):
    """The station of the shield's aft edge, just under the hood's back."""
    tucked = layout.SCREEN_RADIUS + detail.pick(0.051, 0.047, 0.030)
    return layout.EYE[1] + np.sqrt(tucked**2 - np.asarray(x) ** 2)


# How the covering turns under at the shield's edge: metres aft, metres down
SHOULDER_ROLL = np.array(
    [
        (-0.006, -0.0010),
        (0.004, -0.0006),
        (0.0095, 0.0030),
        (0.0115, 0.0085),
        (0.0095, 0.0140),
        (0.002, 0.0165),
    ]
)


def _shoulders(part, detail):
    """The shield's rolled edge beside the hood, and the wall that closes what
    is under it."""
    wide = float(layout.clear_half_width(4.30)) + 0.001
    # Closer together towards the wall, where it falls away
    x = 0.372 + (wide - 0.372) * np.linspace(0, 1, detail.pick(13, 6, 2)) ** 0.65
    y = front_y(x, detail)
    top = shield_z(x, y) - detail.pick(0, 0.002, 0.009)
    roll = SHOULDER_ROLL if detail.is_hero else SHOULDER_ROLL[[0, 2, 5]]
    edge = np.stack([np.column_stack([x, y - aft, top - down]) for aft, down in roll])
    low = np.column_stack([x, y + 0.004, np.full_like(x, 0.462)])
    wall = grid(np.stack([edge[-1], low]))
    if not detail.is_far:
        _both_sides(part, grid(edge), "Cockpit_Rubber")
    _both_sides(part, wall, "Cockpit_Grey")
    for side in (-1, 1):
        line = np.column_stack([side * x, y + 0.004, shield_z(x, y + 0.004) + 0.0008])
        stitches(part, line, np.tile((0, 0, 1.0), (len(x), 1)), detail)


def _both_sides(part, solid, material):
    part.add(solid, material)
    part.add(mirror_x(solid), material)


def _glare_shield(part, detail):
    share = np.sin(np.linspace(-np.pi / 2, np.pi / 2, detail.pick(29, 17, 9)))
    start_wide = float(layout.clear_half_width(4.37)) + 0.001
    x0 = share * start_wide
    y0 = front_y(x0, detail)
    t = np.linspace(0, 1, detail.pick(16, 11, 5))[:, None] ** 1.3
    y = y0 + (5.935 - y0) * t
    x = share * np.maximum(layout.clear_half_width(y) + 0.001, 0.002)
    # A coarse hood cuts its corners: the shield stays under them
    points = np.stack([x, y, shield_z(x, y) - detail.pick(0, 0.002, 0.009)], -1)
    # Bound in the hood's leather, which throws less on the windscreen than paint
    part.add(grid(points[::-1]), "Cockpit_Rubber")
    if detail.is_far:
        return
    # Hot-air slots that keep the windscreen clear
    for side in (-1, 1):
        count = detail.pick(16, 8, 0)
        for index in range(count):
            y = 4.90 + index * 0.544 / count
            x = side * (float(layout.clear_half_width(y)) * 0.80)
            z = float(shield_z(x, y))
            slope = float(shield_z(x + 0.004, y) - shield_z(x - 0.004, y)) / 0.008
            fall = float(shield_z(x, y + 0.01) - shield_z(x, y - 0.01)) / 0.02
            slot = box((0.012, detail.pick(0.024, 0.046, 0), 0.0045))
            part.add(slot.at(basis((x, y, z - 0.0014), (1, 0, slope), (0, 1, fall))), "Panel_Black")
    # Two seams where the covering's pieces meet
    for side in (-1, 1):
        y = np.linspace(4.53, 5.55, 60)
        for beside in (-0.003, 0.003):
            x = side * (layout.clear_half_width(y) * 0.52 + beside)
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
    # The camera between them, that watches the helmet
    eye = basis((x, y - 0.0372, z + 0.0085), (1, 0, 0), (0, 0, 1))
    barrel = lathe([(0.0105, -0.004), (0.0105, 0.004), (0.0090, 0.0055), (0.0070, 0.0045)], detail.sides(12))
    part.add(barrel.at(eye), "Cockpit_MetalDark")
    if detail.is_hero:
        part.add(lathe([(0.0068, 0.0040), (0.0040, 0.0060)], 14).at(eye), "Metal_Chrome")


COMPASS_AT = (0.215, 4.500)
COMPASS_WINDOW = (0.040, 0.021)
# How far the card's axis is behind its window
COMPASS_DEPTH = 0.0222


def _compass(part, root, detail):
    """The heading repeater, on a foot of its own on the shield."""
    if detail.is_far:
        return
    x, y = COMPASS_AT
    z = float(shield_z(x, y))
    towards = np.array(layout.EYE) - (x, y, z + 0.03)
    level = np.array([towards[0], towards[1], 0]) / np.hypot(*towards[:2])
    # Its frame's Z looks at the pilot; the housing narrows behind
    face = basis((x, y, z + 0.0285), np.cross((0, 0, 1), level), (0, 0, 1))
    steps = detail.pick(4, 1, 1)
    width, height = COMPASS_WINDOW
    rings = [
        _at_height(round_rectangle(across, up, radius, steps, (0, lift)), at)
        for across, up, radius, lift, at in (
            (0.036, 0.028, 0.010, -0.003, -0.047),
            (0.050, 0.038, 0.012, -0.001, -0.034),
            (0.056, 0.042, 0.010, 0.000, -0.004),
            (0.054, 0.040, 0.009, 0.000, 0.000),
            # And back in through the window
            (width, height, 0.003, 0.000, -0.0015),
            (width + 0.002, height, 0.003, 0.000, -0.020),
        )
    ]
    part.add(loft(rings, cap_end=False).at(face), "Cockpit_MetalDark")
    foot = prism(round_rectangle(0.044, 0.052, 0.008, steps), 0.012, 0.003, detail.fine_bevel, bottom=-0.010)
    turned = basis((x, y, z), np.cross((0, 0, 1), level), -level)
    part.add(foot.at(turned @ Matrix.Translation((0, 0.020, 0))), "Cockpit_Interior")
    # The line the heading is read at
    line = [(-0.0004, -height / 2), (0.0004, -height / 2), (0.0004, height / 2), (-0.0004, height / 2)]
    lubber = Solid(np.column_stack([line, np.full(4, -0.0012)]), [(0, 1, 2, 3)]).planar()
    part.add(lubber.at(face), "Panel_Black", "amber")
    if detail.is_hero:
        screws(part, face, [(a * 0.0235, b * 0.0160, 0.0) for a in (-1, 1) for b in (-1, 1)], detail, 0.0020)
    _compass_card(root, face @ Matrix.Translation((0, 0, -COMPASS_DEPTH)), detail)


def _compass_card(root, axis, detail):
    """A drum about its frame's Y. The control's value is the heading: north
    looks at the pilot at rest, and the drum turns against the aircraft."""
    x_axis, up, towards = (axis.col[i].xyz for i in range(3))
    node = rig.control(
        "Compass_C",
        axis.translation,
        -up,
        (0, 360),
        "compass",
        "clockwise from above",
        root,
        up=towards,
    )
    middle = legends.COMPASS_MIDDLE
    degrees = np.linspace(middle - 180, middle + 180, detail.pick(37, 19, 19))
    angle, radius = np.radians(degrees), legends.COMPASS_RADIUS
    rows = legends.COMPASS_HEIGHT / 2 * np.array([1, -1])
    drum = np.stack(
        [np.column_stack([np.sin(angle), np.full_like(angle, row / radius), np.cos(angle)]) * radius for row in rows]
    )
    laid_flat = np.radians(degrees - middle) * radius
    uv = np.stack([np.column_stack([laid_flat, np.full_like(laid_flat, row)]) for row in rows])
    card = Part()
    card.add(grid(drum, uv=uv).at(axis), "Button_Plastic", "compass")
    card.finish("CKPT_Compass_Card_C", node)
