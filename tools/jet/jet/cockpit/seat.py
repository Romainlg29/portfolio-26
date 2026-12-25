"""The ejection seat: rails and catapult, headbox, backrest, pan, harness.

Most of it is laid out in the seat's own leaning frame, `layout.seat_matrix`:
X right, Y forward out of the backrest, Z up the back.
"""

from dataclasses import replace

import numpy as np
from mathutils import Matrix

from .. import rig
from . import layout
from .cushion import Cushion
from .fittings import connector, corner_places, ladder_buckle, screws, strap
from .part import Part
from .solids import (
    basis,
    box,
    circle,
    curve,
    lathe,
    mirror_x,
    prism,
    round_rectangle,
    sweep,
    tube,
)
from .switches import axes, hit, visible

PAN_TILT_DEGREES = 8.0
PAN_LENGTH = 0.40
STRAP_WIDTH = 0.044
# As far as the loop comes out of its housing before the seat goes
EJECT_PULL_METERS = 0.06


def add(part, parent, detail):
    seat = layout.seat_matrix()
    pan = Matrix.Translation((0, 3.905, 0.236)) @ Matrix.Rotation(np.radians(PAN_TILT_DEGREES), 4, "X")
    back = _back_cushion(seat)
    base = _pan_cushion(pan)
    _rails(part, seat, detail)
    _headbox(part, seat, detail)
    _backrest(part, seat, back, detail)
    _pan(part, pan, base, detail)
    _eject_handle(part, parent, pan, detail)
    _seat_levers(part, pan, detail)
    _harness(part, seat, back, base, detail)
    if not detail.is_far:
        _leg_restraints(part, pan, detail)


def _pair(part, solid, material, frame, cell=None):
    part.add(solid.at(frame), material, cell)
    part.add(mirror_x(solid).at(frame), material, cell)


# --- Structure ----------------------------------------------------------------------
def _rails(part, seat, detail):
    """Guide rails on the bulkhead and the two catapult tubes between."""
    low, high = -0.415, 0.800
    middle, length = (low + high) / 2, high - low
    _pair(
        part,
        box((0.034, 0.030, length), (0.155, -0.165, middle), 0.003, detail.fine_bevel),
        "Cockpit_Grey",
        seat,
    )
    _pair(
        part,
        box((0.014, 0.045, length), (0.155, -0.130, middle), 0.002, detail.fine_bevel),
        "Metal_Steel",
        seat,
    )
    if detail.is_far:
        return
    tube_profile = [
        (0.024, low),
        (0.024, 0.55),
        (0.028, 0.552),
        (0.028, 0.60),
        (0.022, 0.604),
        (0.022, 0.80),
        (0.015, 0.808),
    ]
    _pair(part, lathe(tube_profile, detail.sides(20)).at((0.062, -0.135, 0)), "Metal_Titanium", seat)
    for height in (-0.25, 0.0, 0.25, 0.50):
        shoe = box((0.052, 0.050, 0.070), (0.155, -0.112, height), 0.005, detail.bevel)
        _pair(part, shoe, "Cockpit_MetalDark", seat)
        bridge = box((0.30, 0.016, 0.034), (0, -0.098, height), 0.004, detail.bevel)
        part.add(bridge.at(seat), "Cockpit_Grey")
    # The seat hides them lower down
    for x in np.linspace(0.35, 0.75, detail.pick(9, 0, 0)):
        for side in (-1, 1):
            spot = seat @ basis((side * 0.1625, -0.130, x), (0, 1, 0), (0, 0, side))
            screws(part, spot, [(0, 0)], detail, 0.0030, "Cockpit_MetalDark")


def _headbox(part, seat, detail):
    """The parachute's container, the headrest on it, the drogue guns beside
    it and the horns that break the canopy."""
    # Drawn from the side, (y, z), and thickened across
    side_view = np.array(
        [(-0.105, 0.590), (0.010, 0.590), (0.030, 0.640), (0.030, 0.835), (0.005, 0.868), (-0.105, 0.868)]
    )
    shell = prism(side_view, 0.135, 0.010, detail.bevel, bottom=-0.135, floor=True)
    turn = basis((0, 0, 0), (0, 1, 0), (0, 0, 1))
    part.add(shell.at(seat @ turn), "Cockpit_Grey")
    rest = Cushion(
        seat @ basis((0, 0.026, 0.738), (-1, 0, 0), (0, 0, 1)),
        0.232,
        0.205,
        0.060,
        dish=0.016,
        channels=(-0.36, 0.36),
    )
    part.add(rest.solid(detail, 17, 21), "Seat_Fabric")
    # The wings that keep a helmet from rolling off the rest
    wing = prism(
        np.array([(0.020, 0.655), (0.080, 0.690), (0.092, 0.735), (0.080, 0.810), (0.020, 0.845)]),
        0.137,
        0.004,
        detail.bevel,
        bottom=0.124,
        floor=True,
    )
    _pair(part, wing.at(turn), "Cockpit_MetalDark", seat)
    if detail.is_far:
        _pair(part, box((0.066, 0.066, 0.36), (0.178, -0.060, 0.68), 0.012, 1), "Cockpit_MetalDark", seat)
        return
    rest.stitch(part, detail)
    canister = lathe(
        [
            (0.030, 0.50),
            (0.034, 0.505),
            (0.034, 0.60),
            (0.036, 0.602),
            (0.036, 0.640),
            (0.034, 0.642),
            (0.034, 0.800),
            (0.036, 0.803),
            (0.036, 0.842),
            (0.028, 0.856),
            (0.010, 0.860),
        ],
        detail.sides(24),
        cap_start=True,
    )
    _pair(part, canister.at((0.178, -0.060, 0)), "Cockpit_MetalDark", seat)
    for height in (0.560, 0.720):
        band = box((0.060, 0.012, 0.018), (0.152, -0.050, height), 0.002, detail.fine_bevel)
        _pair(part, band, "Metal_Steel", seat)
    horn = lathe(
        [(0.017, 0.862), (0.017, 0.874), (0.012, 0.876), (0.012, 0.892), (0.004, 0.902), (0.0010, 0.903)],
        detail.sides(12),
    )
    _pair(part, horn.at((0.100, -0.060, 0)), "Cockpit_MetalDark", seat)
    if detail.is_hero:
        _headbox_details(part, seat, detail)


def _headbox_details(part, seat, detail):
    for side in (-1, 1):
        face = seat @ basis((side * 0.1352, -0.040, 0.730), (0, side, 0), (0, 0, 1))
        placard = prism(round_rectangle(0.060, 0.040, 0.003, 3), 0.0006).planar()
        part.add(placard.at(face @ Matrix.Translation((0, 0.060, 0))), "Panel_Black", "placard_seat")
        plate = prism(round_rectangle(0.100, 0.085, 0.006, 3), 0.0030, 0.001, 1)
        part.add(plate.at(face @ Matrix.Translation((0, -0.035, 0))), "Cockpit_MetalDark")
        screws(
            part,
            face @ Matrix.Translation((0, -0.035, 0.0028)),
            corner_places(0.100, 0.085, 0.008, 0, 1),
            detail,
            0.0030,
            "Metal_Steel",
        )
        for start, end in ((0.62, 0.80), (0.53, 0.70)):
            line = [
                (side * 0.205, -0.030, start),
                (side * 0.215, -0.020, (start + end) / 2),
                (side * 0.140, -0.095, end),
            ]
            points = [tuple(seat @ Matrix.Translation(p).translation) for p in line]
            part.add(tube(points, 0.0032, 8, 12), "Metal_Steel")
    behind = seat @ basis((0, -0.1052, 0.735), (1, 0, 0), (0, 0, 1))
    plate = prism(round_rectangle(0.225, 0.205, 0.012, 4), 0.004, 0.0015, 1)
    part.add(plate.at(behind), "Cockpit_MetalDark")
    screws(
        part,
        behind @ Matrix.Translation((0, 0, 0.0038)),
        corner_places(0.225, 0.205, 0.010, 0, 2),
        detail,
        0.0030,
        "Metal_Steel",
    )
    placard = prism(round_rectangle(0.060, 0.040, 0.003, 3), 0.0006).planar()
    part.add(placard.at(behind @ Matrix.Translation((0, 0.055, 0.004))), "Panel_Black", "placard_seat")
    for x in (-0.055, 0.055):
        rib = box((0.012, 0.150, 0.007), (x, -0.010, 0.006), 0.002, 1)
        part.add(rib.at(behind), "Cockpit_MetalDark")
    top = seat @ basis((0, -0.045, 0.868), (1, 0, 0), (0, 1, 0))
    lid = prism(round_rectangle(0.200, 0.085, 0.010, 4), 0.004, 0.0015, 1)
    part.add(lid.at(top), "Cockpit_MetalDark")
    screws(
        part,
        top @ Matrix.Translation((0, 0, 0.0038)),
        corner_places(0.200, 0.085, 0.009, 0, 0),
        detail,
        0.0030,
        "Metal_Steel",
    )


# --- Back and pan -----------------------------------------------------------------------
def _back_cushion(seat):
    def lumbar(u, v):
        return 0.014 * np.exp(-(((v + 0.45) / 0.35) ** 2)) + 0.012 * np.abs(u) ** 3

    return Cushion(
        seat @ basis((0, -0.045, 0.295), (-1, 0, 0), (0, 0, 1)),
        0.350,
        0.560,
        0.045,
        channels=(-0.52, -0.08, 0.36),
        seams=(-0.66, 0.66),
        shape=lumbar,
    )


def _pan_cushion(pan):
    # Raised under the thighs and at the sides, split between the legs in front
    def shape(u, v):
        thighs = 0.020 * np.clip(v, 0, 1) ** 1.5
        gap = 0.026 * np.exp(-((u / 0.16) ** 2)) * np.clip((v - 0.1) / 0.6, 0, 1)
        return thighs - gap + 0.012 * np.abs(u) ** 4

    return Cushion(pan, 0.372, PAN_LENGTH, 0.050, channels=(-0.30, 0.22), seams=(-0.62, 0.62), shape=shape)


def _backrest(part, seat, cushion, detail):
    """The shell behind the cushion, with wings at the shoulders and hips."""
    steps = detail.pick(4, 2, 1)
    board = prism(
        round_rectangle(0.420, 0.690, 0.030, steps), 0.0, 0.003, detail.fine_bevel, bottom=-0.030, floor=True
    )
    part.add(board.at(seat @ basis((0, -0.045, 0.280), (-1, 0, 0), (0, 0, 1))), "Cockpit_Grey")
    part.add(cushion.solid(detail, 21, 33), "Seat_Fabric")
    if detail.is_far:
        return
    cushion.stitch(part, detail)
    outline = np.array(
        [
            (-0.075, -0.060),
            (0.045, -0.060),
            (0.050, 0.060),
            (0.012, 0.200),
            (0.004, 0.420),
            (0.030, 0.520),
            (0.022, 0.585),
            (-0.075, 0.600),
        ]
    )
    side = prism(outline, 0.214, 0.004, detail.bevel, bottom=0.200, floor=True)
    _pair(part, side.at(basis((0, 0, 0), (0, 1, 0), (0, 0, 1))), "Cockpit_MetalDark", seat)
    for sign in (-1, 1):
        face = seat @ basis((sign * 0.2138, 0, 0), (0, sign, 0), (0, 0, 1))
        spots = [(sign * -0.055, z) for z in np.linspace(-0.04, 0.58, 9)]
        screws(part, face, spots, detail, 0.0032, "Metal_Steel")


def _pan(part, pan, cushion, detail):
    """The bucket: sides, front, the survival kit under the cushion, and the
    structure down to the floor."""
    half = 0.200
    part.add(cushion.solid(detail, 21, 27), "Seat_Fabric")
    kit = box((0.376, PAN_LENGTH + 0.01, 0.075), (0, 0, -0.036), 0.008, detail.bevel)
    part.add(kit.at(pan), "Cockpit_Interior")
    wall = np.array(
        [
            (-0.262, -0.130),
            (0.170, -0.130),
            (0.212, -0.085),
            (0.212, 0.012),
            (0.185, 0.040),
            (0.060, 0.052),
            (-0.080, 0.070),
            (-0.190, 0.100),
            (-0.262, 0.150),
        ]
    )
    side = prism(wall, half + 0.013, 0.004, detail.bevel, bottom=half, floor=True)
    _pair(part, side.at(basis((0, 0, 0), (0, 1, 0), (0, 0, 1))), "Cockpit_MetalDark", pan)
    front = box((2 * half, 0.012, 0.105), (0, 0.204, -0.070), 0.003, detail.fine_bevel)
    part.add(front.at(pan), "Cockpit_MetalDark")
    foot = box((0.330, 0.250, 0.225), (0, 3.800, 0.004 + layout.FLOOR_Z + 0.1125), 0.010, detail.bevel)
    part.add(foot, "Cockpit_Grey")
    if detail.is_far:
        return
    cushion.stitch(part, detail)
    face = pan @ basis((0, 0.2102, -0.070), (-1, 0, 0), (0, 0, 1))
    placard = prism(round_rectangle(0.044, 0.026, 0.002, 2), 0.0006).planar()
    part.add(placard.at(face @ Matrix.Translation((0.120, 0.010, 0))), "Panel_Black", "placard_data")
    screws(
        part,
        face,
        corner_places(0.38, 0.09, 0.010, 0, 0) + [(-0.06, -0.035), (0.06, -0.035)],
        detail,
        0.0032,
        "Metal_Steel",
    )
    for sign in (-1, 1):
        # Bolts along the rolled edge, and a latch amidships
        outer = pan @ basis((sign * (half + 0.0125), 0, 0), (0, sign, 0), (0, 0, 1))
        spots = [
            (sign * y, z)
            for y, z in (
                (-0.19, 0.075),
                (-0.10, 0.050),
                (0.02, 0.036),
                (0.13, 0.024),
                (0.19, 0.005),
                (0.19, -0.08),
                (0.05, -0.115),
                (-0.10, -0.115),
                (-0.19, -0.115),
            )
        ]
        screws(part, outer, spots, detail, 0.0034, "Metal_Steel")
    # Where the hoses and the radio meet the seat
    block = box((0.022, 0.085, 0.055), (0.2170, -0.150, 0.030), 0.005, detail.bevel)
    part.add(block.at(pan), "Cockpit_MetalDark")
    for y in (-0.170, -0.130):
        plug = connector(0.0095, 0.020, detail)
        part.add(plug.at(pan @ Matrix.Translation((0.2170, y, 0.0570))), "Metal_Steel")


# --- What the pilot pulls -----------------------------------------------------------------
def _striped(solid):
    """Stripes that run along a tube rather than round it."""
    solid.uvs = [
        np.column_stack([corner[:, 1] - 0.165, (corner[:, 0] % 0.0361) * 0.6 - 0.011]) for corner in solid.uvs
    ]
    return solid


def _eject_handle(part, parent, pan, detail):
    """The loop between the thighs for both hands, pulled straight up."""
    loop = curve(
        [
            (-0.034, 0.214, -0.040),
            (-0.041, 0.220, 0.022),
            (-0.054, 0.225, 0.066),
            (-0.040, 0.229, 0.102),
            (0.0, 0.230, 0.111),
            (0.040, 0.229, 0.102),
            (0.054, 0.225, 0.066),
            (0.041, 0.220, 0.022),
            (0.034, 0.214, -0.040),
        ],
        detail.pick(56, 20, 8),
    )
    grip = _striped(sweep(loop, circle(0.0082, detail.sides(14)))).at(pan)
    if detail.is_far:
        part.add(grip, "Panel_Black", "stripes")
        return
    origin, _right, forward, up = axes(pan @ Matrix.Translation((0, 0.214, -0.040)))
    node = rig.control(
        "Handle_Eject_C",
        origin,
        up,
        (0, EJECT_PULL_METERS),
        "levers",
        "up",
        parent,
        up=forward,
        kind="translation",
        unit="m",
        ctrl_id="handle_eject",
    )
    own = Part()
    own.add(grip, "Panel_Black", "stripes")
    # Across the loop, tipped up to the pilot's eyes
    towards = np.array((0, -0.80, 0.60))
    plate = basis((0, 0.2215, 0.040), (1, 0, 0), np.cross(towards, (1, 0, 0)))
    tag = prism(round_rectangle(0.088, 0.024, 0.004, detail.pick(4, 2, 1)), 0.0030, 0.0008, detail.fine_bevel)
    own.add(tag.at(pan @ plate), "Cockpit_MetalDark")
    legend = prism(round_rectangle(0.046, 0.017, 0.002, 2), 0.0004).planar()
    own.add(legend.at(pan @ plate @ Matrix.Translation((0, 0, 0.0030))), "Panel_Black", "placard_eject")
    visible(own, node, "CKPT_Handle_Eject_C", "handle_eject", "lever", "EJECT", detail, vr_grab=True)
    hit(node.parent, "handle_eject", (0.130, 0.050, 0.130), pan @ Matrix.Translation((0, 0.225, 0.055)))
    housing = box((0.100, 0.026, 0.034), (0, 0.216, -0.040), 0.006, detail.bevel)
    part.add(housing.at(pan), "Cockpit_MetalDark")


def _seat_levers(part, pan, detail):
    if detail.is_far:
        return
    # Right: the arming lever, forward for safe. Left: manual separation
    for sign, cell in ((1, "placard_safe"), (-1, None)):
        spot = pan @ Matrix.Translation((sign * 0.2190, 0.085, 0.016))
        hub = lathe([(0.0150, 0), (0.0150, 0.004), (0.0100, 0.0065)], detail.sides(18))
        part.add(hub.at(spot @ basis((-sign * 0.006, 0, 0), (0, sign, 0), (0, 0, 1))), "Cockpit_MetalDark")
        bar = tube(
            [(0, 0, 0), (0, 0.026, 0.020), (0, 0.062, 0.034)], 0.0045, detail.sides(10), detail.steps(8)
        )
        part.add(bar.at(spot), "Metal_Steel")
        grip = tube([(0, 0.044, 0.028), (0, 0.086, 0.041)], 0.0078, detail.sides(12), 4)
        part.add(
            _striped(grip).at(spot) if sign > 0 else grip.at(spot),
            "Panel_Black" if sign > 0 else "Paint_Yellow",
            "stripes",
        )
        if cell:
            plate = prism(round_rectangle(0.050, 0.018, 0.002, 2), 0.0006).planar()
            part.add(
                plate.at(pan @ basis((sign * 0.2132, 0.075, -0.025), (0, sign, 0), (0, 0, 1))),
                "Panel_Black",
                cell,
            )


# --- Webbing --------------------------------------------------------------------------------
def _harness(part, seat, back, base, detail):
    """Shoulder and lap straps, lying where a pilot climbing out left them."""
    samples = detail.pick(44, 16, 8)
    buckle = base.points(0.0, -0.30) + (0, 0, 0.012)
    # Webbing bridges the seams rather than dipping into them
    back, base = replace(back, channels=(), seams=()), replace(base, channels=(), seams=())
    # The backrest's frame faces the pilot: its X runs the other way
    for side in (-1, 1):
        lead = [
            tuple(seat @ Matrix.Translation((side * 0.078, y, z)).translation)
            for y, z in ((-0.004, 0.655), (0.022, 0.612))
        ]
        shares = curve(
            [(0.40, 0.90, 0), (0.44, 0.62, 0), (0.50, 0.20, 0), (0.44, -0.20, 0), (0.34, -0.66, 0)], 14
        )
        middle = [back.points(-side * u, v) + back.normals(-side * u, v) * 0.004 for u, v, _ in shares]
        end = [base.points(side * 0.22, -0.62) + (0, 0, 0.012), buckle + (side * 0.020, -0.018, 0.001)]
        path = curve(np.array(lead + [tuple(p) for p in middle + end]), samples)
        normals = _facing(path, seat)
        _webbing(part, path, normals, detail)
        slide = int(samples * 0.52)
        _slide(part, path, normals, slide, detail)

        hip = [
            np.array(pan_side(base, side)),
            base.points(side * 0.86, -0.52) + (0, 0, 0.006),
            base.points(side * 0.55, -0.40) + (0, 0, 0.007),
            buckle + (side * 0.022, 0.002, 0.000),
        ]
        path = curve(np.array([tuple(p) for p in hip]), max(samples // 2, 8))
        normals = np.tile(np.array([side * 0.10, -0.12, 1.0]), (len(path), 1))
        normals[0] = (side * 0.9, 0, 0.45)
        _webbing(part, path, normals, detail)
        _slide(part, path, normals, int(len(path) * 0.45), detail)
    front = [
        buckle + (0, 0.018, 0.0),
        base.points(0, 0.10) + (0, 0, 0.006),
        base.points(0, 0.55) + (0, 0, 0.005),
        base.points(0, 0.90) + (0, 0, 0.006),
    ]
    path = curve(np.array([tuple(p) for p in front]), max(samples // 2, 8))
    _webbing(part, path, np.tile((0, -0.1, 1.0), (len(path), 1)), detail)
    _quick_release(part, buckle, detail)


def pan_side(base, side):
    """Where a lap strap comes out of the bucket."""
    return base.points(side * 0.985, -0.60) + (0, 0, 0.018)


def _facing(path, seat):
    """Normals that turn from the backrest's to the pan's along a strap."""
    out = np.array(seat)[:3, 1]
    up = np.array([0, -0.12, 1.0])
    share = np.clip((path[:, 1] - 3.72) / 0.10, 0, 1)[:, None]
    normals = out * (1 - share) + up * share
    return normals


def _webbing(part, path, normals, detail):
    webbing = strap(path, normals, STRAP_WIDTH, 0.0026, 0.0003, is_open_below=True)
    part.add(webbing, "Seat_Harness")


def _slide(part, path, normals, index, detail):
    if detail.is_far:
        return
    along = path[index + 1] - path[index - 1]
    normal = normals[index] / np.linalg.norm(normals[index])
    frame = basis(path[index] + normal * 0.0016, np.cross(along, normal), along)
    part.add(ladder_buckle(STRAP_WIDTH + 0.002, detail).at(frame), "Metal_Steel")


def _quick_release(part, middle, detail):
    """The rotary buckle the straps meet in."""
    frame = basis(middle + (0, 0, -0.004), (1, 0, 0), (0, 1, 0.10))
    sides = detail.sides(36)
    body = lathe(
        [(0.0310, 0), (0.0325, 0.003), (0.0325, 0.013), (0.0300, 0.017), (0.0265, 0.018)],
        sides,
        cap_start=True,
    )
    part.add(body.at(frame), "Cockpit_MetalDark")
    if detail.is_far:
        return
    dial = lathe([(0.0255, 0.017), (0.0255, 0.021), (0.0240, 0.0225), (0.0100, 0.0215)], sides)
    part.add(dial.at(frame), "Metal_Steel")
    bar = box((0.046, 0.0085, 0.0060), (0, 0, 0.0245), 0.002, detail.bevel)
    part.add(bar.at(frame), "Cockpit_MetalDark")
    for angle in (25, 155, 205, 335, 270 if detail.is_hero else 90):
        lug = box((0.034, 0.030, 0.0035), (0.040, 0, 0.0085), 0.0012, detail.fine_bevel)
        part.add(lug.at(frame @ Matrix.Rotation(np.radians(angle), 4, "Z")), "Metal_Steel")


def _leg_restraints(part, pan, detail):
    """Garters that pull the shins in, hanging from the pan's front."""
    for side in (-1, 1):
        points = [
            (side * 0.120, 0.214, -0.060),
            (side * 0.126, 0.232, -0.110),
            (side * 0.140, 0.262, -0.190),
            (side * 0.150, 0.330, -0.262),
        ]
        path = curve([tuple(pan @ Matrix.Translation(p).translation) for p in points], detail.steps(16))
        normals = np.tile((0, 0.9, 0.5), (len(path), 1))
        part.add(strap(path, normals, 0.028, 0.0022), "Seat_Harness")
        eye = tuple(pan @ Matrix.Translation((side * 0.120, 0.216, -0.066)).translation)
        ring = tube(
            [
                (np.cos(a) * 0.019, np.sin(a) * 0.012, 0)
                for a in np.linspace(0, 2 * np.pi, detail.pick(20, 10, 0))
            ],
            0.0026,
            detail.sides(8),
            caps=False,
        )
        part.add(ring.at(basis(eye, (1, 0, 0), (0, 0, 1))), "Metal_Steel")
