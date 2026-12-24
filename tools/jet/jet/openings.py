"""Where the skin is cut, and the numbers what fills a cut is built to.

Blender's frame, metres. Everything is given for the right side (+X); `side`
is 1 for right and -1 for left. Heights come from `shape` when a function is
called, so they follow the skin.

Every cut has a straight rim `RIM_DEPTH` deep, built with the skin, that goes
up into a well or down into the cockpit. What fills the cut starts at the
rim's far end, `FILL_OVERLAP` outside the outline, so the two overlap unseen.
"""

import numpy as np

from . import shape

RIM_DEPTH = 0.05
FILL_OVERLAP = 0.01
DOOR_GAP = 0.004
DOOR_THICKNESS = 0.022

# --- Canopy -----------------------------------------------------------------
# Just under the spine's skin rather than well below it as in the reference, so that
# the canopy's aft edge lifts clear of the spine
CANOPY_HINGE = (0.0, 2.75, 1.183)
CANOPY_OPEN_DEGREES = 45
# The sill, the hole in the body's skin, right half: x, y from the front tip
# aft, closed by a straight edge across the spine
_SILL_Y = np.linspace(shape.CANOPY[0, 0], shape.CANOPY[-1, 0], 49)
CANOPY_SILL = np.vstack(
    [
        (0.0, _SILL_Y[0]),
        np.stack([shape._smooth_table(shape.CANOPY, 2, _SILL_Y), _SILL_Y], 1),
        (0.0, _SILL_Y[-1]),
    ]
)
# The glass and the frame's sill bar take this much inside the hole: the
# cockpit's coaming stays inside `sill_half_width(y) - CANOPY_BAR_WIDTH`
CANOPY_BAR_WIDTH = 0.055
CANOPY_BOW_Y = 4.62

# --- Wells: hinge x, the split between doors, fore and aft edges --------------
NOSE_WELL = {
    "half_width": 0.22, "front": 6.54, "split": 5.78, "aft": 4.38,
    "aft_half_width": 0.32, "roof_z": -0.18,
}
MAIN_WELL = {
    "inner": 1.11, "split": 1.464, "outer": 1.756,
    "front": -0.40, "aft": -3.00, "roof_z": 0.14,
    # The wheel lies ahead of the doors' front edge, above the skin
    "box_front": -0.10,
}
WEAPON_BAY = {"half_width": 0.443, "front": 3.54, "aft": -2.60, "roof_z": -0.13}
GUN = {"inner": 1.314, "outer": 1.535, "front": 2.706, "aft": 2.074}
LADDER = {"front": 5.20, "aft": 4.86, "upper_z": -0.10, "lower_z": -0.42}
AIRBRAKE = {
    # Forward edge (the hinge), then aft edge, inboard first
    "hinge": ((2.35, -2.45), (3.45, -3.02)),
    "aft": ((2.35, -3.40), (3.45, -3.97)),
    "depth": 0.07,
}

# --- Intakes ------------------------------------------------------------------
# The mouth's corners: top inner (on the chine), top outer (on the chine),
# bottom outer, bottom inner (against the forebody). The four edges are two
# parallel pairs.
INTAKE_MOUTH = np.array(
    [
        (1.14, 4.55, -0.005),
        (1.80, 3.75, -0.005),
        (1.36, 3.90, -0.84),
        (0.70, 4.70, -0.84),
    ]
)
INTAKE_CORNER_RADIUS = 0.10
INTAKE_LIP_THICKNESS = 0.035
# The duct takes over this far behind the mouth: the airframe's lips and the
# forebody's wall reach there with this very loop
INTAKE_DUCT_START = 0.45
# The lips run on this much past the duct's start, and end in `intake_ring`
INTAKE_LIP_LAP = 0.02
INTAKE_RING_POINTS = (72, 36, 16)

# --- Nozzles ------------------------------------------------------------------
NOZZLE_AXIS = (0.75, 0.05)
NOZZLE_GIMBAL_Y = -6.18
# The nacelle's skin ends here in a ring the nozzle stands in. The airframe
# builds the ring and AIRFRAME_NozzleShroud_*; the engines AIRFRAME_NozzleSeal_*
NOZZLE_RING_Y = -6.36
NOZZLE_RING_RADIUS = 0.50
NOZZLE_RING_OUTER_RADIUS = 0.56
# Aft of the ring the tail deck is a trough about the nozzle's axis: its floor
# is `shape.upper_z`, nowhere nearer the axis than `trough_radius(y)`
TROUGH_RADIUS = ((-6.36, 0.54), (-8.20, 0.60))
ENGINE_FACE_Y = -1.74
ENGINE_FACE_RADIUS = 0.405


def saw_tooth(start, end, teeth, depth):
    """Points from start to end over teeth that stand out to the left."""
    start, end = np.asarray(start, float), np.asarray(end, float)
    along = end - start
    normal = np.array([-along[1], along[0]]) / np.linalg.norm(along)
    steps = np.linspace(0, 1, 2 * teeth + 1)
    out = np.where(np.arange(len(steps)) % 2, depth, 0.0)
    return start + steps[:, None] * along + out[:, None] * normal


def split_edge(start_y, end_y, teeth, depth):
    """The centre line's zigzag two doors share, as (x, y)."""
    y = np.linspace(start_y, end_y, 2 * teeth + 1)
    x = np.where(np.arange(len(y)) % 2, depth, -depth)
    x[0] = x[-1] = 0
    return np.stack([x, y], 1)


def sill_half_width(y):
    """The canopy opening's half width at a station; 0 outside it."""
    y = np.asarray(y, float)
    knots = CANOPY_SILL[1:-1][::-1]
    inside = (y <= CANOPY_SILL[0, 1]) & (y >= CANOPY_SILL[-1, 1])
    return np.where(inside, np.interp(y, knots[:, 1], knots[:, 0]), 0.0)


def canopy_sill(count=96):
    """The hole's edge on the skin, a loop of (x, y, z) from the front tip,
    clockwise from above."""
    right = _resample(CANOPY_SILL, count // 2 + 1)
    left = right[1:-1][::-1] * (-1, 1)
    outline = np.vstack([right, left])
    return _on(shape.upper_z, outline)


# How many teeth the two doors of a well share along the centre line, and how
# far each stands past it. Few and large: many small ones hang like a fringe
SPLIT_TEETH = {"NoseGear": 2, "NoseGearAft": 3, "Bay": 9}
SPLIT_DEPTH = {"NoseGear": 0.025, "NoseGearAft": 0.025, "Bay": 0.034}


def _nose_outline(name, front, aft, half_front, half_aft, side):
    split = split_edge(front, aft, SPLIT_TEETH[name], SPLIT_DEPTH[name])
    outer = np.array([(half_aft, aft), (half_front, front)]) * (side, 1)
    return np.vstack([split, outer])


def _swept_end(inner, outer, teeth, depth, side):
    """An end edge in teeth, from the centre line outboard."""
    return saw_tooth(inner, outer, teeth, depth) * (side, 1)


def door_outline(name, side=1):
    """A door's planform as (x, y), without the gap round it.

    Names: NoseGear, NoseGearAft, MainGear, MainGearIn, Bay, Gun, Ladder.
    The gun is only on the right, the ladder only on the left.
    """
    if name in ("NoseGear", "NoseGearAft"):
        well = NOSE_WELL
        if name == "NoseGear":
            ends = (well["front"], well["split"], well["half_width"], well["half_width"])
        else:
            ends = (well["split"], well["aft"], well["half_width"], well["aft_half_width"])
        return _nose_outline(name, *ends, side)
    if name == "Bay":
        bay = WEAPON_BAY
        split = split_edge(bay["front"], bay["aft"], SPLIT_TEETH["Bay"], SPLIT_DEPTH["Bay"])
        aft = _swept_end((0, bay["aft"]), (bay["half_width"], bay["aft"]), 2, -0.09, side)
        front = _swept_end((0, bay["front"]), (bay["half_width"], bay["front"]), 2, 0.09, side)
        return np.vstack([split, aft[1:], front[:0:-1]])
    if name in ("MainGear", "MainGearIn"):
        well = MAIN_WELL
        inner, outer = (
            (well["split"], well["outer"]) if name == "MainGear" else (well["inner"], well["split"])
        )
        front = saw_tooth((inner, well["front"]), (outer, well["front"]), 2, 0.07)
        aft = saw_tooth((inner, well["aft"]), (outer, well["aft"]), 2, -0.07)
        return np.vstack([front, aft[::-1]]) * (side, 1)
    if name == "Gun":
        front = saw_tooth((GUN["inner"], GUN["front"]), (GUN["outer"], GUN["front"]), 1, 0.06)
        aft = saw_tooth((GUN["inner"], GUN["aft"]), (GUN["outer"], GUN["aft"]), 1, -0.06)
        return np.vstack([front, aft[::-1]])
    if name == "Ladder":
        upper = _x_at_height(LADDER["upper_z"])
        lower = _x_at_height(LADDER["lower_z"])
        # Both long edges follow the skin's level lines, which the chine curves
        y = np.linspace(LADDER["front"], LADDER["aft"], 7)
        top = np.array([(-upper(each), each) for each in y])
        bottom = np.array([(-lower(each), each) for each in y])
        return np.vstack([top, bottom[::-1]])
    raise KeyError(name)


def well_outline(name, side=1):
    """The hole in the skin a well shows through, as (x, y).

    Names: Nose (both sides), Main, Bay (both sides), Gun, Ladder, Airbrake.
    """
    if name == "Nose":
        w = NOSE_WELL
        right = [
            (w["half_width"], w["front"]),
            (w["half_width"], w["split"]),
            (w["aft_half_width"], w["aft"]),
        ]
        return np.array(right + [(-x, y) for x, y in right[::-1]])
    if name == "Main":
        inner, outer = door_outline("MainGearIn"), door_outline("MainGear")
        half = len(inner) // 2
        loop = np.vstack([inner[:half], outer[1:-1], inner[half:]])
        return loop * (side, 1)
    if name == "Bay":
        # Past the zigzag the doors share: aft end, then front end
        right = door_outline("Bay", 1)[2 * SPLIT_TEETH["Bay"] + 1 :]
        front, aft = (0.0, WEAPON_BAY["front"]), (0.0, WEAPON_BAY["aft"])
        return np.vstack([right, [front], (right * (-1, 1))[::-1], [aft]])
    if name == "Airbrake":
        hinge, aft = np.array(AIRBRAKE["hinge"]), np.array(AIRBRAKE["aft"])
        teeth = saw_tooth(aft[0], aft[1], 5, -0.07)
        return np.vstack([hinge, teeth[::-1]]) * (side, 1)
    return door_outline(name, side)


def door_hinge(name, side=1):
    """A door's hinge along its edge: its forward end, its aft end.

    It lies a little outside the skin, clear of the edge's own curve: a door
    turning about a chord of that curve would swing into the skin beside it.
    """
    outline = {
        "NoseGear": ("half_width", "front", "half_width", "split"),
        "NoseGearAft": ("half_width", "split", "aft_half_width", "aft"),
    }
    if name in outline:
        x0, y0, x1, y1 = (NOSE_WELL[key] for key in outline[name])
        ends = [(x0, y0), (x1, y1)]
    elif name == "Bay":
        x = WEAPON_BAY["half_width"]
        ends = [(x, WEAPON_BAY["front"]), (x, WEAPON_BAY["aft"])]
    elif name in ("MainGear", "MainGearIn"):
        x = MAIN_WELL["outer" if name == "MainGear" else "inner"]
        ends = [(x, MAIN_WELL["front"]), (x, MAIN_WELL["aft"])]
    elif name == "Gun":
        ends = [(GUN["outer"], GUN["front"]), (GUN["outer"], GUN["aft"])]
        return _outside(shape.upper_z, np.array(ends), 1)
    elif name == "Ladder":
        return _outside(shape.lower_z, door_outline("Ladder")[:7], -1)
    else:
        raise KeyError(name)
    return _outside(shape.lower_z, np.array(ends) * (side, 1), -1)


# What a door's bevel and paint need between the hinge and the skin
HINGE_CLEARANCE = 0.004


def _outside(height, edge, sign):
    """The chord of a door's edge moved out of the jet until none of the edge
    stands past it. `sign` is 1 for a skin that looks up."""
    if len(edge) == 2:
        edge = edge[0] + (edge[1] - edge[0]) * np.linspace(0, 1, 33)[:, None]
    points = _on(height, edge)
    step = 2e-3
    dx = height(edge[:, 0] + step, edge[:, 1]) - height(edge[:, 0] - step, edge[:, 1])
    outward = np.array([-np.median(dx) / (2 * step), 0.0, 1.0]) * sign
    outward /= np.linalg.norm(outward)
    share = (edge[:, 1:2] - edge[0, 1]) / (edge[-1, 1] - edge[0, 1])
    chord = points[0] + (points[-1] - points[0]) * share
    past = max(((points - chord) @ outward).max(), 0) + HINGE_CLEARANCE
    return points[[0, -1]] + outward * past


def intake_loop(depth=0.0, side=1, count=64, inset=None):
    """The duct's inner wall `depth` metres behind the mouth, as (x, y, z).

    From the top inner corner outboard, down and back in: clockwise from the
    front on the right side. At `depth = INTAKE_DUCT_START` it is the loop the
    airframe's lips end on and the duct begins with; ask for the same `count`.
    """
    inset = INTAKE_LIP_THICKNESS if inset is None else inset
    corners = INTAKE_MOUTH.copy()
    centre = corners.mean(0)
    across = corners[1] - corners[0]
    down = corners[3] - corners[0]
    # Inset along the two edge directions keeps the pairs parallel. The inner
    # side is the forebody's own flank, which has no lip
    u = 0.5 - inset / np.linalg.norm(across)
    v = 0.5 - inset / np.linalg.norm(down)
    shares = np.array([(-0.5, -v), (u, -v), (u, v), (-0.5, v)])
    squared = np.clip(depth / INTAKE_DUCT_START, 0, 1)
    points = _rounded(shares, across, down, count, INTAKE_CORNER_RADIUS)
    loop = centre + points[:, :1] * across + points[:, 1:] * down
    # The section stands square to the flow by the time the duct takes over
    loop[:, 1] += (centre[1] - loop[:, 1]) * (0.35 * squared) - depth
    return loop * (side, 1, 1)


def intake_ring(side=1, detail=0, dense=2048):
    """The very vertices the airframe's lip ends on, a loop of (x, y, z), for
    the duct to be welded to. Closer together where the section turns."""
    loop = intake_loop(INTAKE_DUCT_START + INTAKE_LIP_LAP, 1, dense)
    run = np.roll(loop, -1, axis=0) - loop
    length = np.linalg.norm(run, axis=1)
    along = run / length[:, None]
    turn = np.arccos(np.clip((along * np.roll(along, 1, axis=0)).sum(axis=1), -1, 1))
    weight = np.cumsum(length / length.sum() + turn / turn.sum())
    count = INTAKE_RING_POINTS[detail]
    return loop[np.searchsorted(weight, np.arange(count) / count * weight[-1])] * (side, 1, 1)


def trough_radius(y):
    """The tail deck's trough about a nozzle's axis."""
    (y0, r0), (y1, r1) = TROUGH_RADIUS
    return np.interp(-np.asarray(y, float), (-y0, -y1), (r0, r1))


def nozzle_ring(side=1, count=64, radius=NOZZLE_RING_RADIUS, y=NOZZLE_RING_Y):
    """The nacelle's end ring, a loop of (x, y, z)."""
    angle = np.linspace(0, 2 * np.pi, count, endpoint=False)
    x, z = NOZZLE_AXIS
    return np.stack(
        [side * x + radius * np.sin(angle), np.full(count, y), z + radius * np.cos(angle)], 1
    )


def _rounded(corners, across, down, count, radius):
    """A quadrilateral in shares of its edges, with rounded corners, resampled."""
    scale = np.array([np.linalg.norm(across), np.linalg.norm(down)])
    points = []
    for index, corner in enumerate(corners):
        before, after = corners[index - 1], corners[(index + 1) % 4]
        # The top corners sit under the chine and stay tighter
        size = radius * (0.5 if index < 2 else 1.0)
        start = corner + (before - corner) / np.linalg.norm((before - corner) * scale) * size
        end = corner + (after - corner) / np.linalg.norm((after - corner) * scale) * size
        t = np.linspace(0, 1, 12)[:, None]
        points.append((1 - t) ** 2 * start + 2 * t * (1 - t) * corner + t**2 * end)
    loop = np.vstack(points)
    return _resample(np.vstack([loop, loop[:1]]), count + 1, scale)[:-1]


def _resample(points, count, scale=1.0):
    lengths = np.linalg.norm(np.diff(points, axis=0) * scale, axis=1)
    along = np.concatenate([[0], np.cumsum(lengths)])
    at = np.linspace(0, along[-1], count)
    return np.stack([np.interp(at, along, column) for column in points.T], 1)


def _on(height, outline):
    return np.column_stack([outline, height(outline[:, 0], outline[:, 1])])


def _x_at_height(z):
    """The forebody side's x where the lower skin is at a height."""

    def solve(y):
        x = np.linspace(0, float(shape.edge_x(y)), 400)
        heights = shape.lower_z(x, np.full_like(x, y))
        return float(np.interp(z, heights, x))

    return solve
