"""The jet's outer shape, as heights over its planform.

Blender's frame, metres: +Y forward, +Z up, +X the right wing. The origin is
the centre of gravity. Every part reads its skin from here, so a change to the
shape carries through doors, control surfaces and wells.
"""

import itertools

import numpy as np

# The forebody's chine from the nose to the intake's notch: (x, y), a smooth
# ogive. Aft of it the outline is straight runs, as a faceted jet's is.
NOSE_CHINE = np.array(
    [
        (0.0, 8.9), (0.22, 8.35), (0.44, 7.75), (0.68, 7.00),
        (0.86, 6.30), (1.03, 5.35), (1.14, 4.55),
    ]
)
# The right half's outline from the nose, clockwise from above: (x, y)
COWL_AND_WING_EDGE = np.array(
    [(1.14, 4.55), (1.80, 3.75), (2.05, 2.65), (2.62, 1.45), (6.80, -5.1)]
)
TIP = np.array([(6.80, -5.1), (6.80, -6.2), (6.25, -7.1)])
TRAILING_EDGE = np.array([(6.25, -7.1), (3.95, -5.9), (1.90, -8.15)])
TAIL = np.array([(1.90, -8.15), (1.45, -7.55), (0.0, -7.9)])
# The tail deck's edge is a plate this thick, in saw teeth that stand out aft
# of the line above: how many on each run, how deep
TAIL_EDGE_THICKNESS = 0.046
TAIL_TEETH, TAIL_TOOTH_DEPTH = (3, 5), 0.10

# The body: y, top, bottom. The crest climbs at 8 degrees or more all the way
# to the windscreen's foot, or a shelf would lie before the glass
STATIONS = np.array(
    [
        (8.9, 0.006, -0.0005),
        (8.4, 0.195, -0.215),
        (7.8, 0.393, -0.428),
        (7.2, 0.550, -0.570),
        (6.5, 0.672, -0.665),
        (6.0, 0.752, -0.7177),
        (5.4, 0.808, -0.7759),
        (4.55, 0.832, -0.845),
        (3.2, 0.858, -0.90),
        (2.0, 0.880, -0.92),
        (0.0, 0.860, -0.92),
        (-2.5, 0.770, -0.885),
        (-4.4, 0.520, -0.800),
        (-6.36, 0.110, -0.690),
        (-8.2, 0.040, -0.560),
    ]
)
# The half width it takes above, aft of the intakes' notch. The first two rows
# leave the notch as the chine comes to it, or a crease would cross the back
BODY_WIDTH = np.array(
    [
        (4.9, 1.092), (4.55, 1.14), (4.1, 1.215), (3.2, 1.44), (1.8, 1.77),
        (0.0, 1.96), (-2.5, 1.96), (-4.4, 1.86), (-6.36, 1.70), (-8.2, 1.60),
    ]
)

# The canopy's crest and half width at its sill, then the spine it runs into.
# The rows are faired: the bend between them grows and fades once along the glass
CANOPY = np.array(
    [
        (6.00, 0.752, 0.056),
        (5.60, 0.866, 0.289),
        (5.00, 1.046, 0.502),
        (4.50, 1.192, 0.591),
        (4.00, 1.297, 0.643),
        (3.50, 1.336, 0.660),
        (3.10, 1.313, 0.651),
        (2.74, 1.268, 0.634),
    ]
)
SPINE = np.array(
    [
        (2.74, 1.268, 0.634),
        (1.80, 1.165, 0.590),
        (0.50, 1.040, 0.570),
        (-1.00, 0.905, 0.505),
        (-2.60, 0.790, 0.380),
        (-4.00, 0.600, 0.260),
    ]
)

WING_ROOT_X = 1.9
WING_HALF_THICKNESS_ROOT = 0.165
WING_HALF_THICKNESS_TIP = 0.050
LEADING_EDGE_SLOPE = 0.165
TRAILING_EDGE_SLOPE = 0.092
ANHEDRAL_PER_METER = -0.045
EDGE_HALF_THICKNESS = 0.006
# The cowl over the intakes: how steep the facet along its edge is, how high it
# goes, how gently the shelf inside it climbs on to the body, and how far (in
# height) the creases round the facet are rounded
SHOULDER_SLOPE, SHOULDER_HEIGHT, SHELF_SLOPE, SHOULDER_CREASE = 0.70, 0.125, 0.16, 0.009
# Where the facet has all its height, and where it is the wing's leading edge
SHOULDER_FADE = (2.3, -0.9)

# The intake: the forebody's flank keeps this section into the duct
FOREBODY_FLANK_SLOPE = 1.905
FOREBODY_EDGE_X = 1.14
COWL_Y = 3.75
# Where the cowl's and the body's flank would reach the chine: y, x
COWL_EDGE = np.array(
    [(3.75, 1.80), (2.65, 2.015), (1.2, 2.06), (-2.5, 2.05), (-5.0, 2.00), (-8.2, 1.90)]
)
# How steep that flank is: y, drop per metre across
COWL_FLANK_SLOPE = np.array([(-8.2, 1.15), (-5.0, 1.35), (0.0, 1.58), (3.75, 1.90)])
NOTCH_Y = 4.55
MOUTH_FOOT = (0.70, 4.70)

# The engines' axes, and where their nacelles end and the tail deck begins
NACELLE_X, NACELLE_Z = 0.75, 0.05
NACELLE_END_Y = -6.36
NACELLE_FLANK = np.radians(55)
# Ahead of the engines they run on over the ducts and dive under the body behind
# the canopy: one that starts further aft swells out of the back as a hump
NACELLE_TOP = np.array(
    [
        (-6.36, 0.612), (-5.0, 0.664), (-3.5, 0.704), (-1.5, 0.730), (0.5, 0.722),
        (1.5, 0.685), (2.5, 0.600), (3.5, 0.380), (4.5, -0.200),
    ]
)
NACELLE_NARROWING = 0.30
TROUGH = np.array([(-8.2, 0.60), (-6.36, 0.54)])


def _tail_edge():
    """The tail's line with its teeth, from the boom's tip to the centre."""
    made = [TAIL[:1]]
    for start, end, teeth in zip(TAIL[:-1], TAIL[1:], TAIL_TEETH):
        along = (end - start) / np.linalg.norm(end - start)
        out = np.array([-along[1], along[0]])
        out = -out if out[1] > 0 else out
        steps = np.linspace(0, 1, 2 * teeth + 1)[1:, None]
        depth = np.where(np.arange(1, 2 * teeth + 1) % 2, TAIL_TOOTH_DEPTH, 0)[:, None]
        made.append(start + steps * (end - start) + depth * out)
    return np.vstack(made)


TAIL_EDGE = _tail_edge()


def _spline(table, column=1):
    """A cubic through a table's stations with no jump in its curvature, which a
    strip light's reflection would show as a kink. Its ends are straight."""
    rows = table[np.argsort(table[:, 0])]
    knots, values = rows[:, 0], rows[:, column]
    step, slope = np.diff(knots), np.diff(values) / np.diff(knots)
    system = np.eye(len(knots))
    for index in range(1, len(knots) - 1):
        before, after = step[index - 1], step[index]
        system[index, index - 1 : index + 2] = before, 2 * (before + after), after
    bend = np.linalg.solve(system, np.concatenate([[0], 6 * np.diff(slope), [0]]))

    def evaluate(y):
        y = np.clip(y, knots[0], knots[-1])
        at = np.clip(np.searchsorted(knots, y) - 1, 0, len(step) - 1)
        h, a, b = step[at], knots[at + 1] - y, y - knots[at]
        return (
            (bend[at] * a**3 + bend[at + 1] * b**3) / (6 * h)
            + (values[at] / h - bend[at] * h / 6) * a
            + (values[at + 1] / h - bend[at + 1] * h / 6) * b
        )

    return evaluate


_top_z, _bottom_z = _spline(STATIONS, 1), _spline(STATIONS, 2)
_chine_x, _body_width = _spline(NOSE_CHINE[:, ::-1]), _spline(BODY_WIDTH)
_cowl_edge_x = _spline(COWL_EDGE)
_cowl_slope = _spline(COWL_FLANK_SLOPE)
# The canopy and the spine are one line, so that its bend carries over the joint
_BACK = np.vstack([CANOPY, SPINE[1:]])
_crest_z, back_half_width = _spline(_BACK, 1), _spline(_BACK, 2)
_nacelle_top_z, _trough_radius = _spline(NACELLE_TOP), _spline(TROUGH)


def _leading_edge():
    """The whole leading edge as a fine polyline: the ogive, then the runs."""
    y = np.linspace(NOSE_CHINE[0, 1], NOTCH_Y, 160)
    x = _chine_x(y)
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
    return _aft_edge(x, TAIL)


def _aft_edge(x, tail):
    aft = np.vstack([tail[::-1], TRAILING_EDGE[::-1][1:], TIP[::-1][1:2]])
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
    return np.maximum(_soft_max(centre, boom, 0.12), 0)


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


def _plate_half_thickness(x):
    outboard = np.maximum(np.abs(x) - 1.7, 0)
    # Eased in, as a taper that starts at a line would crease the wing there
    out = np.where(outboard < 0.6, outboard**2 / 1.2, outboard - 0.3) / 4.8
    return WING_HALF_THICKNESS_ROOT + (WING_HALF_THICKNESS_TIP - WING_HALF_THICKNESS_ROOT) * out


def _wedged(x, y, plate, fore, crease=0.10):
    """A flat plate with a wedge to each edge, eased into one another."""
    aft = TRAILING_EDGE_SLOPE * trailing_edge_distance(x, y)
    return _soft_min(_soft_min(fore, aft, 0.05), plate, crease) + EDGE_HALF_THICKNESS


def wing_half_thickness(x, y):
    """The wing's, from its middle surface to either skin."""
    fore = LEADING_EDGE_SLOPE * leading_edge_distance(x, y)
    return _wedged(x, y, _plate_half_thickness(x), fore)


def _side_edge_x(y):
    """The cowl's side and the wing's leading edge as one line, eased round
    where it turns in: the bevel along it bends there without a crease."""
    at = None
    for (x0, y0), (x1, y1) in itertools.pairwise(COWL_AND_WING_EDGE[1:]):
        line = x0 + (y0 - y) * (x1 - x0) / (y0 - y1)
        at = line if at is None else _soft_max(at, line, 0.10)
    return at


def _cowl_distance(x, y):
    """How far a point is behind the cowl's front edge, and in from its side."""
    notch, corner, _, root, tip = COWL_AND_WING_EDGE
    square = (root[1] - tip[1]) / np.linalg.norm(tip - root)
    side = np.minimum(square * (_side_edge_x(y) - x), 6.8 - x)
    return _distance_inside(x, y, notch, corner), side


def _cowl_parts(x, y):
    """The cowl's facet and the shelf inside it, as heights, and how much of a
    shoulder there is here: 1 over the intake, 0 where only the wing is left."""
    x = np.abs(x)
    share = _smooth_step(SHOULDER_FADE[1], SHOULDER_FADE[0], y)
    front, side = _cowl_distance(x, y)
    slope = LEADING_EDGE_SLOPE + (SHOULDER_SLOPE - LEADING_EDGE_SLOPE) * share
    facet = np.maximum(_soft_min(SHOULDER_SLOPE * front, slope * side, SHOULDER_CREASE), 0)
    inside = _soft_min(facet / slope - SHOULDER_HEIGHT / SHOULDER_SLOPE, 0.9, 0.8)
    wing = _plate_half_thickness(x)
    shelf = wing + (SHOULDER_HEIGHT + SHELF_SLOPE * inside - wing) * share
    return facet, shelf, share


def cowl_height(x, y):
    """The upper side of the cowl and the wing: over the intake a facet up to a
    crisp shoulder, which lies down into the wing's own as it runs aft."""
    facet, shelf, share = _cowl_parts(x, y)
    crease = 0.10 + (SHOULDER_CREASE - 0.10) * share
    return _wedged(np.abs(x), y, shelf, facet, crease)


def _dome(share, power, flare):
    """A cross-section: 1 on the centre line, 0 at its side."""
    return (1 - np.clip(share, 0, 1) ** power) ** flare


def _upper_body(x, y):
    height = _top_z(y)
    half_width = np.where(y > NOTCH_Y, np.maximum(_chine_x(y), 1e-3), _body_width(y))
    aft = _smooth_step(5.0, 1.8, y)
    # From the edge's own thickness, or a flat rim would run round the chine
    share = np.abs(x) / half_width
    dome = _dome(share, 1.9 + 0.15 * aft, 1.0 + 0.42 * aft)
    # Past its side it falls away, clear of the cowl's and the wing's bevel
    past = 0.8 * np.maximum(share - 1, 0) ** 2 * (y < NOTCH_Y)
    return EDGE_HALF_THICKNESS + (height - EDGE_HALF_THICKNESS) * dome - past


def _bubble(x, y, crest, half_width, shoulder, flare=0.66):
    """A rounded top standing on the body at its half width."""
    foot = shoulder(half_width, y)
    share = np.abs(x) / half_width
    return foot + (crest - foot) * _dome(share, 2.25, flare), share


def _nacelle_top(x, y):
    """Two engine nacelles standing out of the aft deck."""
    across = np.abs(np.abs(x) - NACELLE_X)
    # Narrower again ahead, or it would stand up under the gun's door
    radius = 0.56 + 0.20 * _smooth_step(NACELLE_END_Y - 0.6, NACELLE_END_Y + 4.6, y)
    radius = radius - NACELLE_NARROWING * _smooth_step(-1.0, 2.4, y)
    turn = radius * np.sin(NACELLE_FLANK)
    arc = np.sqrt(np.maximum(radius**2 - np.minimum(across, turn) ** 2, 0)) - radius
    flank = -np.tan(NACELLE_FLANK) * np.maximum(across - turn, 0)
    return _nacelle_top_z(y) + arc + flank


def _body_with_nacelles(x, y):
    aft, ahead = _smooth_step(0.2, -6.6, y), _smooth_step(-1.0, 2.4, y)
    return _soft_max(_upper_body(x, y), _nacelle_top(x, y), 0.30 - 0.21 * aft - 0.12 * ahead)


def _with_spine(x, y, body):
    """The spine on the body's back: it takes over the canopy's section, whose
    sides stand upright, and lays them down until they run into the body."""
    lying = _smooth_step(2.74, 1.95, y)
    bubble, share = _bubble(x, y, _crest_z(y), back_half_width(y), _body_with_nacelles)
    rise = _soft_max(_crest_z(y) - _upper_body(np.zeros_like(x), y), 0, 0.10)
    fairing = body + rise * _dome(share, 2.0, 1.0 + 0.9 * _smooth_step(2.74, 1.2, y))
    return np.where(share < 1, bubble + (fairing - bubble) * lying, body)


def _deck(x, y):
    """The upper skin ahead of the nacelles' end, carried on aft of it."""
    body = _body_with_nacelles(x, y)
    behind = _smooth_step(-4.0, -2.4, y)
    body = np.where(y <= SPINE[0, 0], body + (_with_spine(x, y, body) - body) * behind, body)
    # Opens as a cone from the notch
    cone = np.where(y < NOTCH_Y, 0.025 * (1 - np.exp(12 * np.minimum(y - NOTCH_Y, 0))), 0)
    wide = 0.44 * _smooth_step(4.6, 1.2, y) * _smooth_step(-7.5, -4.0, y)
    wing = cowl_height(x, y)
    wing = np.where(np.abs(x) < 1e-6 + edge_x(y), wing, EDGE_HALF_THICKNESS)
    # Ahead of the notch the body runs out to the chine by itself
    wing = np.where(y > NOTCH_Y, 0, wing)
    # The fillet starts from nothing at the edge, or it would lift it, and
    # over the intake it stays inside the shoulder, which it would blur
    facet, shelf, share = _cowl_parts(x, y)
    crease = _smooth_step(0, 0.12, np.maximum(body, wing) - EDGE_HALF_THICKNESS)
    kept = _smooth_step(0.02, 0.24, facet - shelf)
    fillet = (cone + wide * (1 + (kept - 1) * share)) * crease
    return chine_z(x, y) + _soft_max(body, wing, np.maximum(fillet, 1e-4))


# Across the spine's half width: rows of vertices up its side, which stands
# upright behind the canopy
FOOT_SHARES = (0.84, 0.92, 0.965, 0.989, 1.0, 1.04)


def on_spine_foot(x, y):
    """Where the rows above are all the vertices there should be."""
    share = np.abs(x) / back_half_width(y)
    return (y < SPINE[0, 0]) & (y > 1.88) & (share > 0.80) & (share < 1.08)


def crease_lines():
    """The right half's tight creases above, as (x, y): the cowl's front facet
    against the forebody, the facet's own corner, the shoulder along its top and
    the spine's foot behind the canopy. A mesh needs vertices on them."""
    yield from nose_lines()
    yield from _valley_lines()
    yield from _hip_lines()
    yield from shoulder_lines()
    yield from _boom_lines()
    yield from spine_foot_lines()


# A crease has a row of vertices on each of its sides, this far from it: one on
# the crease itself would shade both sides as if they were round
BESIDE_CREASE = 0.012


def _valley_lines():
    """Beside the cowl's front facet and shelf where the forebody meets them."""
    y = np.linspace(NOTCH_Y - 0.05, 3.5, 18)
    x = np.linspace(0.8, 1.5, 1401)
    apart = [np.where(x < edge_x(at), np.abs(_upper_body(x, at) - cowl_height(x, at)), 9) for at in y]
    middle = x[np.argmin(apart, axis=1)]
    yield np.column_stack([middle - 0.05, y])
    # Further aft a fillet opens there, which the free points follow
    sharp = y > 4.0
    for offset in (-BESIDE_CREASE, BESIDE_CREASE):
        yield np.column_stack([middle + offset, y])[sharp]


def _hip_lines():
    """Beside the facet's own corner, up from the intake's."""
    corner = COWL_AND_WING_EDGE[1]
    angles = np.linspace(np.pi, 1.4 * np.pi, 721)
    around = np.stack([np.cos(angles), np.sin(angles)], 1)
    front, side = _cowl_distance(*(corner + 0.1 * around).T)
    inward = around[np.argmin(np.abs(front - side))]
    across = np.array([-inward[1], inward[0]])
    along = np.linspace(0.016, 0.18, 6)[:, None]
    for offset in (-BESIDE_CREASE, BESIDE_CREASE):
        yield corner + inward * along + across * offset


def _boom_lines():
    """Along the tail boom's brow, where the wing's back turns down into a
    nozzle's trough."""
    x = np.linspace(1.42, 1.95, 1061)
    y = np.linspace(-6.42, -7.95, 32)
    brow = np.empty(len(y))
    for index, at in enumerate(y):
        z = tail_deck_z(x, np.full_like(x, at))
        brow[index] = x[1:-1][np.argmin(np.diff(z, 2))]
    # The samples' own steps are not the brow's
    for _ in range(3):
        brow[1:-1] = 0.25 * brow[:-2] + 0.5 * brow[1:-1] + 0.25 * brow[2:]
    # It sharpens as it runs aft
    width = np.interp(-y, (6.7, 7.8), (1.0, 0.35))
    for across in (-0.085, -0.050, -0.026, -0.009, 0.009, 0.026, 0.050, 0.085):
        line = np.column_stack([brow + across * width, y])
        yield line[tail_distance(*line.T) > 0.04]


def shoulder_lines(offsets=(-0.028, -0.010, 0.010, 0.028)):
    """Rows along both sides of the shoulder: it is rounded between them."""
    corner_y = COWL_AND_WING_EDGE[1, 1]
    y = np.concatenate([np.linspace(4.30, corner_y, 9), np.linspace(corner_y - 0.05, 0.75, 34)])
    x = np.linspace(0.8, 3.2, 2401)
    top = []
    for at in y:
        facet, shelf, _ = _cowl_parts(x, at)
        within = np.flatnonzero(x < edge_x(at))
        top.append(x[within[np.flatnonzero(facet[within] > shelf[within])[-1]]])
    for offset in offsets:
        line = np.column_stack([np.array(top) + offset, y])
        # It comes out of the forebody a little behind the notch
        yield line[_upper_body(*line.T) + 0.01 < cowl_height(*line.T)]


def spine_foot_lines(shares=FOOT_SHARES):
    """The spine's right side behind the canopy, from its shoulder to its foot."""
    y_foot = np.linspace(SPINE[0, 0] - 0.035, 1.9, 24)
    for share in shares:
        line = np.column_stack([share * back_half_width(y_foot), y_foot])
        # The foot itself starts from the corner of the canopy's opening
        corner = np.array([[SPINE[0, 2] + 0.0025, SPINE[0, 0] - 0.0025]])
        yield np.vstack([corner, line]) if share == 1 else line


def nose_lines():
    """Rows from the nose's tip aft, too near its edges for a grid to reach."""
    for share, tip in ((0.3, 8.80), (0.58, 8.84), (0.82, 8.72), (0.94, 8.55)):
        y = np.linspace(tip, 7.55, 22)
        yield np.column_stack([share * _chine_x(y), y])


def crease_lines_below():
    """The same for the underside: where the cowl's side turns in to the chine,
    and further aft into the wing."""
    yield from nose_lines()
    # From the very corner of the lip, whose shade would else run down a triangle
    y = np.concatenate([COWL_Y - np.array([0.006, 0.025, 0.06]), np.linspace(COWL_Y - 0.12, 2.3, 9)])
    edge = np.minimum(_cowl_edge_x(y), edge_x(y) - 0.004)
    for inside in (0.0, 0.016, 0.05):
        yield np.column_stack([edge - inside, y])
    # Then the fillet between the flank and the wing, in rows all along it
    y = np.linspace(2.2, -7.0, 40)
    x = np.linspace(1.6, 2.2, 601)
    root = np.empty(len(y))
    for index, at in enumerate(y):
        keel, wing, _ = _cowl_lower_parts(x, np.full_like(x, at))
        root[index] = x[np.argmin(np.abs(keel - wing))]
    for across in (-0.12, -0.08, -0.045, -0.015, 0.015, 0.045, 0.08, 0.12):
        yield np.column_stack([root + across, y])


def _trough(x, y):
    """The channel a nozzle lies in, open to the deck above."""
    across = np.abs(np.abs(x) - NACELLE_X)
    radius = _trough_radius(y)
    turn = radius * np.sin(NACELLE_FLANK)
    arc = NACELLE_Z - np.sqrt(np.maximum(radius**2 - np.minimum(across, turn) ** 2, 0))
    return arc + np.tan(NACELLE_FLANK) * np.maximum(across - turn, 0)


def tail_deck_z(x, y):
    """The upper skin aft of the nacelles' end: two troughs and their banks."""
    x, y = np.asarray(x, float), np.asarray(y, float)
    banks = _soft_min(_deck(x, y), _trough(x, y), 0.12)
    ahead = tail_distance(x, y)
    plate = lower_z(x, y) + TAIL_EDGE_THICKNESS
    # The fillet closes with the deck, whose edge is one even plate
    round_ = np.maximum(_soft_min(ahead / 0.35, 1, 0.6), 0) + 1e-4
    closed = _soft_min(banks, plate + 0.75 * ahead, 0.20 * round_)
    # Out on the wing the two are one surface, and the wing's edge is its own
    inboard = _smooth_step(1.98, 1.86, np.abs(x))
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
    height = -_bottom_z(y)
    edge = np.where(y > NOTCH_Y, np.maximum(_chine_x(y), 0.01), FOREBODY_EDGE_X)
    round_keel = height * _dome(np.abs(x) / edge, 2.1, 0.92)
    slope = np.maximum(FOREBODY_FLANK_SLOPE, height / edge * 1.35)
    flanked = _flanked(x, height, edge, slope, 0.55 * height)
    drop = round_keel + (flanked - round_keel) * _smooth_step(8.2, 5.6, y)
    return -np.maximum(drop, 0) - EDGE_HALF_THICKNESS - _bump(x, y)


def _cowl_lower_parts(x, y):
    """The cowl's keel with its flank, the wing it meets, both as depths, and
    the fillet between them."""
    # Ahead of the outer lip the section is held, so the lower lip lies on it
    y = np.minimum(y, COWL_Y)
    height = -_bottom_z(y)
    edge = _soft_min(_cowl_edge_x(y), edge_x(y), 0.02)
    slope = _cowl_slope(y)
    keel = np.maximum(_flanked(x, height, edge, slope, 0.22), 0)
    fillet = 0.02 + 0.18 * _smooth_step(3.6, 0.6, y) * _smooth_step(-8.0, -5.5, y)
    wing = wing_half_thickness(x, y)
    # The wing grows out of the cowl's side aft of the intake
    outboard = _smooth_step(1.9, 2.2, np.abs(x))
    # Further aft it is there from the root on, or a groove would run along it
    grown = (outboard + (1 - outboard) * _smooth_step(1.4, -0.4, y)) * _smooth_step(2.6, 0.9, y)
    wing = EDGE_HALF_THICKNESS + (wing - EDGE_HALF_THICKNESS) * grown
    return keel, wing, fillet


def cowl_lower_z(x, y):
    """The underside from the intakes' lips aft."""
    x, y = np.asarray(x, float), np.asarray(y, float)
    return chine_z(x, y) - _soft_max(*_cowl_lower_parts(x, y))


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


def _canopy(x, y):
    half_width = np.maximum(back_half_width(y), 1e-3)
    return _bubble(x, y, _crest_z(y), half_width, nacelle_deck_z)


def canopy_z(x, y):
    """The canopy's outer skin, and below the upper skin where there is none."""
    x, y = np.asarray(x, float), np.asarray(y, float)
    height, share = _canopy(x, y)
    inside = (y < CANOPY[0, 0]) & (y >= CANOPY[-1, 0]) & (share <= 1)
    return np.where(inside, height, -10.0)


def canopy_point(share, y):
    """A point of the canopy's skin at an angle across it: -1 and 1 are the
    sills, 0 the crest. Even along the arc, where the heights are not."""
    share, y = np.asarray(share, float), np.asarray(y, float)
    half_width = back_half_width(y)
    x = half_width * np.sin(share * np.pi / 2)
    return np.stack([x, y, _canopy(x, y)[0]], -1)


def inside_outline(x, y):
    """Whether a point is over the planform."""
    return (y <= leading_edge_y(x)) & (y >= _aft_edge(x, TAIL_EDGE)) & (np.abs(x) <= 6.8)
