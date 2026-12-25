"""The chocks the parked jet's wheels stand between, and the ropes that pull
them away. On the ground, not on the jet: hide them for a flight."""

import numpy as np

from . import kit, main_layout, nose, parts, wheels

# Away from the tyre and up. The face towards it is hollowed, as the tyre is round
WEDGE = ((0.040, 0), (0.205, 0), (0.205, 0.024), (0.080, 0.130), (0.004, 0.130), (0.016, 0.070))
WIDTH, BEVEL = 0.34, 0.005
HEIGHT = 0.130
# Of the legs' paint: yellow the tyres and the boots have dulled, and old rope
YELLOW, ROPE = (0.36, 0.235, 0.038), (0.17, 0.15, 0.115)
ROPE_RADIUS = 0.009
# From each wheel's middle to its rope's far end, along the axle
ROPE_REACH = 0.17


def build(root, detail):
    level = parts.Level(detail)
    main_x = main_layout.PIVOT[0] + main_layout.WHEEL_OUTBOARD
    places = [(np.array((side * main_x, main_layout.PIVOT[1])), wheels.MAIN) for side in (1, -1)]
    places.append((nose.PIVOT[:2], wheels.NOSE))
    made = [_pair(size, level).moved(*place, main_layout.GROUND_Z) for place, size in places]
    node = kit.place("GEAR_Chocks_C", kit.join(made), root)
    node["on_ground"] = True


def _reach(size):
    """How far from the axle the tyre is as wide as a wedge is high."""
    return np.sqrt(size.tire_radius**2 - (size.axle_height - HEIGHT) ** 2)


def _pair(size, level):
    """A wedge ahead of a wheel and one behind it, and the rope between them."""
    reach = _reach(size)
    wedge = kit.prism(WEDGE, WIDTH, "Gear_White", bevel=BEVEL).tinted(YELLOW)
    made = []
    for way in (1, -1):
        turn = np.array([[0, 0, way, 0], [way, 0, 0, way * reach], [0, 1, 0, 0], [0, 0, 0, 1.0]])
        made.append(wedge.at(turn))
    if level.fair:
        end = reach + 0.06
        path = [(ROPE_REACH, end, 0.05), (0.29, 0.10, ROPE_RADIUS), (0.26, -0.12, ROPE_RADIUS), (ROPE_REACH, -end, 0.05)]
        made.append(kit.tube(kit.curve(path, 5 if level.fine else 2), ROPE_RADIUS, "Gear_White", 5).tinted(ROPE))
    return kit.join(made)
