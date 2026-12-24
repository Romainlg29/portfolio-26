"""The jet's outer shape, as heights over its planform.

Blender's frame, metres: +Y forward, +Z up, +X the right wing. The origin is
the centre of gravity. Every part reads its skin from here, so a change to the
shape carries through doors, control surfaces and wells.
"""

import numpy as np

# The forebody's chine from the nose to the intake's notch: (x, y), a smooth
# ogive. Aft of it the outline is straight runs, as a faceted jet's is.
NOSE_CHINE = np.array(
    [(0.0, 9.9), (0.27, 9.10), (0.60, 7.85), (0.86, 6.50), (1.03, 5.35), (1.14, 4.55)]
)
# The right half's outline from the nose, clockwise from above: (x, y)
COWL_AND_WING_EDGE = np.array(
    [(1.14, 4.55), (1.80, 3.75), (2.05, 2.65), (2.62, 1.45), (6.80, -5.1)]
)
TIP = np.array([(6.80, -5.1), (6.80, -6.2), (6.25, -7.1)])
TRAILING_EDGE = np.array([(6.25, -7.1), (3.95, -5.9), (1.90, -8.15)])
TAIL = np.array([(1.90, -8.15), (1.45, -7.55), (0.0, -7.9)])

# The body: y, top, bottom, and the half width it takes above
STATIONS = np.array(
    [
        # y, top, bottom, half width above
        (9.9, 0.004, -0.004, 0.010),
        (9.0, 0.175, -0.20, 0.30),
        (7.8, 0.375, -0.43, 0.61),
        (6.5, 0.560, -0.64, 0.86),
        (5.6, 0.665, -0.755, 1.00),
        (4.55, 0.770, -0.845, 1.14),
        (3.2, 0.850, -0.90, 1.68),
        (2.0, 0.880, -0.92, 1.86),
        (0.0, 0.860, -0.92, 1.96),
        (-2.5, 0.770, -0.885, 1.96),
        (-4.4, 0.520, -0.800, 1.86),
        (-6.36, 0.110, -0.690, 1.70),
        (-8.2, 0.040, -0.560, 1.60),
    ]
)

# The canopy's crest and half width at its sill, then the spine it runs into
CANOPY = np.array(
    [
        (6.00, 0.622, 0.050),
        (5.60, 0.740, 0.255),
        (5.00, 0.965, 0.415),
        (4.50, 1.125, 0.490),
        (4.00, 1.240, 0.530),
        (3.50, 1.285, 0.540),
        (3.10, 1.265, 0.525),
        (2.74, 1.215, 0.500),
    ]
)
SPINE = np.array(
    [
        (2.74, 1.215, 0.500),
        (1.80, 1.115, 0.460),
        (0.50, 0.985, 0.400),
        (-1.00, 0.875, 0.330),
        (-2.60, 0.785, 0.260),
        (-4.00, 0.560, 0.200),
    ]
)

WING_ROOT_X = 1.9
WING_HALF_THICKNESS_ROOT = 0.165
WING_HALF_THICKNESS_TIP = 0.050
LEADING_EDGE_SLOPE = 0.165
TRAILING_EDGE_SLOPE = 0.092
ANHEDRAL_PER_METER = -0.045
EDGE_HALF_THICKNESS = 0.006

# The intake: the forebody's flank keeps this section into the duct
FOREBODY_FLANK_SLOPE = 1.905
FOREBODY_EDGE_X = 1.14
COWL_Y = 3.75
# Where the cowl's and the body's flank would reach the chine: y, x
COWL_EDGE = np.array(
    [(3.75, 1.80), (2.65, 1.97), (1.2, 2.05), (-2.5, 2.05), (-5.0, 2.00), (-8.2, 1.90)]
)
NOTCH_Y = 4.55
MOUTH_FOOT = (0.70, 4.70)

# The engines' axes, and where their nacelles end and the tail deck begins
NACELLE_X, NACELLE_Z = 0.75, 0.05
NACELLE_END_Y = -6.36
NACELLE_FLANK = np.radians(55)
NACELLE_TOP = np.array([(-6.36, 0.612), (-5.0, 0.700), (-3.5, 0.765), (-1.5, 0.800), (0.5, 0.72)])
TROUGH = np.array([(-8.2, 0.60), (-6.36, 0.54)])


def _smooth_table(table, column, y):
    """A monotone cubic through a table's stations (Fritsch and Carlson)."""
    rows = table[np.argsort(table[:, 0])]
    knots, values = rows[:, 0], rows[:, column]
    step = np.diff(knots)
    slope = np.diff(values) / step
    tangent = np.zeros_like(values)
    same = slope[:-1] * slope[1:] > 0
    inner = np.where(
        same, 2 * slope[:-1] * slope[1:] / np.where(same, slope[:-1] + slope[1:], 1), 0
    )
    tangent[1:-1] = inner
    tangent[0], tangent[-1] = slope[0], slope[-1]
    y = np.clip(y, knots[0], knots[-1])
    index = np.clip(np.searchsorted(knots, y) - 1, 0, len(step) - 1)
    t = (y - knots[index]) / step[index]
    h = step[index]
    return (
        (2 * t**3 - 3 * t**2 + 1) * values[index]
        + (t**3 - 2 * t**2 + t) * h * tangent[index]
        + (-2 * t**3 + 3 * t**2) * values[index + 1]
        + (t**3 - t**2) * h * tangent[index + 1]
    )


def _leading_edge():
    """The whole leading edge as a fine polyline: the ogive, then the runs."""
    y = np.linspace(9.9, NOTCH_Y, 160)
    x = _smooth_table(NOSE_CHINE[:, ::-1], 1, y)
    x[0] = 0.0
    return np.vstack([np.stack([x, y], 1), COWL_AND_WING_EDGE[1:]])


LEADING_EDGE = _leading_edge()


def _smooth_step(low, high, value):
    t = np.clip((value - low) / (high - low), 0, 1)
    return t * t * t * (t * (6 * t - 15) + 10)


def _soft_max(a, b, radius):
    """The larger of two heights, with a fillet of this radius between them."""
    blend = np.maximum(radius - np.abs(a - b), 0) / radius
    return np.maximum(a, b) + blend**3 * radius / 6


def _soft_min(a, b, radius):
    return -_soft_max(-a, -b, radius)


def leading_edge_y(x):
    """The outline's forward edge at a span, metres."""
    return np.interp(np.abs(x), LEADING_EDGE[:, 0], LEADING_EDGE[:, 1])


def trailing_edge_y(x):
    """The outline's aft edge at a span, metres."""
    aft = np.vstack([TAIL[::-1], TRAILING_EDGE[::-1][1:], TIP[::-1][1:2]])
    return np.interp(np.abs(x), aft[:, 0], aft[:, 1])


def edge_x(y):
    """The chine's half width at a station: the outline's leading edge."""
    return np.interp(-np.asarray(y), -LEADING_EDGE[:, 1], LEADING_EDGE[:, 0])


def _distance_inside(x, y, start, end):
    """How far a point is to the right of a line, metres."""
    (x0, y0), (x1, y1) = start, end
    length = np.hypot(x1 - x0, y1 - y0)
    return ((x - x0) * (y1 - y0) - (y - y0) * (x1 - x0)) / length


def tail_distance(x, y):
    """How far a point of the tail deck is ahead of the tail's edge."""
    x = np.abs(x)
    centre = _distance_inside(x, y, TAIL[1], TAIL[2])
    boom = _distance_inside(x, y, TAIL[0], TAIL[1])
    return np.maximum(_soft_max(centre, boom, 0.05), 0)


def trailing_edge_distance(x, y):
    """How far a point of the wing is ahead of its trailing edge."""
    x = np.abs(x)
    outer = _distance_inside(x, y, TRAILING_EDGE[0], TRAILING_EDGE[1])
    inner = _distance_inside(x, y, TRAILING_EDGE[1], TRAILING_EDGE[2])
    rake = _distance_inside(x, y, TIP[1], TIP[2])
    return np.maximum(np.minimum(_soft_max(outer, inner, 0.12), rake), 0)


def leading_edge_distance(x, y):
    """How far a point of the wing is behind its leading edge."""
    x = np.abs(x)
    wing = _distance_inside(x, y, COWL_AND_WING_EDGE[-2], COWL_AND_WING_EDGE[-1])
    return np.maximum(np.minimum(wing, 6.8 - x), 0)


def chine_z(x, y):
    """The height the upper and lower skins meet at, along the chine and wing."""
    outboard = np.maximum(np.abs(x) - WING_ROOT_X, 0)
    # Eased in over a decimetre, or the wing would crease at its root
    eased = np.where(outboard < 0.3, outboard**2 / 0.6, outboard - 0.15)
    return ANHEDRAL_PER_METER * eased + 0.0 * np.asarray(y)


def wing_half_thickness(x, y):
    """A flat plate with a wedge to each edge, eased into one another."""
    out = np.clip((np.abs(x) - 2.0) / 4.8, 0, 1)
    plate = WING_HALF_THICKNESS_ROOT + (WING_HALF_THICKNESS_TIP - WING_HALF_THICKNESS_ROOT) * out
    lead = leading_edge_distance(x, y)
    fore = LEADING_EDGE_SLOPE * lead
    aft = TRAILING_EDGE_SLOPE * trailing_edge_distance(x, y)
    return _soft_min(_soft_min(fore, aft, 0.05), plate, 0.10) + EDGE_HALF_THICKNESS


def _dome(share, power, flare):
    """A cross-section: 1 on the centre line, 0 at its side."""
    return (1 - np.clip(share, 0, 1) ** power) ** flare


def _upper_body(x, y):
    height = _smooth_table(STATIONS, 1, y)
    edge = np.maximum(edge_x(y), 1e-3)
    half_width = np.where(y > NOTCH_Y, edge, np.minimum(_smooth_table(STATIONS, 3, y), edge))
    aft = _smooth_step(5.0, 1.8, y)
    return height * _dome(np.abs(x) / half_width, 1.9 + 0.15 * aft, 1.0 + 0.42 * aft)


def _bubble(x, y, table, shoulder, flare=0.66):
    """A rounded top standing on the body at its half width."""
    crest = _smooth_table(table, 1, y)
    half_width = np.maximum(_smooth_table(table, 2, y), 1e-3)
    foot = shoulder(half_width, y)
    share = np.abs(x) / half_width
    return foot + (crest - foot) * _dome(share, 2.25, flare), share


def _nacelle_top(x, y):
    """Two engine nacelles standing out of the aft deck."""
    across = np.abs(np.abs(x) - NACELLE_X)
    radius = 0.56 + 0.05 * np.clip(y - NACELLE_END_Y, 0, 4)
    turn = radius * np.sin(NACELLE_FLANK)
    arc = np.sqrt(np.maximum(radius**2 - np.minimum(across, turn) ** 2, 0)) - radius
    flank = -np.tan(NACELLE_FLANK) * np.maximum(across - turn, 0)
    return _smooth_table(NACELLE_TOP, 1, y) + arc + flank


def _deck(x, y):
    """The upper skin ahead of the nacelles' end, carried on aft of it."""
    aft = np.clip((-1.0 - y) / 5.0, 0, 1)
    body = _upper_body(x, y)
    nacelle = _nacelle_top(x, y)
    ahead = _smooth_step(1.5, -1.5, y)
    body = _soft_max(body, nacelle * ahead - 0.4 * (1 - ahead), 0.45 - 0.36 * aft)
    # The canopy's upright sides lie down as the spine runs aft
    flare = 0.66 + 0.75 * _smooth_step(2.74, 0.9, y)
    spine, share = _bubble(x, y, SPINE, _upper_body, flare)
    # Past its foot the bubble falls away: only its fillet matters there
    spine = np.where(share < 1, spine, _upper_body(x, y) - 0.6 * (share - 1))
    behind = _smooth_step(-4.0, -2.4, y)
    raised = _soft_max(body, spine, 0.004 + 0.22 * _smooth_step(2.74, 1.6, y))
    body = np.where(y <= SPINE[0, 0], body + (raised - body) * behind, body)
    fillet = 0.02 + 0.42 * _smooth_step(5.0, 0.5, y) * _smooth_step(-7.5, -4.0, y)
    wing = wing_half_thickness(x, y)
    wing = np.where(np.abs(x) < 1e-6 + edge_x(y), wing, EDGE_HALF_THICKNESS)
    return chine_z(x, y) + _soft_max(body, wing, fillet)


def _trough(x, y):
    """The channel a nozzle lies in, open to the deck above."""
    across = np.abs(np.abs(x) - NACELLE_X)
    radius = _smooth_table(TROUGH, 1, y)
    turn = radius * np.sin(NACELLE_FLANK)
    arc = NACELLE_Z - np.sqrt(np.maximum(radius**2 - np.minimum(across, turn) ** 2, 0))
    return arc + np.tan(NACELLE_FLANK) * np.maximum(across - turn, 0)


def tail_deck_z(x, y):
    """The upper skin aft of the nacelles' end: two troughs and their banks."""
    x, y = np.asarray(x, float), np.asarray(y, float)
    banks = _soft_min(_deck(x, y), _trough(x, y), 0.12)
    closing = lower_z(x, y) + 2 * EDGE_HALF_THICKNESS + 0.75 * tail_distance(x, y)
    inboard = _smooth_step(1.98, 1.86, np.abs(x))
    # The blend must not take the deck through the underside at its edge
    thinnest = lower_z(x, y) + 2 * EDGE_HALF_THICKNESS + 0.45 * np.minimum(tail_distance(x, y), 0.2)
    closed = _soft_max(_soft_min(banks, closing, 0.14), thinnest, 0.004)
    return banks + (closed - banks) * inboard


def nacelle_deck_z(x, y):
    """The upper skin ahead of the nacelles' end, without the canopy."""
    x, y = np.asarray(x, float), np.asarray(y, float)
    return _deck(x, y)


def upper_z(x, y):
    """The upper skin's height, without the canopy."""
    x, y = np.asarray(x, float), np.asarray(y, float)
    return np.where(y < NACELLE_END_Y, tail_deck_z(x, y), nacelle_deck_z(x, y))


def _flanked(x, height, edge, slope, corner):
    """A flat keel with flanks up to an edge."""
    return _soft_min(slope * np.maximum(edge - np.abs(x), -0.2), height, corner)


def _bump(x, y):
    """The diverterless bump on the forebody's flank ahead of the mouth."""
    along = (y - 5.22) / np.where(y > 5.22, 0.42, 0.27)
    across = (np.abs(x) - 0.93) / 0.115
    # It dies out at the chine, which stays a clean line
    under = _smooth_step(0.0, 0.10, edge_x(y) - np.abs(x))
    return 0.16 * np.exp(-(along**2) - across**2) * under


def forebody_lower_z(x, y):
    """The forebody's own underside, which runs on inside the intake."""
    x, y = np.asarray(x, float), np.asarray(y, float)
    height = -_smooth_table(STATIONS, 2, y)
    edge = np.where(y > NOTCH_Y, np.maximum(edge_x(y), 0.01), FOREBODY_EDGE_X)
    round_keel = height * _dome(np.abs(x) / edge, 2.1, 0.92)
    slope = np.maximum(FOREBODY_FLANK_SLOPE, height / edge * 1.35)
    flanked = _flanked(x, height, edge, slope, 0.55 * height)
    drop = round_keel + (flanked - round_keel) * _smooth_step(8.2, 5.6, y)
    return -np.maximum(drop, 0) - EDGE_HALF_THICKNESS - _bump(x, y)


def cowl_lower_z(x, y):
    """The underside from the intakes' lips aft."""
    x, y = np.asarray(x, float), np.asarray(y, float)
    # Ahead of the outer lip the section is held, so the lower lip lies on it
    y = np.minimum(y, COWL_Y)
    height = -_smooth_table(STATIONS, 2, y)
    edge = _soft_min(_smooth_table(COWL_EDGE, 1, y), edge_x(y), 0.02)
    slope = np.interp(y, (-8.2, -5.0, 0.0, 3.75), (1.15, 1.35, 1.55, 1.90))
    keel = np.maximum(_flanked(x, height, edge, slope, 0.22), 0)
    fillet = 0.02 + 0.16 * _smooth_step(4.0, 0.0, y) * _smooth_step(-8.0, -5.5, y)
    wing = wing_half_thickness(x, y)
    wing = np.where((np.abs(x) < WING_ROOT_X) | (y > 1.6), EDGE_HALF_THICKNESS, wing)
    wing = EDGE_HALF_THICKNESS + (wing - EDGE_HALF_THICKNESS) * _smooth_step(1.9, 2.2, np.abs(x))
    return chine_z(x, y) - _soft_max(keel, wing, fillet)


def behind_lips(x, y):
    """Whether a point of the underside belongs to the cowl: 1, or 0 for the
    forebody. The two meet across the keel."""
    x = np.abs(x)
    foot_x, foot_y = MOUTH_FOOT
    across = np.clip((x - foot_x) / (FOREBODY_EDGE_X - foot_x), 0, 1)
    mouth_y = foot_y + (NOTCH_Y - foot_y) * across
    return np.where(x <= foot_x, _smooth_step(foot_y + 0.7, foot_y, y), y < mouth_y - 1e-2)


def lower_z(x, y):
    """The lower skin's height."""
    x, y = np.asarray(x, float), np.asarray(y, float)
    share = behind_lips(x, y)
    # The forebody's lower corner sharpens as it comes to the lip's foot
    reach = _smooth_step(1.02, MOUTH_FOOT[0], np.abs(x)) * _smooth_step(5.4, 4.70, y)
    share = np.where((share == 0) | (np.abs(x) > MOUTH_FOOT[0]), np.maximum(share, reach), share)
    fore, cowl = forebody_lower_z(x, y), cowl_lower_z(x, y)
    return fore + (cowl - fore) * share


def outline_lower_z(x, y):
    """The lower skin along the outline, or the intake's roof over its mouth."""
    x, y = np.asarray(x, float), np.asarray(y, float)
    return np.where(y > COWL_Y, chine_z(x, y) - EDGE_HALF_THICKNESS, lower_z(x, y))


def canopy_z(x, y):
    """The canopy's outer skin, and below the upper skin where there is none."""
    x, y = np.asarray(x, float), np.asarray(y, float)
    height, share = _bubble(x, y, CANOPY, nacelle_deck_z)
    inside = (y < CANOPY[0, 0]) & (y >= CANOPY[-1, 0]) & (share <= 1)
    return np.where(inside, height, -10.0)


def canopy_point(share, y):
    """A point of the canopy's skin at an angle across it: -1 and 1 are the
    sills, 0 the crest. Even along the arc, where the heights are not."""
    share, y = np.asarray(share, float), np.asarray(y, float)
    half_width = _smooth_table(CANOPY, 2, y)
    x = half_width * np.sin(share * np.pi / 2)
    return np.stack([x, y, _bubble(x, y, CANOPY, nacelle_deck_z)[0]], -1)


def inside_outline(x, y):
    """Whether a point is over the planform."""
    return (y <= leading_edge_y(x)) & (y >= trailing_edge_y(x)) & (np.abs(x) <= 6.8)
