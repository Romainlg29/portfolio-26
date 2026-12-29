"""The tub: ledge, walls, consoles' bodies, floor, footwells and what is
behind the seat."""

import numpy as np

from .. import openings, shape
from . import aft_wall, layout
from .fittings import connector, corner_places, ribbed_hose, screws
from .solids import (
    basis,
    box,
    circle,
    grid,
    inset,
    lathe,
    mirror_x,
    prism,
    round_rectangle,
    sweep,
    tube,
)

BULKHEAD_BEHIND = 0.200
DECK_DROP = 0.045


def _deck_z(y):
    return layout.ledge_z(y) - DECK_DROP


def _meeting():
    """How far up its lean the bulkhead meets the deck, and at which station."""
    lean = np.radians(layout.SEAT_LEAN_DEGREES)
    _, y0, z0 = layout.SEAT_ORIGIN
    climb = np.linspace(0.2, 0.7, 501)
    y = y0 - BULKHEAD_BEHIND * np.cos(lean) - climb * np.sin(lean)
    z = z0 - BULKHEAD_BEHIND * np.sin(lean) + climb * np.cos(lean)
    meets = int(np.argmin(np.abs(z - _deck_z(y))))
    return float(climb[meets]), float(y[meets])


BULKHEAD_TOP, DECK_FRONT_Y = _meeting()


def add(part, detail):
    _ledge(part, detail)
    _console_bodies(part, detail)
    _wall_pads(part, detail)
    _floor(part, detail)
    _footwell(part, detail)
    _pedestal(part, detail)
    _bulkhead(part, detail)
    _aft_deck(part, detail)


def _both_sides(part, solid, material, cell=None):
    part.add(solid, material, cell)
    part.add(mirror_x(solid), material, cell)


def _wall_bottom(y):
    deck = layout.ledge_z(y) - DECK_DROP
    return np.where(y < DECK_FRONT_Y - 0.002, deck, layout.CONSOLE_Z - 0.012)


def _wall_x(y):
    """The side wall's half width, a little in from the ledge's edge."""
    return np.maximum(layout.clear_half_width(y) - 0.004, 0.0)


def _ledge(part, detail):
    """What the canopy's frame closes on, with its seal, and the wall below."""
    aft, front = layout.AFT_Y - 0.010, layout.FRONT_Y + 0.010
    y = np.concatenate(
        [
            np.linspace(aft, DECK_FRONT_Y - 0.004, detail.steps(9)),
            np.linspace(DECK_FRONT_Y, 4.42, detail.steps(18)),
            np.linspace(4.50, front, detail.steps(16)),
        ]
    )
    inside = np.clip(y, layout.AFT_Y, layout.FRONT_Y)
    half = openings.sill_half_width(inside)
    outer = half + openings.FILL_OVERLAP
    inner = layout.clear_half_width(inside)
    z = layout.ledge_z(y)
    wall, bottom = _wall_x(inside), _wall_bottom(inside)
    columns = [
        (outer, z),
        (inner + 0.010, z - 0.001),
        (inner + 0.004, z - 0.003),
        (inner + 0.0005, z - 0.008),
        (wall, z - 0.016),
        (wall, bottom),
    ]
    if detail.is_far:
        columns = [columns[0], columns[2], columns[5]]
    points = np.stack([np.stack([x, y, height], 1) for x, height in columns], 1)
    _both_sides(part, grid(points), "Cockpit_Grey")
    if detail.is_far:
        return
    # The seal the frame squeezes, half sunk in the ledge
    line = np.stack([(outer + inner) / 2 + 0.004, y, z + 0.001], 1)[2:-2]
    bead = circle(0.0065, detail.sides(10)) * (1.3, 1.0)
    _both_sides(part, sweep(line, bead), "Cockpit_Rubber")
    if not detail.is_far:
        places = np.arange(2.82, 5.60, 0.105)
        for side in (-1, 1):
            spots = [
                (side * (float(layout.clear_half_width(at)) + 0.012), at, float(layout.ledge_z(at)) - 0.001)
                for at in places
            ]
            screws(part, basis((0, 0, 0), (1, 0, 0), (0, 1, 0)), spots, detail, 0.0028)


def _console_top(y):
    (y0, z0), (y1, z1) = layout.RISE_START, layout.RISE_END
    return np.interp(y, (y0, y1), (z0, z1))


def _console_bodies(part, detail):
    """Consoles from the bulkhead to the firewall: the inner face, a bevel
    whose paint has worn through, and the top the panels stand on."""
    y = np.array(
        [
            3.36,
            *np.linspace(3.45, 4.10, detail.steps(8)),
            4.178,
            4.192,
            4.27,
            4.352,
            4.40,
            4.8,
            layout.FIREWALL_Y,
        ]
    )
    top = _console_top(y)
    x = np.full_like(y, layout.CONSOLE_INNER_X)
    floor = np.full_like(y, layout.FLOOR_Z)

    def rows(*columns):
        return np.stack([np.stack([across, y, height], 1) for across, height in columns], 1)

    bevel = 0.008
    face = rows((x, top - bevel), (x, top - 0.10), (x - 0.004, top - 0.22), (x - 0.016, floor))
    _both_sides(part, grid(face), "Cockpit_Interior")
    edge = rows((x + bevel, top), (x + bevel * 0.3, top - bevel * 0.3), (x, top - bevel))
    along = y - 3.78
    trim = [[(at * 0.55, across) for across in (0.0028, 0, -0.0028)] for at in along]
    _both_sides(part, grid(edge, uv=trim), "Cockpit_MetalDark")
    outer = _wall_x(y) + 0.004
    lid = rows((outer, top), (x + bevel, top))
    _both_sides(part, grid(lid[y < 4.45]), "Cockpit_Grey")
    if detail.is_far:
        return
    # Access covers low on the inner face, seen past the pilot's knees
    for middle, length in ((4.46, 0.26), (4.78, 0.24), (3.98, 0.30)):
        cover = prism(round_rectangle(length, 0.17, 0.02, detail.pick(4, 2, 1)), 0.007, 0.0022, detail.bevel)
        spot = basis((-layout.CONSOLE_INNER_X + 0.004, middle, 0.235), (0, 1, 0), (0, 0, 1))
        _both_sides(part, cover.at(spot), "Cockpit_Grey")
        places = corner_places(length, 0.17, 0.012, 0.006)
        for matrix in (spot, basis((layout.CONSOLE_INNER_X - 0.004, middle, 0.235), (0, -1, 0), (0, 0, 1))):
            screws(part, matrix, places, detail)


# How far in from its edge, and how far off the wall, a pad's cover goes: a
# rolled edge, then a seam
PAD_PROFILE = (
    (0.0, 0.0),
    (0.0025, 0.0090),
    (0.0060, 0.0120),
    (0.0200, 0.0125),
    (0.0215, 0.0105),
    (0.0240, 0.0105),
    (0.0255, 0.0125),
)
# As much of it as shows its seam
PAD_NEAR_PROFILE = tuple(PAD_PROFILE[index] for index in (0, 2, 3, 5, 6))
PAD_CORNER = 0.026


def _wall_pad(start, end, detail):
    """A padded panel with its corners cut, off the right wall."""
    y = np.concatenate(
        [[start], np.linspace(start + PAD_CORNER, end - PAD_CORNER, detail.pick(4, 2, 2)), [end]]
    )
    low = np.full_like(y, layout.CONSOLE_Z + 0.030)
    high = layout.ledge_z(y) - 0.044
    low[[0, -1]] += PAD_CORNER
    high[[0, -1]] -= PAD_CORNER
    # Counter-clockwise with y across and z up, which faces out of the aircraft
    outline = np.vstack([np.stack([y, low], 1), np.stack([y, high], 1)[::-1]])
    rings = []
    for distance, lift in PAD_PROFILE if detail.is_hero else PAD_NEAR_PROFILE:
        along, height = inset(outline, distance).T
        rings.append(np.stack([_wall_x(along) + 0.001 - lift, along, height], 1))
    pad = grid(np.stack(rings), closed=True)
    first, count, last = len(pad.vertices) - len(outline), len(y), len(outline) - 1
    pad.faces += [
        (first + k, first + last - k, first + last - k - 1, first + k + 1) for k in range(count - 1)
    ]
    return pad


def _wall_pads(part, detail):
    if detail.is_far:
        return
    for start, end in ((3.42, 3.668), (3.678, 3.928), (3.938, 4.165)):
        _both_sides(part, _wall_pad(start, end, detail), "Cockpit_Rubber")
        if not detail.is_hero:
            continue
        for side in (-1, 1):
            for at in (start + 0.005, end - 0.005):
                for height in (layout.CONSOLE_Z + 0.035, float(layout.ledge_z(at)) - 0.049):
                    spot = (side * (float(_wall_x(at)) + 0.0005), at, height)
                    screws(
                        part, basis(spot, (0, side, 0), (0, 0, 1)), [(0, 0)], detail, 0.0032, "Metal_Steel"
                    )
    if detail.is_hero:
        _wall_lights(part, detail)


def _wall_lights(part, detail):
    """A flood light on a stalk each side, and a grab ledge by the canopy handle."""
    for side in (-1, 1):
        y = 4.19
        x, z = side * (float(_wall_x(y)) - 0.004), float(layout.ledge_z(y)) - 0.026
        lens = lathe([(0.0035, 0), (0.0068, 0.004), (0.0074, 0.022), (0.0060, 0.024)], 14)
        aim = basis((x, y, z), (0, 1, 0), (side * 0.65, 0, -0.75))
        part.add(lens.at(aim), "Cockpit_MetalDark")
        glass = lathe([(0.0060, 0.0238), (0.0040, 0.0252)], 12)
        part.add(glass.at(aim), "Panel_Black", "plain")


def _floor(part, detail):
    aft, front = 3.52, layout.FIREWALL_Y
    x = layout.CONSOLE_INNER_X - 0.014
    y = np.linspace(aft, front, detail.steps(12))
    across = np.linspace(-x, x, detail.pick(9, 5, 2))
    points = np.stack(np.broadcast_arrays(across[None], y[:, None], layout.FLOOR_Z), -1)
    part.add(grid(points[::-1]), "Cockpit_NonSlip")
    if detail.is_far:
        return
    for side in (-1, 1):
        # Heel plates, rubbed bright, on the tracks the pedals run along
        heel = box(
            (0.105, 0.23, 0.005), (side * 0.140, 4.66, layout.FLOOR_Z + 0.0025), 0.0015, detail.fine_bevel
        )
        part.add(heel, "Cockpit_MetalDark")
        for rail in (-0.040, 0.040):
            track = box(
                (0.012, 0.36, 0.016),
                (side * 0.140 + rail, 4.95, layout.FLOOR_Z + 0.008),
                0.002,
                detail.fine_bevel,
            )
            part.add(track, "Metal_Steel")
        screws(
            part,
            basis((side * 0.140, 4.66, layout.FLOOR_Z + 0.004), (1, 0, 0), (0, 1, 0)),
            corner_places(0.105, 0.23, 0.009, 0, 1),
            detail,
        )
        for index in range(detail.pick(9, 0, 0)):
            rib = box((0.082, 0.006, 0.003), (side * 0.140, 4.58 + index * 0.020, layout.FLOOR_Z + 0.006))
            part.add(rib, "Cockpit_Rubber")


def _footwell(part, detail):
    """The firewall and the ceiling over the pedals, dark but there."""
    # The ceiling carries on from the panel's lip
    x, z = layout.CONSOLE_INNER_X, 0.464
    y = layout.FIREWALL_Y
    corners = np.array([[(-x, y, z), (x, y, z)], [(-x, y, layout.FLOOR_Z), (x, y, layout.FLOOR_Z)]], float)
    part.add(grid(corners), "Cockpit_Interior")
    roof = np.array([[(-x, 4.49, z), (x, 4.49, z)], [(-x, y, z), (x, y, z)]], float)
    part.add(grid(roof[::-1]), "Cockpit_Interior")
    if detail.is_far:
        return
    for across in (-0.20, -0.07, 0.07, 0.20):
        part.add(
            box(
                (0.018, 0.03, z - layout.FLOOR_Z),
                (across, y - 0.015, (z + layout.FLOOR_Z) / 2),
                0.003,
                detail.fine_bevel,
            ),
            "Cockpit_Grey",
        )
    for index, across in enumerate(np.linspace(-0.17, 0.17, detail.pick(7, 3, 0))):
        run = [
            (across, y - 0.03, -0.05),
            (across * 1.05, y - 0.05, 0.15),
            (across * 0.9, 4.9 + 0.02 * (index % 3), 0.44),
        ]
        part.add(tube(run, 0.007 + 0.002 * (index % 2), detail.sides(7), detail.steps(9)), "Hose_Rubber")


def _pedestal(part, detail):
    """The column between the pilot's shins, up to the standby display."""
    z = layout.FLOOR_Z
    outline = np.array([(4.450, z), (4.80, z), (4.72, 0.44), (4.425, 0.40)])
    # Drawn in the (y, z) plane, thickened across
    slab = prism(outline, 0.050, 0.010, detail.bevel, bottom=-0.050, floor=True)
    turn = basis((0, 0, 0), (0, 1, 0), (0, 0, 1))
    part.add(slab.at(turn), "Cockpit_Interior")
    if detail.is_far:
        return
    lean = basis((0, 4.4385, 0.12), (1, 0, 0), (0, -0.045, 1))
    face = prism(round_rectangle(0.078, 0.36, 0.010, detail.pick(4, 2, 1)), 0.005, 0.0016, detail.bevel)
    part.add(face.at(lean), "Cockpit_Grey")
    screws(part, lean, corner_places(0.078, 0.36, 0.009, 0.0045, 2), detail)
    for index in range(detail.pick(8, 0, 0)):
        slot = box((0.048, 0.0045, 0.004), (0, -0.12 + index * 0.011, 0.0045), 0.001, 1)
        part.add(slot.at(lean), "Panel_Black")


def _bulkhead(part, detail):
    """The wall the seat's rails stand on, leaning with it."""
    seat = layout.seat_matrix()
    behind = -BULKHEAD_BEHIND
    low, high = -0.435, BULKHEAD_TOP
    wide = float(layout.clear_half_width(DECK_FRONT_Y)) + 0.004
    x = np.linspace(-wide, wide, detail.pick(9, 5, 2))
    z = np.linspace(low, high, detail.pick(7, 4, 2))
    points = np.stack(np.broadcast_arrays(x[None], behind, z[:, None]), -1)
    part.add(grid(points).at(seat), "Cockpit_Grey")
    if detail.is_far:
        return
    for across in (-0.40, -0.30, 0.30, 0.40):
        rib = box(
            (0.022, 0.026, high - low - 0.03), (across, behind + 0.012, (high + low) / 2), 0.004, detail.bevel
        )
        part.add(rib.at(seat), "Cockpit_Grey")
    for height in (-0.10, 0.18, high - 0.03):
        beam = box((2 * wide - 0.02, 0.018, 0.024), (0, behind + 0.008, height), 0.004, detail.bevel)
        part.add(beam.at(seat), "Cockpit_Grey")
        if height > 0.2 and detail.is_hero:
            face = seat @ basis((0, behind + 0.017, height), (-1, 0, 0), (0, 0, 1))
            screws(
                part,
                face,
                [(across, 0) for across in np.linspace(-wide + 0.03, wide - 0.03, 15)],
                detail,
                0.003,
                "Metal_Steel",
            )
    # Lines that climb the bulkhead on either side of the seat
    for across, radius, material in (
        (0.345, 0.0075, "Hose_Rubber"),
        (0.365, 0.005, "Metal_Steel"),
        (-0.345, 0.006, "Metal_Steel"),
        (-0.362, 0.0085, "Hose_Rubber"),
    ):
        run = [(across, behind + 0.034, z) for z in (-0.30, 0.0, 0.25, high)]
        run[1] = (across + 0.006, behind + 0.036, 0.0)
        part.add(tube(run, radius, detail.sides(10), detail.steps(14)).at(seat), material)
        for height in (-0.10, 0.18, high - 0.03):
            clamp = box(
                (radius * 2 + 0.010, 0.006, 0.014),
                (across, behind + 0.036 + radius, height),
                0.002,
                detail.fine_bevel,
            )
            part.add(clamp.at(seat), "Cockpit_MetalDark")


def _aft_deck(part, detail):
    """The shelf behind the seat, under the canopy's aft half."""
    y = np.linspace(DECK_FRONT_Y + 0.004, layout.AFT_Y - 0.004, detail.steps(8))
    across = np.linspace(-1, 1, detail.pick(9, 5, 2))
    wide = _wall_x(np.clip(y, layout.AFT_Y, None)) + 0.003
    points = np.stack(
        [
            across[None] * wide[:, None],
            np.repeat(y[:, None], len(across), 1),
            np.repeat(_deck_z(y)[:, None], len(across), 1),
        ],
        -1,
    )
    part.add(grid(points), "Cockpit_NonSlip")
    back = layout.AFT_Y - 0.004
    x = np.linspace(-1, 1, detail.pick(17, 9, 4)) * (openings.sill_half_width(layout.AFT_Y) + 0.01)
    crest = shape.upper_z(x, np.full_like(x, back)) - openings.RIM_DEPTH + 0.002
    foot = np.full_like(x, float(_deck_z(back)) - 0.01)
    wall = np.stack([np.stack([x, np.full_like(x, back), height], 1) for height in (foot, crest)])
    part.add(grid(wall), "Cockpit_Grey")
    if not detail.is_far:
        aft_wall.add(part, detail, back, float(foot[0]))
    _deck_boxes(part, detail)
    if not detail.is_far:
        _deck_lines(part, detail)


def _deck_boxes(part, detail):
    """Avionics under finned lids, plugged into looms that dive under the deck."""

    for middle, size in (
        ((-0.255, 3.06), (0.24, 0.30, 0.085)),
        ((0.275, 3.10), (0.20, 0.22, 0.070)),
        ((0.265, 2.88), (0.22, 0.17, 0.055)),
    ):
        centre = (*middle, float(_deck_z(middle[1])) + size[2] / 2 - 0.002)
        part.add(box(size, centre, 0.006, detail.bevel), "Panel_Black")
        if detail.is_far:
            continue
        lid = box(
            (size[0] - 0.02, size[1] - 0.02, 0.006),
            (centre[0], centre[1], centre[2] + size[2] / 2 + 0.002),
            0.002,
            detail.fine_bevel,
        )
        part.add(lid, "Cockpit_Grey")
        frame = basis((centre[0], centre[1], centre[2] + size[2] / 2 + 0.0045), (1, 0, 0), (0, 1, 0))
        screws(
            part,
            frame,
            corner_places(size[0] - 0.02, size[1] - 0.02, 0.010, 0, 2),
            detail,
            0.0032,
            "Metal_Steel",
        )
        for index in range(detail.pick(12, 0, 0)):
            fin = box(
                (size[0] * 0.6, 0.003, 0.009),
                (
                    centre[0],
                    centre[1] - size[1] * 0.32 + index * size[1] * 0.058,
                    centre[2] + size[2] / 2 + 0.008,
                ),
            )
            part.add(fin, "Cockpit_MetalDark")
        # Plugs on the box's front, and their looms down through the deck
        for step in (-0.3, 0.0, 0.3):
            plug = connector(0.011, 0.034, detail)
            spot = np.array([centre[0] + step * size[0], centre[1] + size[1] / 2 - 0.002, centre[2]])
            part.add(plug.at(basis(spot, (1, 0, 0), (0, 0, -1))), "Metal_Steel")
            run = [spot + (0, 0.032, 0), spot + (0.005, 0.055, -0.004), spot + (0.012, 0.062, -0.055)]
            part.add(tube(run, 0.0065, detail.sides(8), detail.steps(9)), "Hose_Rubber")


def _deck_lines(part, detail):
    """The canopy jettison bottle, strapped down along the centre line, and
    the lines past it."""
    bottle = lathe(
        [
            (0.006, 0),
            (0.024, 0.006),
            (0.034, 0.022),
            (0.036, 0.04),
            (0.036, 0.22),
            (0.030, 0.245),
            (0.012, 0.262),
            (0.012, 0.285),
        ],
        detail.sides(20),
        cap_start=True,
    )
    low = float(_deck_z(3.0)) + 0.040
    part.add(bottle.at(basis((0.015, 2.86, low), (1, 0, 0), (0, 0, -1))), "Metal_Titanium")
    for at in (2.93, 3.05):
        band = lathe(
            [(0.0375, 0), (0.0385, 0.001), (0.0385, 0.015), (0.0375, 0.016)], detail.sides(20), cap_end=False
        )
        part.add(band.at(basis((0.015, at, low), (1, 0, 0), (0, 0, -1))), "Metal_Steel")
        part.add(
            box((0.095, 0.016, 0.02), (0.015, at + 0.008, low - 0.032), 0.002, detail.fine_bevel),
            "Cockpit_Grey",
        )
    for across in np.linspace(-0.05, 0.05, detail.pick(4, 2, 0)):
        run = [
            (across, 2.735, low + 0.06),
            (across * 0.9 - 0.03, 2.80, low + 0.01),
            (across - 0.04, 2.95, low - 0.032),
            (across - 0.05, 3.30, low - 0.045),
        ]
        part.add(tube(run, 0.006, detail.sides(8), detail.steps(14)), "Hose_Rubber")


def add_hoses(part, detail):
    """The pilot's oxygen and suit hoses, from the right console to the seat."""
    if detail.is_far:
        return
    start = np.array([0.405, 3.475, layout.CONSOLE_Z])
    part.add(connector(0.019, 0.030, detail, is_knurled=True).at(tuple(start)), "Cockpit_MetalDark")
    run = [
        start + (0, 0, 0.026),
        start + (-0.004, 0.012, 0.085),
        (0.330, 3.54, 0.475),
        (0.268, 3.62, 0.400),
        (0.236, 3.68, 0.300),
    ]
    part.add(ribbed_hose(run, 0.0135, detail), "Hose_Rubber")
