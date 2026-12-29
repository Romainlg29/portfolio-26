"""What stands about at the edges, and the small lamps that say it is alive."""

from . import rig
from .equipment import access_stand, power_unit, tool_cart
from .layout import CENTER_X
from .place import Place, at_floor
from .solid import box
from .stores import bottle_rack, cabinet, crate, extinguisher, shelving

# What to build, and where: x, y, turn, then its own. The west side is the visitor's right.
_PLACES = (
    (tool_cart, (12.6, 4.4, 118), {"open_drawer": 4}), (tool_cart, (13.4, 6.0, 100), {}),
    (tool_cart, (-10.5, -9.0, 60), {"open_drawer": 3}),
    (access_stand, (15.8, -5.0, 128), {}), (access_stand, (-12.5, -14.5, 20), {}),
    (power_unit, (11.0, 2.4, 128), {}),
    (cabinet, (22.9, 2.0, -90), {"title": "HYDRAULICS", "number": 1}),
    (cabinet, (22.9, 3.0, -90), {"title": "AVIONICS", "number": 2}),
    (cabinet, (22.9, 4.0, -90), {"title": "POWER", "number": 3}),
    (cabinet, (-17.7, -8.0, 90), {"title": "ENGINE", "number": 4}),
    (cabinet, (-17.7, -7.0, 90), {"title": "SEALANTS", "number": 5}),
    (shelving, (22.8, -3.0, -90), {"aisle": "A"}), (shelving, (22.8, -5.8, -90), {"aisle": "B"}),
    (shelving, (-17.6, -13.0, 90), {"aisle": "C"}),
    (bottle_rack, (17.0, -20.6, 180), {}), (bottle_rack, (-10.0, -20.6, 180), {"gas": "OXYGEN"}),
    (crate, (15.6, -9.0, 24), {}), (crate, (17.3, -9.8, 8), {"words": ("CANOPY SEAL", "KEEP DRY")}),
    (crate, (-14.8, -4.6, 75), {"words": ("FAN BLADES", "THIS SIDE UP")}),
    (extinguisher, (13.6, -20.4, 180), {}), (extinguisher, (-7.8, -20.4, 180), {}),
)

# Small lamps that say something is running in the dark, over the cabinets' placards
_INDICATORS = ((22.65, 2.1, 1.64), (22.65, 3.1, 1.64), (22.65, 4.1, 1.64), (-17.45, -7.8, 1.64))


def _indicators(root, made):
    builder = rig.Builder()
    for x, y, height in _INDICATORS:
        builder.add(box((0.03, 0.03, 0.03)).moved(at_floor(x, y)).at(z=height), material="Indicator")
    unit = at_floor(*_PLACES[5][1])
    for index in range(3):
        lamp = box((0.022, 0.02, 0.022)).at(-0.31 + index * 0.045, -0.578, 1.145)
        builder.add(lamp.moved(unit), material="Indicator")
    builder.node("LIGHT_Indicators", made, root, states="lit, daylight")


def build(root, made):
    """A node for each side of the room: a visitor rarely sees both, and either has few enough points for 16 bits."""
    sides = {"West": rig.Builder(), "East": rig.Builder()}
    for make, place, options in _PLACES:
        side = "East" if place[0] > CENTER_X else "West"
        make(Place(sides[side], *place), **options)
    for name, builder in sides.items():
        builder.node(f"HANGAR_Stores_{name}", made, root)
    _indicators(root, made)
