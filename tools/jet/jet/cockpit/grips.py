"""What the pilot's hands and feet move: stick, throttle, pedals, the gear
lever and the canopy handle."""

import numpy as np
from mathutils import Matrix, Vector

from .. import rig
from . import layout
from .fittings import screws
from .part import Part
from .solids import (
    basis,
    box,
    circle,
    curve,
    lathe,
    loft,
    prism,
    round_rectangle,
    sweep,
    tube,
)
from .switches import PLATE, axes, hit, visible

STICK_PIVOT = (0.370, 4.100, 0.405)
STICK_HEAD_LEAN = 0.42
THROTTLE_PIVOT = (-0.377, 3.970, 0.325)
THROTTLE_TRAVEL_DEGREES = 40
ARCH_RADIUS = 0.122
SLOT_X = 0.028
PEDAL_X = 0.140
PEDAL_TRAVEL = 0.08


def add(part, parent, detail):
    _stick(part, parent, detail)
    _throttle(part, parent, detail)
    for side in (-1, 1):
        _pedal(parent, side, detail)
    _gear_lever(part, parent, detail)
    if not detail.is_far:
        _canopy_handle(part, parent, detail)


def _squircle(half_x, half_y, sides, power=2.6):
    """A rounded section, counter-clockwise."""
    angle = np.linspace(0, 2 * np.pi, sides, endpoint=False)
    c, s = np.cos(angle), np.sin(angle)
    return np.column_stack(
        [np.sign(c) * np.abs(c) ** (2 / power) * half_x, np.sign(s) * np.abs(s) ** (2 / power) * half_y]
    )


def _smooth_stations(stations, count):
    stations = np.asarray(stations, float)
    return curve(stations, count)


def _press(parent, name, spot, ctrl_id, group, travel, detail):
    """A small sliding control on a grip, pressed along its -Z."""
    origin, _, up, out = axes(spot)
    return rig.control(
        name,
        origin,
        -out,
        (0, travel),
        group,
        "press",
        parent,
        up=up,
        kind="translation",
        unit="m",
        ctrl_id=ctrl_id,
    )


def _castle_hat(detail, size=1.0):
    """A four-way hat: a stem and a cup with four points."""
    sides = detail.pick(24, 12, 6)
    angle = np.linspace(0, 2 * np.pi, sides, endpoint=False)
    lobes = 1 + 0.16 * np.cos(4 * angle)
    ring = np.stack([np.cos(angle), np.sin(angle)], 1)
    rings = [
        np.column_stack([ring * radius * size * (lobes[:, None] if wavy else 1), np.full(sides, z * size)])
        for radius, z, wavy in (
            (0.0036, 0.0, False),
            (0.0036, 0.0030, False),
            (0.0062, 0.0042, True),
            (0.0068, 0.0066, True),
            (0.0058, 0.0074, True),
            (0.0030, 0.0058, False),
        )
    ]
    return loft(rings, cap_start=False)


def _push(detail, radius=0.0050):
    return lathe(
        [
            (radius * 1.25, 0),
            (radius * 1.25, 0.0012),
            (radius, 0.0016),
            (radius, 0.0048),
            (radius * 0.8, 0.0060),
        ],
        detail.sides(18),
    )


# --- Stick ---------------------------------------------------------------------------
# height, forward offset, half width, half depth
STICK_STATIONS = [
    (0.0660, -0.0010, 0.0245, 0.0290),
    (0.0700, -0.0010, 0.0262, 0.0310),
    (0.0745, -0.0008, 0.0245, 0.0290),
    (0.0830, 0.0000, 0.0175, 0.0230),
    (0.1000, 0.0000, 0.0178, 0.0240),
    (0.1200, 0.0004, 0.0190, 0.0255),
    (0.1400, 0.0015, 0.0185, 0.0248),
    (0.1600, 0.0030, 0.0175, 0.0236),
    (0.1760, 0.0050, 0.0186, 0.0244),
    (0.1920, 0.0070, 0.0245, 0.0278),
    (0.2060, 0.0085, 0.0288, 0.0292),
    (0.2180, 0.0090, 0.0302, 0.0290),
    (0.2260, 0.0090, 0.0290, 0.0274),
    (0.2290, 0.0090, 0.0268, 0.0252),
]


def _stick_grip(detail):
    """A moulded grip: finger grooves in front, a swell for the palm, a head
    that leans back to the thumb."""
    stations = _smooth_stations(STICK_STATIONS, detail.pick(34, 14, 6))
    sides = detail.pick(28, 12, 6)
    angle = np.linspace(0, 2 * np.pi, sides, endpoint=False)
    front = np.clip(np.sin(angle), 0, 1) ** 2
    rings = []
    for z, forward, half_x, half_y in stations:
        section = _squircle(half_x, half_y, sides, 2.35)
        gripped = np.interp(z, (0.080, 0.090, 0.165, 0.178), (0, 1, 1, 0))
        groove = 0.0026 * gripped * np.cos((z - 0.0925) / 0.0215 * 2 * np.pi)
        section[:, 1] += front * groove
        # The thumb's shelf stands out on the left of the head
        head = np.interp(z, (0.175, 0.205, 0.229), (0, 1, 0.9))
        section[:, 0] -= 0.0030 * head * np.clip(-np.cos(angle), 0, 1) ** 3
        height = z + section[:, 1] * STICK_HEAD_LEAN * head
        rings.append(np.column_stack([section[:, 0], section[:, 1] + forward, height]))
    return loft(rings)


def _stick_boot(detail):
    """A ball joint's cover and a gaiter; the ball hides the hole as it tilts."""
    polar = np.radians(np.linspace(112, 62, detail.pick(9, 5, 3)))
    ball = [(0.046 * np.sin(a), 0.046 * np.cos(a)) for a in polar]
    folds = []
    count = detail.pick(5, 3, 1)
    for index in range(count):
        share = index / count
        radius = 0.0385 * (1 - share) + 0.0170 * share
        z = 0.024 + 0.036 * share
        folds += [(radius, z), (radius + 0.0014, z + 0.0026), (radius - 0.0020, z + 0.0050)]
    return lathe(ball + folds + [(0.0135, 0.062), (0.0135, 0.068)], detail.sides(32))


def _stick_top():
    """The frame of the head's top face: Y forward up its slope, Z out."""
    return basis((0.0, 0.0090, 0.2290), (1, 0, 0), (0, 1, STICK_HEAD_LEAN))


def _stick(part, parent, detail):
    place = Matrix.Translation(STICK_PIVOT)
    roll = rig.control(
        "Stick_Roll", STICK_PIVOT, (0, 1, 0), (-15, 15), "stick", "right", parent, ctrl_id="stick"
    )
    pitch = rig.control(
        "Stick_Pitch", STICK_PIVOT, (1, 0, 0), (-15, 15), "stick", "aft_nose_up", roll, ctrl_id="stick"
    )
    own = Part()
    own.add(_stick_boot(detail).at(place), "Cockpit_Rubber")
    own.add(_stick_grip(detail).at(place), "Cockpit_MetalDark")
    top = place @ _stick_top()
    if not detail.is_far:
        _stick_trimmings(own, place, top, detail)
    own.finish(
        "CKPT_Stick_C",
        pitch,
        {
            "interactive": True,
            "ctrl_id": "stick",
            "ctrl_kind": "lever",
            "label": "SIDE-STICK",
            "vr_grab": True,
            "ctrl_node": "CTRL_Stick_Pitch",
            "ctrl_nodes": ["CTRL_Stick_Roll", "CTRL_Stick_Pitch"],
            **({} if detail.is_far else {"hit_mesh": "CKPT_Hit_stick"}),
        },
    )
    x, y, z = STICK_PIVOT
    rig.empty(
        "VR_Grip_Stick_R",
        pitch,
        (x, y + 0.010, z + 0.150),
        {
            "vr_anchor": "grip",
            "vr_grab": "stick",
            "hand": "right",
            "drives": ["CTRL_Stick_Roll", "CTRL_Stick_Pitch"],
            "range_deg": 15,
        },
    )
    # The ring the gaiter comes out of, fixed to the console
    ring = lathe(
        [
            (0.0560, 0),
            (0.0560, 0.0035),
            (0.0545, 0.0050),
            (0.0490, 0.0050),
            (0.0475, 0.0035),
            (0.0475, -0.004),
        ],
        detail.sides(40),
        cap_end=False,
    )
    foot = Matrix.Translation((x, y, layout.CONSOLE_Z + PLATE))
    part.add(ring.at(foot), "Cockpit_MetalDark")
    if detail.is_far:
        return
    around = [
        (0.0522 * np.cos(a), 0.0522 * np.sin(a), 0.0046) for a in np.linspace(0, 2 * np.pi, 8, endpoint=False)
    ]
    screws(part, foot, around, detail, 0.0022, "Metal_Steel")
    hit(pitch, "stick", (0.070, 0.080, 0.170), Matrix.Translation((x, y, z + 0.130)))
    _stick_controls(pitch, place, top, detail)


def _stick_trimmings(own, place, top, detail):
    """The fixed parts of the grip: bezels, a second hat, a side hat, a paddle."""
    plate = prism(_squircle(0.0228, 0.0208, detail.pick(28, 14, 6), 3.0), 0.0014, 0.0006, detail.fine_bevel)
    own.add(plate.at(top), "Button_Plastic")
    for x, y in ((0.0118, -0.0092),):
        own.add(_castle_hat(detail, 0.92).at(top @ Matrix.Translation((x, y, 0.0012))), "Button_Plastic")
    own.add(_push(detail, 0.0036).at(top @ Matrix.Translation((-0.0118, -0.0135, 0.0012))), "Button_Plastic")
    side = place @ basis((-0.0312, 0.0020, 0.2020), (0, -1, 0), (0.12, 0, 1))
    own.add(_castle_hat(detail, 0.85).at(side), "Button_Plastic")
    paddle = box((0.0220, 0.0030, 0.0300), (0, 0.0300, 0.0880), 0.0012, detail.fine_bevel)
    paddle.vertices[:, 1] += (0.088 - paddle.vertices[:, 2]) * 0.35
    own.add(paddle.at(place), "Button_Plastic")
    if detail.is_hero:
        for z in (0.110, 0.190):
            for sign in (-1, 1):
                x = sign * float(np.interp(z, [s[0] for s in STICK_STATIONS], [s[2] for s in STICK_STATIONS]))
                spot = place @ basis((x * 0.985, -0.006, z), (0, sign, 0), (0, 0, 1))
                screws(own, spot, [(0, 0)], detail, 0.0020, "Metal_Steel")


def _stick_controls(pitch, place, top, detail):
    spot = top @ Matrix.Translation((0.0118, 0.0098, 0.0012))
    node = _press(pitch, "Btn_Stick_01", spot, "btn_stick_01", "stick_grip", 0.003, detail)
    own = Part()
    own.add(_push(detail).at(spot), "Button_Plastic")
    visible(own, node, "CKPT_Btn_Stick_01", "btn_stick_01", "button", "WPN REL", detail)
    hit(node.parent, "btn_stick_01", (0.018, 0.018, 0.022), spot @ Matrix.Translation((0, 0, 0.004)))

    spot = top @ Matrix.Translation((-0.0105, 0.0035, 0.0012))
    node = _press(pitch, "Hat_Stick_01", spot, "hat_stick_01", "stick_grip", 0.002, detail)
    own = Part()
    own.add(_castle_hat(detail, 1.05).at(spot), "Button_Plastic")
    visible(
        own,
        node,
        "CKPT_Hat_Stick_01",
        "hat_stick_01",
        "hat",
        "TRIM",
        detail,
        directions=["up", "down", "left", "right"],
    )
    hit(node.parent, "hat_stick_01", (0.020, 0.020, 0.022), spot @ Matrix.Translation((0, 0, 0.004)))

    pivot = place @ Vector((0.0, 0.0300, 0.1880))
    node = rig.control(
        "Trigger_Stick_01", pivot, (-1, 0, 0), (0, 15), "stick_grip", "pull", pitch, ctrl_id="trigger_stick"
    )
    own = Part()
    own.add(_trigger(detail).at(Matrix.Translation(pivot)), "Button_Plastic")
    visible(own, node, "CKPT_Trigger_Stick_01", "trigger_stick", "trigger", "TRIGGER", detail, stages=2)
    hit(
        node.parent,
        "trigger_stick",
        (0.024, 0.030, 0.044),
        Matrix.Translation(pivot) @ Matrix.Translation((0, 0.004, -0.016)),
    )


def _trigger(detail):
    """A blade hooked for a forefinger, hanging from its pivot."""
    line = curve(
        [
            (0, 0.000, 0.004),
            (0, 0.0060, -0.006),
            (0, 0.0062, -0.018),
            (0, 0.0098, -0.030),
            (0, 0.0150, -0.036),
        ],
        detail.steps(12),
    )
    section = round_rectangle(0.0100, 0.0050, 0.0018, detail.pick(3, 1, 1))
    return sweep(line, section, up=(0, 1, 0))


# --- Throttle ---------------------------------------------------------------------------
def _arch(part, detail):
    """The quadrant's housing: an arch with a slot for each lever."""
    x, y, z = THROTTLE_PIVOT
    base = layout.CONSOLE_Z
    reach = np.arccos((base - z) / ARCH_RADIUS)
    angle = np.linspace(-reach, reach, detail.pick(33, 15, 7))

    def slab(radius, left, right, material, cell=None, bevel=0.0):
        arc = np.column_stack([radius * np.sin(angle), radius * np.cos(angle)])
        # Clockwise in (y, z) seen from +X; drawn the other way round for the prism
        solid = prism(arc[::-1], right, bevel, detail.fine_bevel, bottom=left)
        turn = basis((0, 0, 0), (0, 1, 0), (0, 0, 1))
        solid = solid.at(turn)
        if cell:
            solid = solid.mapped(lambda v: np.column_stack([v[:, 0], np.arctan2(v[:, 1], v[:, 2]) * radius]))
        part.add(solid.at((x, y, z)), material, cell)

    half = SLOT_X - 0.0050
    slab(ARCH_RADIUS, -half, half, "Panel_Black", "arch")
    slab(ARCH_RADIUS, -0.0620, -SLOT_X - 0.0050, "Panel_Black", "arch")
    slab(ARCH_RADIUS, SLOT_X + 0.0050, 0.0620, "Panel_Black", "arch")
    slab(ARCH_RADIUS - 0.010, -0.0600, 0.0600, "Cockpit_Rubber")
    if detail.is_far:
        return
    for left in (-0.0645, 0.0620):
        slab(ARCH_RADIUS + 0.0025, left, left + 0.0025, "Cockpit_MetalDark")
    plate = prism(round_rectangle(0.132, 0.212, 0.004, 3), PLATE - 0.0004, 0.0010, detail.fine_bevel)
    frame = layout.console_matrix(x + 0.0005, 3.968)
    part.add(plate.at(frame), "Cockpit_Grey")
    screws(
        part,
        frame @ Matrix.Translation((0, 0, PLATE - 0.0006)),
        [(a, b) for a in (-0.0595, 0.0595) for b in (-0.099, 0.099)],
        detail,
    )


def _throttle(part, parent, detail):
    _arch(part, detail)
    pivot = Matrix.Translation(THROTTLE_PIVOT)
    node = rig.control(
        "Throttle_C",
        THROTTLE_PIVOT,
        (-1, 0, 0),
        (0, 1),
        "throttle",
        "forward_more_thrust",
        parent,
        unit="normalized",
        ctrl_id="throttle",
        ab_detent=0.85,
        deg_per_unit=THROTTLE_TRAVEL_DEGREES,
    )
    # At idle the lever leans aft by half its travel
    lean = pivot @ Matrix.Rotation(np.radians(THROTTLE_TRAVEL_DEGREES / 2), 4, "X")
    own = Part()
    for side in (-1, 1):
        arm = loft(
            [
                np.column_stack(
                    [
                        _squircle(0.0035, depth, detail.pick(12, 6, 4), 5) + (side * across, 0),
                        np.full(detail.pick(12, 6, 4), z),
                    ]
                )
                for z, depth, across in (
                    (0.060, 0.0110, SLOT_X),
                    (0.150, 0.0115, SLOT_X),
                    (0.190, 0.0130, SLOT_X - 0.002),
                    (0.232, 0.0165, SLOT_X - 0.006),
                    (0.246, 0.0180, SLOT_X - 0.008),
                )
            ]
        )
        own.add(arm.at(lean), "Cockpit_MetalDark")
    own.add(_throttle_grip(detail).at(lean), "Cockpit_MetalDark")
    if not detail.is_far:
        # A rubber sleeve where the palm lies
        own.add(_throttle_grip(detail, (-0.0525, 0.0240), 0.0007).at(lean), "Cockpit_Rubber")
    thumb = lean @ basis((0.0640, -0.0020, 0.2570), (0, 1, 0), (0, 0, 1))
    top = lean @ basis((0.0380, 0.0085, 0.2752), (1, 0, 0), (0, 1, -0.45))
    if not detail.is_far:
        for x in (-0.030, -0.006):
            rocker = box((0.014, 0.010, 0.0060), (x, 0.0205, 0.2650), 0.002, detail.bevel)
            own.add(rocker.at(lean), "Button_Plastic")
        side_hat = thumb @ Matrix.Translation((0.0105, 0.0010, 0))
        own.add(_castle_hat(detail, 0.8).at(side_hat), "Button_Plastic")
        bezel = lathe([(0.0092, -0.002), (0.0092, 0.0006), (0.0080, 0.0012)], detail.sides(20))
        own.add(bezel.at(top), "Button_Plastic")
    visible(
        own,
        node,
        "CKPT_Throttle_C",
        "throttle",
        "lever",
        "THROTTLE",
        detail,
        engines=["L", "R"],
        ab_detent=0.85,
        vr_grab=True,
    )
    grab = lean @ Vector((-0.012, 0.0, 0.257))
    rig.empty(
        "VR_Grip_Throttle_L",
        node,
        grab,
        {
            "vr_anchor": "grip",
            "vr_grab": "throttle",
            "hand": "left",
            "drives": ["CTRL_Throttle_C"],
            "range_deg": THROTTLE_TRAVEL_DEGREES,
        },
    )
    if detail.is_far:
        return
    hit(node.parent, "throttle", (0.136, 0.090, 0.150), lean @ Matrix.Translation((0, 0, 0.215)))
    spot = thumb @ Matrix.Translation((-0.0085, 0.0, 0.0))
    press = _press(node, "Btn_Throttle_01", spot, "btn_throttle_01", "throttle_grip", 0.003, detail)
    own = Part()
    own.add(_push(detail, 0.0046).at(spot), "Button_Plastic")
    visible(own, press, "CKPT_Btn_Throttle_01", "btn_throttle_01", "button", "SPEEDBRAKE", detail)
    hit(press.parent, "btn_throttle_01", (0.018, 0.022, 0.022), spot @ Matrix.Translation((0, 0, 0.004)))
    spot = top @ Matrix.Translation((0, 0, 0.0010))
    press = _press(node, "Hat_Throttle_01", spot, "hat_throttle_01", "throttle_grip", 0.002, detail)
    own = Part()
    own.add(_castle_hat(detail, 1.0).at(spot), "Button_Plastic")
    visible(
        own,
        press,
        "CKPT_Hat_Throttle_01",
        "hat_throttle_01",
        "hat",
        "TDC",
        detail,
        directions=["up", "down", "left", "right", "press"],
    )
    hit(press.parent, "hat_throttle_01", (0.020, 0.020, 0.022), spot @ Matrix.Translation((0, 0, 0.004)))


def _throttle_grip(detail, span=(-0.064, 0.064), proud=0.0):
    """The bar both levers end in, shaped for a left hand laid over it, or a
    sleeve round a span of it."""
    # across, half depth, half height, lift
    stations = _smooth_stations(
        [
            (-0.0640, 0.0120, 0.0090, 0.0),
            (-0.0625, 0.0175, 0.0135, 0.0),
            (-0.0560, 0.0205, 0.0158, 0.0004),
            (-0.0300, 0.0222, 0.0165, 0.0012),
            (0.0000, 0.0226, 0.0168, 0.0016),
            (0.0240, 0.0218, 0.0168, 0.0014),
            (0.0420, 0.0240, 0.0196, 0.0004),
            (0.0590, 0.0244, 0.0200, 0.0),
            (0.0640, 0.0205, 0.0165, 0.0),
        ],
        detail.pick(26, 11, 4),
    )
    if proud:
        stations = stations[(stations[:, 0] >= span[0]) & (stations[:, 0] <= span[1])]
    sides = detail.pick(24, 12, 6)
    rings = []
    for x, half_y, half_z, lift in stations:
        section = _squircle(half_y + proud, half_z + proud, sides, 2.7)
        fingers = np.interp(x, (-0.056, -0.045, 0.02, 0.03), (0, 1, 1, 0))
        below = np.clip(section[:, 0] / half_y, 0, 1) * np.clip(-section[:, 1] / half_z + 0.3, 0, 1)
        section[:, 0] += 0.0030 * fingers * np.cos((x + 0.045) / 0.0205 * 2 * np.pi) * below
        rings.append(np.column_stack([np.full(sides, x), section[:, 0], section[:, 1] + 0.2570 + lift]))
    return loft(rings)


# --- Pedals ------------------------------------------------------------------------------
def _pedal(parent, side, detail):
    name = "L" if side < 0 else "R"
    x = side * PEDAL_X
    origin = (x, 4.920, -0.110)
    node = rig.control(
        f"Pedal_{name}",
        origin,
        (0, 1, 0),
        (-PEDAL_TRAVEL, PEDAL_TRAVEL),
        "pedals",
        "forward",
        parent,
        kind="translation",
        unit="m",
        ctrl_id=f"pedal_{name.lower()}",
    )
    # The plate's frame: X right, Y up its face, Z back at the pilot
    face = basis((x, 4.935, -0.012), (1, 0, 0), (0, 0.50, 0.866))
    own = Part()
    plate = prism(
        round_rectangle(0.100, 0.150, 0.012, detail.pick(4, 2, 1)),
        0.0,
        0.002,
        detail.fine_bevel,
        bottom=-0.007,
        floor=True,
    )
    own.add(plate.at(face), "Cockpit_MetalDark")
    if detail.is_far:
        own.add(box((0.02, 0.02, 0.10), (x, 4.93, -0.08)), "Cockpit_MetalDark")
    else:
        pad = prism(round_rectangle(0.088, 0.112, 0.008, 3), 0.005, 0.0015, detail.fine_bevel)
        own.add(pad.at(face @ Matrix.Translation((0, 0.010, 0))), "Cockpit_Rubber")
        for index in range(detail.pick(8, 4, 0)):
            step = 0.013 * 8 / detail.pick(8, 4, 1)
            rib = box((0.078, 0.0055, 0.0035), (0, -0.036 + index * step, 0.0062), 0.0012, detail.fine_bevel)
            own.add(rib.at(face), "Cockpit_Rubber")
        heel = box((0.100, 0.006, 0.026), (0, -0.074, 0.010), 0.002, detail.fine_bevel)
        own.add(heel.at(face), "Cockpit_MetalDark")
        for edge in (-1, 1):
            cheek = box((0.004, 0.135, 0.022), (edge * 0.052, 0, 0.004), 0.0015, detail.fine_bevel)
            own.add(cheek.at(face), "Cockpit_MetalDark")
            runner = box((0.020, 0.080, 0.018), (x + edge * 0.040, 4.945, -0.110), 0.003, detail.fine_bevel)
            own.add(runner, "Cockpit_MetalDark")
            strut = tube(
                [(x + edge * 0.040, 4.955, -0.104), (x + edge * 0.034, 4.962, 0.006)],
                0.0065,
                detail.sides(10),
            )
            own.add(strut, "Metal_Steel")
        brake = tube(
            [(x, 4.975, 0.020), (x, 5.040, -0.060), (x, 5.050, -0.105)],
            0.006,
            detail.sides(10),
            detail.steps(8),
        )
        own.add(brake, "Metal_Steel")
        hit(
            node.parent,
            f"pedal_{name.lower()}",
            (0.120, 0.080, 0.180),
            Matrix.Translation((x, 4.920, -0.030)),
        )
    visible(own, node, f"CKPT_Pedal_{name}", f"pedal_{name.lower()}", "lever", f"PEDAL {name}", detail)


# --- Levers -------------------------------------------------------------------------------
def _gear_lever(part, parent, detail):
    panel = layout.rise_matrix(-0.4145, layout.RISE_LENGTH / 2 + 0.002) @ Matrix.Translation(
        (-0.0120, 0.0300, PLATE)
    )
    pivot = panel @ Matrix.Translation((0, 0, 0.0110))
    origin, right, _, out = axes(pivot)
    node = rig.control(
        "Lever_Gear_L", origin, -right, (0, 40), "levers", "up", parent, up=out, ctrl_id="lever_gear"
    )
    down = pivot @ Matrix.Rotation(np.radians(-14), 4, "X")
    own = Part()
    # Running back at the pilot, along -Y
    arm = loft(
        [
            np.column_stack(
                [
                    _squircle(w, h, detail.pick(12, 6, 4), 4)[:, 0],
                    np.full(detail.pick(12, 6, 4), y),
                    _squircle(w, h, detail.pick(12, 6, 4), 4)[:, 1],
                ]
            )
            for y, w, h in ((0.008, 0.0046, 0.0060), (-0.030, 0.0040, 0.0050), (-0.066, 0.0034, 0.0042))
        ]
    )
    own.add(arm.at(down), "Button_Plastic")
    if detail.is_far:
        wheel = lathe([(0.0140, -0.007), (0.0140, 0.007)], 6, cap_start=True)
    else:
        wheel = lathe(
            [
                (0.0050, -0.0060),
                (0.0090, -0.0062),
                (0.0100, -0.0082),
                (0.0140, -0.0078),
                (0.0162, -0.0050),
                (0.0168, 0.0),
                (0.0162, 0.0050),
                (0.0140, 0.0078),
                (0.0100, 0.0082),
                (0.0090, 0.0062),
                (0.0050, 0.0060),
            ],
            detail.sides(28),
            cap_start=True,
        )
    axle = basis((0, -0.0760, 0), (0, 1, 0), (0, 0, 1))
    own.add(wheel.at(down @ axle), "Button_Plastic")
    visible(
        own,
        node,
        "CKPT_Lever_Gear_L",
        "lever_gear",
        "lever",
        "GEAR",
        detail,
        states=["DOWN", "UP"],
        linked_clip="ANIM_Gear_Retract",
        vr_grab=True,
    )
    if detail.is_far:
        return
    hit(node.parent, "lever_gear", (0.040, 0.110, 0.050), down @ Matrix.Translation((0, -0.045, 0)))
    for side in (-1, 1):
        lug = box((0.0030, 0.0200, 0.0190), (side * 0.0072, 0, 0.0085), 0.0015, detail.fine_bevel)
        part.add(lug.at(panel), "Cockpit_MetalDark")
    pin = lathe([(0.0020, -0.0100), (0.0020, 0.0100)], detail.sides(8), cap_start=True)
    part.add(pin.at(pivot @ basis((0, 0, 0), (0, 1, 0), (0, 0, 1))), "Metal_Steel")


def _canopy_handle(part, parent, detail):
    """A striped bail on the right wall, pulled up and back to open."""
    origin = (0.4530, 3.560, 0.4780)
    node = rig.control(
        "Handle_Canopy_R", origin, (1, 0, 0), (0, 60), "levers", "open", parent, ctrl_id="handle_canopy"
    )
    place = Matrix.Translation(origin) @ Matrix.Rotation(np.radians(24), 4, "X")
    own = Part()
    bail = curve(
        [
            (0, 0.0, 0.0),
            (0, 0.018, 0.002),
            (0, 0.040, 0.003),
            (0, 0.052, -0.004),
            (0, 0.084, -0.004),
            (0, 0.094, 0.004),
        ],
        detail.steps(16),
    )
    own.add(sweep(bail, circle(0.0048, detail.sides(12))).at(place), "Cockpit_MetalDark")
    grip = lathe(
        [(0.0070, 0), (0.0092, 0.003), (0.0092, 0.043), (0.0070, 0.046)], detail.sides(16), cap_start=True
    )
    turn = place @ basis((0, 0.047, -0.004), (1, 0, 0), (0, 0, -1))
    own.add(grip.at(turn), "Panel_Black", "stripes")
    visible(own, node, "CKPT_Handle_Canopy_R", "handle_canopy", "lever", "CANOPY", detail, vr_grab=True)
    hit(node.parent, "handle_canopy", (0.040, 0.110, 0.060), place @ Matrix.Translation((0, 0.050, 0.0)))
    boss = lathe([(0.0150, 0), (0.0150, 0.006), (0.0110, 0.012), (0.0090, 0.013)], detail.sides(20))
    wall = basis((0.4745, 3.560, 0.4780), (0, 0, 1), (0, 1, 0))
    part.add(boss.at(wall), "Cockpit_MetalDark")
    placard = prism(round_rectangle(0.060, 0.020, 0.002, 2), 0.0006).planar()
    part.add(
        placard.at(basis((0.4635, 3.590, 0.4360), (0, -1, 0), (0, 0, 1))), "Panel_Black", "placard_canopy"
    )
    screws(
        part,
        wall @ Matrix.Translation((0, 0, 0.0055)),
        [(0.0125 * np.cos(a), 0.0125 * np.sin(a)) for a in (0.5, 2.6, 4.7)],
        detail,
        0.0018,
    )
