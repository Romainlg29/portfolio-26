"""How the wing is cut into surfaces: planform polygons and hinge lines."""

from dataclasses import dataclass, field

import numpy as np

from .. import openings, shape, tail

# Half the gap round a moving part, and the bevel its edges are rounded by
HALF_GAP = 0.0025
BEVEL = 0.0025
RADOME_Y = 7.50
# Where the deck ahead of the nacelles' end and the one aft of it are level
NACELLE_END_X = 1.58

# Without a tail these alone roll it and hold its nose straight as it rolls in a
# hard pull. That last is the drag rudders' work, so they reach out to the tip
ELEVON_INNER_CHORD, ELEVON_OUTER_CHORD, DRAG_RUDDER_CHORD = 1.08, 1.02, 1.00
# Along the outer trailing edge, from the notch
ELEVON_OUTER_END = 1.02
DRAG_RUDDER_START, DRAG_RUDDER_END = 1.08, 2.32
FLAP_INNER_CHORD, FLAP_OUTER_CHORD = 0.42, 0.36
# Where a pylon goes under the right wing, inboard first: behind the leading-edge
# flaps' hinges and ahead of the elevons', whose surfaces turn clear of it
WING_HARDPOINTS = ((2.60, -1.20), (4.10, -2.70))
# How far past the outline a polygon reaches, so that the outline cuts it
BEYOND = 0.2


@dataclass
class Surface:
    """A part cut out of the wing: its polygon and hinge, (x, y) on the right."""

    name: str
    polygon: np.ndarray
    hinge: np.ndarray
    side: int = 1
    through: bool = True
    extra: dict = field(default_factory=dict)

    def mirrored(self):
        return Surface(self.name, self.polygon * (-1, 1), self.hinge * (-1, 1), -self.side, self.through)

    @property
    def key(self):
        return f"{self.name}_{'R' if self.side > 0 else 'L'}"


def _line(start, end, inset):
    """A line moved into the wing: a point on it, its direction, its normal."""
    start, end = np.asarray(start, float), np.asarray(end, float)
    direction = (end - start) / np.linalg.norm(end - start)
    normal = np.array([-direction[1], direction[0]])
    return start + normal * inset, direction, normal


def _meet(one, other):
    (p, d, _), (q, e, _) = one, other
    s = np.linalg.solve(np.stack([d, -e], 1), q - p)[0]
    return p + d * s


def _past(start, end, extra=BEYOND):
    return end + (end - start) / np.linalg.norm(end - start) * extra


def _quad(name, hinge_start, hinge_end, edge_end, edge_start):
    polygon = np.array(
        [hinge_start, hinge_end, _past(hinge_end, edge_end), _past(hinge_start, edge_start)]
    )
    return Surface(name, polygon, np.array([hinge_start, hinge_end]))


def _elevons():
    tip, notch, tail = shape.TRAILING_EDGE
    inner = _line(tail, notch, ELEVON_INNER_CHORD)
    outer = _line(notch, tip, ELEVON_OUTER_CHORD)
    corner = _meet(inner, outer)
    root = inner[0] + inner[1] * ((2.07 - inner[0][0]) / inner[1][0])
    root_edge = tail + inner[1] * 0.62
    yield _quad("Elevon_Inner", root, corner, notch, root_edge)
    outboard = outer[0] + outer[1] * ELEVON_OUTER_END
    yield _quad("Elevon_Outer", corner, outboard, outboard - outer[2] * ELEVON_OUTER_CHORD, notch)
    rudder = _line(notch, tip, DRAG_RUDDER_CHORD)
    start, end = (rudder[0] + rudder[1] * at for at in (DRAG_RUDDER_START, DRAG_RUDDER_END))
    drop = outer[2] * DRAG_RUDDER_CHORD
    yield _quad("DragRudder", start, end, end - drop, start - drop)


def _flaps():
    root, tip = shape.COWL_AND_WING_EDGE[-2:]
    for name, chord, start, end in (
        ("LEFlap_Inner", FLAP_INNER_CHORD, 0.50, 4.10),
        ("LEFlap_Outer", FLAP_OUTER_CHORD, 4.10, 7.20),
    ):
        point, direction, normal = _line(tip, root, chord)
        length = np.linalg.norm(tip - root)
        inboard, outboard = (point + direction * (length - at) for at in (start, end))
        yield _quad(name, inboard, outboard, outboard - normal * chord, inboard - normal * chord)


def surfaces():
    """Every surface cut through both skins, both sides."""
    right = [*_elevons(), *_flaps()]
    return right + [each.mirrored() for each in right]


def airbrakes():
    made = Surface(
        "Airbrake", openings.well_outline("Airbrake"), np.array(openings.AIRBRAKE["hinge"]), through=False
    )
    return [made, made.mirrored()]


def outline():
    """The whole planform, clockwise from the nose's tip."""
    right = np.vstack(
        [shape.LEADING_EDGE, shape.TIP[1:], shape.TRAILING_EDGE[1:], tail.EDGE[1:]]
    )
    left = right[1:-1][::-1] * (-1, 1)
    return np.vstack([right, left])


# The lips' saw teeth: how many, how deep, and the shares of the edge they
# take up. Few and large, as the doors' are
OUTER_LIP_TEETH = (5, 0.110, 0.055, 0.95)
LOWER_LIP_TEETH = (5, 0.085, 0.05, 0.92)


def mouth(side=1):
    """The intake's opening in the underside, its lips in saw teeth."""
    a, b, c, d = openings.INTAKE_MOUTH[:, :2]
    teeth = [_teeth(b, c, *OUTER_LIP_TEETH), _teeth(c, d, *LOWER_LIP_TEETH)]
    beyond = np.array([b + (0.25, 0.10), a + (0.25, 0.30)])
    return np.vstack([a[None], beyond[::-1], *teeth, d[None]]) * (side, 1)


def _teeth(start, end, count, depth, first, last):
    """A lip's edge with teeth standing forward out of it, but at its ends."""
    steps = np.linspace(first, last, 2 * count + 1)
    points = start + (end - start) * steps[:, None]
    # By the chine the mouth is a narrow corner: the first teeth are smaller
    top = openings.INTAKE_MOUTH[:2, :2]
    slope = (top[1, 1] - top[0, 1]) / (top[1, 0] - top[0, 0])
    room = top[0, 1] + (points[1::2, 0] - top[0, 0]) * slope - points[1::2, 1]
    points[1::2, 1] += np.minimum(depth, 0.6 * room)
    return np.vstack([start, points])


def radome():
    """Everything ahead of the radome's joint."""
    return np.array([(-1.0, RADOME_Y), (1.0, RADOME_Y), (1.0, 9.2), (-1.0, 9.2)])


def nacelle_end():
    return np.array([(-NACELLE_END_X, shape.NACELLE_END_Y), (NACELLE_END_X, shape.NACELLE_END_Y)])
