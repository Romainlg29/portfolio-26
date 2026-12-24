"""What the jet carries: two missiles, a small bomb and the trolley they come on.

All of them are made up. Each is modelled at the origin with its lugs there,
hanging along -Z and pointing along +Y, so that an app puts one on a hardpoint
as it is. The trolley stands on the ground at the origin instead.
"""

import numpy as np

from . import rig
from .gear import finish, kit, materials, parts

# A store's axis is this far below its lugs' tops
LUG_DROP = 0.012
KINDS = {
    "Missile_LongRange": "aam_long_range",
    "Missile_ShortRange": "aam_short_range",
    "Bomb_Small": "gbu_small",
    "Trolley": "trolley",
}
PAINT = "Missile_Grey"
# A store on the trolley: its axis's height, and where its saddles stand
CRADLE_AXIS_Z = 0.44
CRADLE_RADIUS = 0.092


def build(root, detail=0):
    """Every store under a root, each its own node at the origin."""
    level = parts.Level(detail)
    kit.chamfer(detail == 0)
    makers = {
        "Missile_LongRange": _long_range, "Missile_ShortRange": _short_range, "Bomb_Small": _bomb, "Trolley": _trolley,
    }
    for name, make in makers.items():
        geometry, numbers = make(level)
        node = rig.empty(f"STORE_{name}", root, extras={"store_kind": KINDS[name], **numbers})
        body = kit.place(f"STORE_{name}_Body", geometry, node)
        finish.shade_alone(body, detail)
        if name == "Trolley":
            rig.empty(
                "HP_Trolley_C", node, (0, 0, CRADLE_AXIS_Z + CRADLE_RADIUS + LUG_DROP),
                {"hp_id": "trolley", "hp_kind": "trolley", "has_pylon": False, "pylon_object": "", "loaded_store": "",
                 "store_kinds": "aam_long_range,aam_short_range,gbu_small"},
            )

    materials.dress()


# --- Pieces ----------------------------------------------------------------------


def _body(profile, level, material=PAINT, sides=40):
    """A body of revolution along Y from (y, radius)."""
    return kit.lathe(profile, material, level.round(sides), crease_degrees=35).at(kit.along((0, 0, 0), (0, 1, 0)))


def _ogive(start, end, radius, tip, count):
    """A nose's profile from its shoulder at `start` to its tip."""
    t = np.linspace(0, 1, count)
    return [(start + (end - start) * s, tip + (radius - tip) * (1 - s**1.9) ** 0.92) for s in t]


def _seam(y, radius, level):
    """The joint between two sections: a shallow dark groove's ring."""
    if not level.fine:
        return None
    return _body([(y - 0.0018, radius + 0.0002), (y - 0.0018, radius + 0.0006), (y + 0.0018, radius + 0.0006), (y + 0.0018, radius + 0.0002)],
                 level, "Metal_Dark")


def _band(y, width, radius, color, level):
    return _body([(y, radius + 0.0004), (y + width, radius + 0.0004)], level, "Gear_White").tinted(color)


def _screws(y, radius, count, level, size=0.0042):
    if not level.fine:
        return None
    angle = np.arange(count) * 2 * np.pi / count + 0.2
    ways = np.stack([np.cos(angle), np.zeros(count), np.sin(angle)], 1)
    return kit.dome(ways * radius + (0, y, 0), ways, size, "Metal_Steel", 6)


def _fins(outline, angles, level, thickness=0.009, material=PAINT, foot=None):
    """Blades round the body. The outline is (distance out, along Y)."""
    made = []
    for angle in np.radians(angles):
        way = np.array((np.cos(angle), 0, np.sin(angle)))
        turn = np.identity(4)
        turn[:3, 0], turn[:3, 1], turn[:3, 2] = way, (0, 1, 0), np.cross(way, (0, 1, 0))
        made.append(kit.prism(outline, thickness, material, bevel=thickness * 0.42 if level.fair else 0).at(turn))
        if foot and level.fine:
            radius, low, high = foot
            made.append(kit.box((0.012, high - low, thickness * 2.4), material, 0.003).moved(radius + 0.002, (low + high) / 2, 0).at(turn))
    return made


def _lugs(level, radius):
    """Two lugs whose tops are at the origin's height, on a strongback."""
    made = [kit.box((0.030, 0.62, 0.012), PAINT, 0.004 if level.fair else 0).moved(0, 0, -LUG_DROP - 0.003)]
    for y in (-0.18, 0.18):
        made.append(kit.prism(kit.rounded([(-0.028, -0.02), (0.028, -0.02), (0.017, LUG_DROP), (-0.017, LUG_DROP)], 0.006, 2, closed=True),
                              0.014, "Metal_Steel", [kit.circle(0.006, 8, (0, 0.001))] if level.fine else [], 0.002).at(
            kit.along((0, y, -LUG_DROP), (1, 0, 0), (0, 1, 0))))
    return made


def _hung(geometries, radius):
    """Lowered from its own axis so that the lugs' tops are at the origin."""
    return kit.join(geometries).moved(z=-radius - LUG_DROP)


# --- The stores ------------------------------------------------------------------


def _long_range(level):
    """A long, slender missile with strakes amidships and clipped tail fins."""
    r, nose, tail = 0.089, 1.42, -1.42
    count = 16 if level.fine else 8
    made = [
        _body([(tail, 0.050), (tail, 0.078), (tail + 0.05, 0.086), (tail + 0.13, r), (0.93, r)], level),
        _body([(0.93, r)] + _ogive(0.935, nose, r, 0.004, count) + [(nose + 0.003, 0)], level, "Missile_Grey").tinted((1.35, 1.33, 1.28)),
        _body([(tail + 0.001, 0.051), (tail + 0.05, 0.030), (tail + 0.055, 0.0)], level, "Metal_Soot"),
    ]
    if level.fine:
        made.append(_body([(nose - 0.02, 0.011), (nose + 0.004, 0.004), (nose + 0.012, 0)], level, "Metal_Steel", 16))
        made.append(_body([(tail - 0.004, 0.049), (tail - 0.004, 0.070), (tail + 0.004, 0.078)], level, "Metal_Titanium"))
    made += [_seam(y, r, level) for y in (0.93, 0.62, 0.30, -0.52, -1.10)]
    made += [_screws(y, r, 10, level) for y in (0.905, 0.605, -0.545, -1.075)]
    made += [_band(0.70, 0.030, r, kit.AMBER, level), _band(-0.42, 0.030, r, (0.45, 0.22, 0.08), level)]
    strake = [(r - 0.004, 0.34), (0.128, 0.05), (0.128, -0.36), (r - 0.004, -0.40)]
    made += _fins(strake, (45, 135, 225, 315), level, 0.007)
    fin = [(r - 0.006, -1.09), (0.162, -1.24), (0.162, -1.355), (r - 0.006, -1.375)]
    made += _fins(fin, (45, 135, 225, 315), level, 0.011, foot=(r, -1.37, -1.10))
    # Cable ducts along both flanks
    for side in (-1, 1):
        rings = [[(side * (r - 0.004 + 0.012 * k * a), y, 0.016 * b) for a, b in ((0, -1), (1, -0.7), (1, 0.7), (0, 1))]
                 for y, k in ((0.56, 0.1), (0.50, 1), (-1.00, 1), (-1.06, 0.1))]
        made.append(kit.loft(rings, PAINT))
    if level.fine:
        for y in (0.79, 0.12, -0.80):
            made.append(kit.box((0.05, 0.075, 0.0012), "Gear_White", 0).tinted((0.75, 0.75, 0.72)).at(
                kit.along((r * 0.72, y, r * 0.70), (0.72, 0, 0.70), (0, 1, 0))))
        for angle in np.radians((0, 90, 180, 270)):
            way = np.array((np.cos(angle), 0, np.sin(angle)))
            made.append(kit.lathe([(-0.002, 0.012), (0.0015, 0.011), (0.0015, 0)], "Missile_Seeker", 12).at(kit.along(way * r + (0, 0.78, 0), way)))
    made += [each.moved(z=r + LUG_DROP) for each in _lugs(level, r)]
    return _hung(made, r), {"length_m": 2.85, "diameter_m": 0.178}


def _short_range(level):
    """A heat seeker: a glass eye, small forward fins and swept tail fins."""
    r, nose, tail = 0.066, 1.12, -1.13
    dome = [(1.03 + 0.09 * np.sin(a), 0.047 * np.cos(a)) for a in np.linspace(0, np.pi / 2, 8 if level.fine else 4)]
    dome[-1] = (nose, 0.0)
    made = [
        _body([(tail, 0.040), (tail, 0.060), (tail + 0.04, r), (0.80, r), (0.90, 0.062), (1.02, 0.051), (1.032, 0.049), (1.032, 0.046)], level),
        _body(dome, level, "Missile_Seeker", 32),
        _body([(tail + 0.001, 0.041), (tail + 0.05, 0.022), (tail + 0.05, 0.0)], level, "Metal_Soot"),
    ]
    if level.fine:
        made.append(_body([(1.018, 0.0515), (1.022, 0.0535), (1.034, 0.0525), (1.036, 0.047)], level, "Metal_Steel", 32))
    made += [_seam(y, r, level) for y in (0.78, 0.46, -0.05, -0.86)]
    made += [_screws(y, r, 8, level) for y in (0.755, 0.435, -0.075, -0.835)]
    made += [_band(0.36, 0.026, r, kit.AMBER, level), _band(-0.16, 0.026, r, (0.45, 0.22, 0.08), level)]
    forward = [(r - 0.012, 0.92), (0.118, 0.80), (0.118, 0.765), (r - 0.008, 0.785)]
    made += _fins(forward, (45, 135, 225, 315), level, 0.007, foot=(0.060, 0.79, 0.90))
    fin = [(r - 0.005, -0.74), (0.156, -0.95), (0.156, -1.06), (r - 0.005, -1.10)]
    made += _fins(fin, (45, 135, 225, 315), level, 0.009, foot=(r, -1.09, -0.76))
    if level.fair:
        # Thrust vanes in the jet's edge
        made += _fins([(0.022, -1.125), (0.050, -1.125), (0.050, -1.165), (0.026, -1.160)], (0, 90, 180, 270), level, 0.006, "Metal_Titanium")
    if level.fine:
        for side in (-1, 1):
            rings = [[(side * (r - 0.003 + 0.009 * k * a), y, 0.012 * b) for a, b in ((0, -1), (1, -0.7), (1, 0.7), (0, 1))]
                     for y, k in ((0.42, 0.1), (0.38, 1), (-0.80, 1), (-0.84, 0.1))]
            made.append(kit.loft(rings, PAINT))
        made.append(kit.box((0.04, 0.06, 0.0012), "Gear_White", 0).tinted((0.75, 0.75, 0.72)).at(
            kit.along((r * 0.72, 0.56, r * 0.70), (0.72, 0, 0.70), (0, 1, 0))))
    made += [each.moved(z=r + LUG_DROP) for each in _lugs(level, r)]
    return _hung(made, r), {"length_m": 2.29, "diameter_m": 0.132}


def _bomb(level):
    """A small glide bomb: a slab-sided body, wings folded along its belly."""
    half, top = 0.082, 0.086
    square = kit.rounded([(-half, -half), (half, -half), (half, half), (-half, half)], 0.030, 4 if level.fine else 2, closed=True)
    stations = [(-0.66, 0.62), (-0.60, 0.80), (-0.48, 1.0), (0.42, 1.0), (0.52, 0.965), (0.60, 0.86), (0.66, 0.66)]
    rings = [np.column_stack([square[:, 0] * k, np.full(len(square), y), square[:, 1] * k]) for y, k in stations]
    made = [
        kit.loft(rings, PAINT, crease_degrees=35),
        _body([(0.65, 0.052), (0.672, 0.050), (0.735, 0.030), (0.78, 0.010), (0.785, 0)], level, "Metal_Steel", 28),
        _body([(-0.74, 0), (-0.74, 0.040), (-0.66, 0.050)], level, "Metal_Dark", 24),
    ]
    for y in (0.30, -0.10, -0.46):
        if level.fine:
            ring = kit.inset(kit._wound(square, True), -0.0006)
            made.append(kit.loft([np.column_stack([ring[:, 0], np.full(len(ring), y + d), ring[:, 1]]) for d in (-0.0018, 0.0018)], "Metal_Dark", (False, False)))
    band = kit.inset(kit._wound(square, True), -0.0005)
    made.append(kit.loft([np.column_stack([band[:, 0], np.full(len(band), y), band[:, 1]]) for y in (0.345, 0.372)], "Gear_White", (False, False)).tinted(kit.AMBER))
    # Folded wings under the belly, and the pivot they swing on
    for side in (-1, 1):
        wing = kit.rounded([(-0.058, -0.50), (-0.004, -0.50), (-0.004, 0.24), (-0.040, 0.24), (-0.058, 0.16)], 0.010, 2, closed=True)
        plank = kit.prism(np.array(wing) * (-side, 1), 0.010, PAINT, bevel=0.0035 if level.fair else 0)
        made.append(plank.moved(0, 0, -half - 0.010))
    made.append(kit.lathe([(-0.004, 0.030), (0.014, 0.028), (0.016, 0.018), (0.016, 0)], "Metal_Steel", level.round(20)).at(
        kit.along((0, 0.19, -half - 0.008), (0, 0, -1))))
    fin = [(0.030, -0.56), (0.155, -0.665), (0.155, -0.725), (0.030, -0.730)]
    made += _fins(fin, (45, 135, 225, 315), level, 0.008, foot=(0.058, -0.72, -0.60))
    if level.fine:
        for y in (0.44, -0.30):
            for side in (-1, 1):
                made.append(parts.bolt((side * half, y, 0.03), (side, 0, 0), 0.006, washer=False))
                made.append(parts.bolt((side * half, y, -0.03), (side, 0, 0), 0.006, washer=False))
        made.append(kit.box((0.09, 0.04, 0.0012), "Gear_White", 0).tinted((0.75, 0.75, 0.72)).at(kit.along((half, 0.10, 0.01), (1, 0, 0), (0, 1, 0))))
        made.append(kit.box((0.09, 0.04, 0.0012), "Gear_White", 0).tinted((0.75, 0.75, 0.72)).at(kit.along((-half, 0.10, 0.01), (-1, 0, 0), (0, 1, 0))))
    made += [each.moved(z=top + LUG_DROP) for each in _lugs(level, top)]
    return _hung(made, top), {"length_m": 1.53, "diameter_m": 0.164}


# --- The trolley ------------------------------------------------------------------


def _trolley(level):
    """A low cart: a welded frame, two saddles, four castors and a tow bar."""
    deck, half_width, half_length = 0.205, 0.29, 0.86
    steel = "Metal_Dark"
    bevel = 0.004 if level.fair else 0
    made = []
    for side in (-1, 1):
        made.append(kit.box((0.045, 2 * half_length, 0.075), steel, bevel).moved(side * half_width, 0, deck))
        made.append(kit.box((0.030, 2 * half_length - 0.12, 0.030), steel, bevel).moved(side * 0.13, 0, deck + 0.012))
    for y in (-0.83, -0.42, 0.0, 0.42, 0.83):
        made.append(kit.box((2 * half_width - 0.04, 0.050, 0.060), steel, bevel).moved(0, y, deck))
    for y in (-0.42, 0.42):
        made += _saddle(y, deck, level)
    for x in (-half_width, half_width):
        for y in (-0.72, 0.72):
            made += _castor(x, y, deck - 0.036, level)
    made += _tow_bar(half_length, deck, level)
    if level.fine:
        # A checkered tray for tools, a data plate and the screws of the frame
        made.append(kit.box((0.22, 0.36, 0.006), "Metal_Titanium", 0.0015).moved(0, 0.0, deck + 0.036))
        made.append(kit.box((0.09, 0.05, 0.002), "Gear_White", 0).at(kit.along((half_width + 0.0235, 0.25, deck), (1, 0, 0), (0, 1, 0))))
        for y in (-0.83, -0.42, 0.0, 0.42, 0.83):
            for side in (-1, 1):
                made.append(parts.bolt((side * (half_width + 0.0225), y, deck + 0.015), (side, 0, 0), 0.009, washer=False))
                made.append(parts.bolt((side * (half_width + 0.0225), y, deck - 0.015), (side, 0, 0), 0.009, washer=False))
        for side in (-1, 1):
            made.append(kit.box((0.002, 0.30, 0.030), "Paint_Yellow", 0).moved(side * (half_width + 0.0235), -0.58, deck))
    return kit.join(made), {"length_m": 2.2, "cradle_height_m": CRADLE_AXIS_Z}


def _saddle(y, deck, level):
    """A padded yoke on two posts, its arc the store's own."""
    z, r = CRADLE_AXIS_Z, CRADLE_RADIUS
    arc = np.radians(np.linspace(212, 328, 10 if level.fine else 6))
    pad = [(r * np.cos(a), z + r * np.sin(a)) for a in arc] + [((r + 0.014) * np.cos(a), z + (r + 0.014) * np.sin(a)) for a in arc[::-1]]
    yoke = [((r + 0.013) * np.cos(a), z + (r + 0.013) * np.sin(a)) for a in arc] + [(0.115, z - 0.085), (0.075, z - 0.150), (-0.075, z - 0.150), (-0.115, z - 0.085)]
    turn = kit.along((0, y, 0), (0, -1, 0), (1, 0, 0))
    made = [
        kit.prism(pad, 0.082, "Rubber", bevel=0.003 if level.fair else 0).at(turn),
        kit.prism(yoke, 0.060, "Metal_Dark", bevel=0.004 if level.fair else 0).at(turn),
        kit.box((0.20, 0.10, 0.030), "Metal_Dark", 0.004 if level.fair else 0).moved(0, y, deck + 0.050),
    ]
    for side in (-1, 1):
        made.append(kit.lathe([(deck + 0.03, 0.017), (z - 0.145, 0.017)], "Metal_Chrome", level.round(14)).moved(side * 0.055, y, 0))
        if level.fair:
            made.append(kit.beam((side * 0.20, y, deck + 0.03), (side * 0.085, y, z - 0.125), (0, 1, 0), (0.018, 0.045), (0.014, 0.040), "Metal_Dark", 0.3))
            made.append(parts.pin((side * 0.088, y, z - 0.110), (0, 1, 0), 0.066, 0.008, level))
    if level.fine:
        # A strap's ratchet and its loose end
        made.append(kit.box((0.030, 0.045, 0.035), "Metal_Steel", 0.004).moved(0.118, y, z - 0.055))
        made.append(kit.box((0.006, 0.034, 0.12), "Seat_Harness", 0.001).moved(0.122, y, z - 0.125))
    return made


def _castor(x, y, top, level):
    """A swivelling wheel in a pressed fork, its brake pedal behind."""
    r = 0.072
    trail = 0.030
    made = [
        kit.lathe(kit.rounded([(-0.020, 0.036), (-0.024, 0.060), (-0.019, r), (0.019, r), (0.024, 0.060), (0.020, 0.036), (-0.020, 0.036)], 0.006, 1 if level.fine else 0),
                  "Rubber", level.round(22)).at(kit.along((x, y - trail, r), (1, 0, 0))),
        kit.lathe([(-0.021, 0), (-0.021, 0.010), (-0.014, 0.012), (-0.014, 0.036), (0.014, 0.036), (0.014, 0.012), (0.021, 0.010), (0.021, 0)],
                  "Wheel_Alloy", level.round(14)).at(kit.along((x, y - trail, r), (1, 0, 0))),
        kit.box((0.066, 0.075, 0.010), "Metal_Steel", 0.002 if level.fair else 0).moved(x, y - 0.006, 2 * r + 0.012),
        kit.lathe([(2 * r + 0.012, 0.030), (top - 0.006, 0.030), (top - 0.006, 0.045), (top + 0.002, 0.045)], "Metal_Steel", level.round(14)).moved(x, y, 0),
    ]
    cheek = [(-0.018, 2 * r + 0.012), (0.030, 2 * r + 0.012), (0.004, 0.056), (-0.004 - trail * 0.4, 0.050), (-0.040, 0.062)]
    for side in (-1, 1):
        plate = kit.prism(kit.rounded([(a - 0.006, b) for a, b in cheek], 0.006, 2 if level.fine else 0, closed=True), 0.004, "Metal_Steel", bevel=0)
        turn = np.array([[0, 0, 1.0, x + side * 0.030], [1, 0, 0, y], [0, 1, 0, 0], [0, 0, 0, 1]])
        made.append(plate.at(turn))
    if level.fine:
        made.append(parts.pin((x, y - trail, r), (1, 0, 0), 0.066, 0.006, level))
        made.append(kit.box((0.040, 0.050, 0.006), "Paint_Warning", 0.0015).at(kit.along((x, y - trail - 0.070, 0.128), (0, -0.5, 1), (0, 1, 0.5))))
    return made


def _tow_bar(half_length, deck, level):
    """An A-frame bar resting low, with a ring at its end."""
    end = np.array((0, half_length + 0.38, 0.115))
    made = []
    for side in (-1, 1):
        root = np.array((side * 0.16, half_length + 0.020, deck - 0.01))
        made.append(kit.tube([root, end], 0.013, "Metal_Dark", level.round(12)))
        if level.fair:
            made.append(kit.box((0.05, 0.045, 0.05), "Metal_Dark", 0.004).moved(side * 0.16, half_length + 0.008, deck - 0.008))
            made.append(parts.pin((side * 0.16, half_length + 0.026, deck - 0.01), (1, 0, 0), 0.056, 0.007, level))
    angle = np.linspace(0, 2 * np.pi, 16 if level.fine else 8)
    ring = np.stack([0.032 * np.cos(angle), end[1] + 0.034 + 0.032 * np.sin(angle), np.full(len(angle), end[2])], 1)
    made.append(kit.tube(ring, 0.009, "Metal_Steel", 8 if level.fine else 5))
    return made
