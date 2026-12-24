"""What stands about at the edges: carts, stands, a ground power unit, chocks."""

import math

from . import rig
from .shell import at_floor
from .solid import beam, box, curve, cylinder, lathe, prism, rod, standing_box, tube


class _Place:
    """Puts parts given in a thing's own frame where it stands in the room."""

    def __init__(self, builder, x, y, turn=0.0):
        self.builder = builder
        self.matrix = at_floor(x, y, turn)

    def add(self, solid, finish, density=1.0):
        self.builder.add(solid.moved(self.matrix), finish, density)


def _wheel(radius, width, x, y, z=None):
    profile = [(radius * 0.55, 0), (radius * 0.92, 0), (radius, width * 0.2),
               (radius, width * 0.8), (radius * 0.92, width), (radius * 0.55, width)]
    return lathe(profile, 14, is_closed=True).turned(90, "Y").at(x - width / 2, y, z or radius)


def _tool_cart(place, height=1.02):
    place.add(standing_box((0.96, 0.52, height - 0.16), 0.015).at(z=0.16), "cart_red")
    level = 0.22
    for drawer in (0.20, 0.17, 0.12, 0.09, 0.09, 0.07):
        front = box((0.86, 0.02, drawer - 0.012), 0.005).at(0, -0.268, level + drawer / 2)
        place.add(front, "cart_red")
        place.add(box((0.80, 0.022, 0.014), 0.004).at(0, -0.284, level + drawer - 0.025), "aluminium", 0.5)
        level += drawer
    place.add(standing_box((0.98, 0.54, 0.025), 0.006).at(z=height), "rubber")
    for x in (-0.40, 0.40):
        for y in (-0.18, 0.18):
            place.add(_wheel(0.065, 0.035, x, y), "rubber", 0.6)
    place.add(rod((0.52, -0.2, 0.86), (0.52, 0.2, 0.86), 0.013, 6), "steel_bare", 0.5)


def _access_stand(place, steps=8, rise=0.24, going=0.23, width=0.82):
    """Rolling stairs up to a platform with rails."""
    top = steps * rise
    for index in range(steps):
        tread = box((width, going + 0.03, 0.035), 0.006).at(0, index * going, (index + 1) * rise)
        place.add(tread, "aluminium", 0.6)
    end = steps * going
    place.add(box((width, 1.1, 0.05), 0.008).at(0, end + 0.42, top), "aluminium", 0.6)
    for x in (-width / 2, width / 2):
        place.add(beam((x, -0.16, 0.05), (x, end - 0.1, top - 0.03), 0.05, 0.10), "yellow", 0.6)
        place.add(beam((x, -0.16, 0.08), (x, end + 0.95, 0.08), 0.06), "steel_dark", 0.5)
        for y in (end - 0.08, end + 0.92):
            place.add(beam((x, y, 0.05), (x, y, top + 1.05), 0.045), "yellow", 0.5)
        for level in (top + 0.55, top + 1.05):
            place.add(rod((x, end - 0.1, level), (x, end + 0.94, level), 0.018, 6), "yellow", 0.5)
        place.add(rod((x, 0, rise + 0.9), (x, end - 0.08, top + 1.02), 0.018, 6), "yellow", 0.5)
        place.add(rod((x, 0, rise), (x, 0, rise + 0.9), 0.018, 6), "yellow", 0.4)
        for y in (0.0, end + 0.8):
            place.add(_wheel(0.08, 0.04, x, y), "rubber", 0.5)


def _power_unit(place):
    """The ground power unit: a louvred box on wheels with its cable on hooks."""
    place.add(standing_box((2.1, 1.1, 0.95), 0.05).at(z=0.34), "steel_dark")
    place.add(standing_box((1.7, 0.9, 0.10), 0.03).at(z=1.29), "steel_dark")
    for index in range(9):
        louvre = box((0.72, 0.03, 0.035), 0.004).turned(28, "X").at(0.48, -0.56, 0.52 + index * 0.07)
        place.add(louvre, "powder_black", 0.6)
    place.add(box((0.62, 0.03, 0.42), 0.012).at(-0.50, -0.56, 0.92), "powder_black")
    for index in range(4):
        dial = cylinder(0.045, 0.02, 12).turned(90, "X").at(-0.71 + index * 0.14, -0.575, 1.02)
        place.add(dial, "glass_black", 0.5)
        place.add(cylinder(0.018, 0.03, 8).turned(90, "X").at(-0.71 + index * 0.14, -0.575, 0.86), "aluminium", 0.4)
    place.add(rod((0.75, 0.2, 1.38), (0.75, 0.2, 1.72), 0.05, 10), "steel_dark", 0.6)
    for x in (-0.72, 0.72):
        for y in (-0.46, 0.46):
            place.add(_wheel(0.21, 0.13, x, y), "rubber", 0.7)
    place.add(rod((-1.05, 0, 0.36), (-2.0, 0, 0.12), 0.028, 8), "yellow", 0.6)
    coil = [
        (-0.95 + 0.16 * math.cos(a) , -0.62 - 0.012 * a, 0.72 + 0.24 * math.sin(a))
        for a in (i * math.pi / 6 for i in range(30))
    ]
    place.add(tube(coil, 0.022, 6), "rubber", 0.5)


def _cabinet(place, height=2.0):
    place.add(standing_box((0.9, 0.45, height), 0.012), "steel_dark", 0.7)
    for side in (-0.22, 0.22):
        place.add(standing_box((0.42, 0.02, height - 0.1), 0.006).at(side, -0.232, 0.05), "steel_dark", 0.7)
    place.add(box((0.02, 0.03, 0.16), 0.005).at(-0.05, -0.255, height * 0.52), "aluminium", 0.4)


def _crate(place, width=1.2, depth=0.8, height=0.7):
    place.add(standing_box((width, depth, height), 0.02).at(z=0.12), "canvas", 0.8)
    for x in (-width * 0.38, width * 0.38):
        place.add(standing_box((0.09, depth, 0.12)).at(x), "steel_dark", 0.4)
        place.add(standing_box((0.07, depth + 0.03, height + 0.02), 0.006).at(x, 0, 0.12), "steel_dark", 0.5)


def _bottle_rack(place):
    for index in range(4):
        x = -0.42 + index * 0.28
        profile = [(0, 0), (0.105, 0), (0.115, 0.02), (0.115, 1.25), (0.05, 1.40), (0.03, 1.42),
                   (0.03, 1.5), (0, 1.5)]
        place.add(lathe(profile, 12).at(x), "steel_dark" if index % 2 else "powder_black", 0.6)
    for level in (0.35, 1.05):
        place.add(box((1.2, 0.04, 0.05), 0.006).at(0, -0.14, level), "yellow", 0.5)


def _extinguisher(place):
    profile = [(0, 0.12), (0.13, 0.12), (0.15, 0.16), (0.15, 0.78), (0.09, 0.90), (0, 0.92)]
    place.add(lathe(profile, 14), "cart_red", 0.7)
    place.add(rod((0, 0.1, 0.2), (0, 0.26, 1.15), 0.014, 6), "steel_bare", 0.4)
    for x in (-0.17, 0.17):
        place.add(_wheel(0.12, 0.04, x, 0.1), "rubber", 0.5)
    hose = curve([(0, 0, 0.92), (0.14, -0.08, 0.98), (0.18, -0.14, 0.6), (0.12, -0.17, 0.35)], 5)
    place.add(tube(hose, 0.014, 6), "rubber", 0.4)


def _shelving(place, width=2.4, height=2.6):
    for x in (-width / 2, 0, width / 2):
        for y in (-0.28, 0.28):
            place.add(beam((x, y, 0), (x, y, height), 0.05), "structure", 0.5)
    for index, level in enumerate((0.25, 1.0, 1.75, 2.5)):
        place.add(box((width, 0.62, 0.04), 0.004).at(0, 0, level), "steel_dark", 0.5)
        if level > 2:
            continue
        for slot in range(4):
            size = 0.30 + 0.17 * ((slot * 3 + index * 5) % 4) / 3
            bin_ = standing_box((0.44, 0.46, size), 0.02).at(-0.88 + slot * 0.58, -0.02, level + 0.02)
            place.add(bin_, ("canvas", "powder_black", "steel_dark")[(slot + index) % 3], 0.5)


def _chocks(place, reach):
    """A pair of wedges on a rope, fore and aft of a wheel."""
    wedge = prism([(0, 0), (0.17, 0), (0.05, 0.13), (0, 0.13)], 0.34, 0.006)
    wedge = wedge.turned(90, "X").at(0, 0.17)
    place.add(wedge.turned(90).at(0, reach), "yellow")
    place.add(wedge.turned(-90).at(0, -reach), "yellow")
    rope = curve([(0.17, reach + 0.05, 0.05), (0.30, 0.1, 0.012), (0.26, -0.12, 0.012),
                  (0.17, -reach - 0.05, 0.05)], 6)
    place.add(tube(rope, 0.009, 5), "canvas", 0.6)


# What to build, and where: x, y, turn. The west side is the visitor's right.
_PLACES = (
    (_tool_cart, (12.6, 4.4, 118)), (_tool_cart, (13.4, 6.0, 100)), (_tool_cart, (-10.5, -9.0, 60)),
    (_access_stand, (15.8, -5.0, 128)), (_access_stand, (-12.5, -14.5, 20)),
    (_power_unit, (11.0, 2.4, 128)),
    (_cabinet, (22.9, 2.0, -90)), (_cabinet, (22.9, 3.0, -90)), (_cabinet, (22.9, 4.0, -90)),
    (_cabinet, (-17.7, -8.0, 90)), (_cabinet, (-17.7, -7.0, 90)),
    (_shelving, (22.8, -3.0, -90)), (_shelving, (22.8, -5.8, -90)), (_shelving, (-17.6, -13.0, 90)),
    (_bottle_rack, (17.0, -20.6, 180)), (_bottle_rack, (-10.0, -20.6, 180)),
    (_crate, (15.6, -9.0, 24)), (_crate, (17.3, -9.8, 8)), (_crate, (-14.8, -4.6, 75)),
    (_extinguisher, (13.6, -20.4, 180)), (_extinguisher, (-7.8, -20.4, 180)),
)

_WHEELS = ((-1.64, -2.55, 0.29), (1.64, -2.55, 0.29), (0.0, 6.35, 0.235))

# Small lamps that say something is running in the dark
_INDICATORS = ((22.62, 2.1, 1.5), (22.62, 3.1, 1.5), (22.62, 4.2, 1.35), (-17.42, -7.8, 1.5))


def _indicators(root, made):
    builder = rig.Builder()
    for x, y, height in _INDICATORS:
        builder.add(box((0.03, 0.03, 0.03)).moved(at_floor(x, y)).at(z=height), material="Indicator")
    unit = at_floor(*_PLACES[5][1])
    for index in range(3):
        lamp = box((0.022, 0.02, 0.022)).at(-0.36 + index * 0.05, -0.585, 1.10)
        builder.add(lamp.moved(unit), material="Indicator")
    builder.node("LIGHT_Indicators", made, root, states="lit, daylight")


def build(root, builder, made):
    for make, place in _PLACES:
        make(_Place(builder, *place))
    for x, y, reach in _WHEELS:
        _chocks(_Place(builder, x, y), reach)
    _indicators(root, made)
