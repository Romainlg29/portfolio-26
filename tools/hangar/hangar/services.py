"""What a building carries on its walls: cables, boxes, numbers, guards, a hook."""

from .fittings import disc, hinge, latch, pad, together
from .layout import BACK_Y, DOORS_Y, EAST_X, WEST_X
from .place import Place
from .solid import cylinder, lathe, rod, standing_box, tube

# A column's front, from its middle
_FRONT = -0.17
_CONDUITS = (3.55, 3.66, 3.80)


def columns(builder, places_y):
    """The feet of the columns along both walls, and what is fixed to them."""
    for x, turn, side in ((WEST_X + 0.28, 90, "A"), (EAST_X - 0.28, -90, "B")):
        for index, y in enumerate(places_y):
            place = Place(builder, x, y, turn)
            _foot(place)
            # Stood off, for the pipe to its box to pass behind it
            place.face(pad(0.10, 0.10, 0.055).at(-0.08, _FRONT, 2.35), "steel_dark", 0.2)
            place.placard(0, _FRONT - 0.055, 2.35, (f"{side}{index + 1}",), 0.17)
            if index % 2:
                _socket_box(place)
            else:
                _switch_box(place)


def _foot(place):
    place.add(standing_box((0.56, 0.50, 0.03), 0.006), "steel_dark", 0.3)
    place.add(together(
        cylinder(0.018, 0.05, 6).at(x, y, 0.03) for x in (-0.23, 0.23) for y in (-0.2, 0.2)
    ), "steel_bare", 0.2)
    # Striped to the height of a cart
    place.face([pad(0.29, 0.12, 0.004, 0.002).at(0, _FRONT, 0.15 + 0.24 * i) for i in range(5)], "yellow")
    place.face([pad(0.29, 0.12, 0.004, 0.002).at(0, _FRONT, 0.27 + 0.24 * i) for i in range(4)], "powder_black")


def _socket_box(place):
    """Two covered sockets, fed from the conduits above."""
    place.face(pad(0.24, 0.32, 0.09, 0.012).at(0, _FRONT, 1.45), "steel_dark")
    for z in (1.38, 1.52):
        place.face(disc(0.042, 0.03, 12).at(0, _FRONT - 0.09, z), "guard_red" if z > 1.4 else "powder_black")
        place.face(hinge(0.03).turned(90, "Y").at(0, _FRONT - 0.09, z + 0.045), "steel_bare", 0.2)
    _drop(place, 1.61)


def _switch_box(place):
    place.face(pad(0.30, 0.44, 0.13, 0.010).at(0, _FRONT, 1.50), "steel_dark")
    place.face([hinge(0.05).at(-0.14, _FRONT - 0.13, z) for z in (1.36, 1.64)], "steel_bare", 0.2)
    place.face([latch(0.035).at(0.12, _FRONT - 0.13, z) for z in (1.38, 1.60)], "steel_bare", 0.2)
    place.face([disc(0.026, 0.02, 10).at(-0.02, _FRONT - 0.13, 1.46), pad(0.02, 0.09, 0.05, 0.004).at(-0.02, _FRONT - 0.13, 1.46)], "guard_red")
    place.placard(-0.01, _FRONT - 0.13, 1.61, ("400 V",), 0.03, ground="yellow", ink="label")
    _drop(place, 1.72)


def _drop(place, low):
    place.add(rod((0.06, _FRONT - 0.03, low), (0.06, _FRONT - 0.03, _CONDUITS[0]), 0.014, 6), "steel_bare", 0.2)
    place.face([pad(0.07, 0.02, 0.05, 0.004).at(0.06, _FRONT, z) for z in (low + 0.12, 2.75, 3.3)], "steel_dark", 0.2)


def conduits(builder, places_y):
    """Three pipes along each wall, strapped to every column."""
    for x, turn, side in ((WEST_X + 0.28, 90, 1), (EAST_X - 0.28, -90, -1)):
        front = x + side * (0.17 + 0.035)
        for height, radius in zip(_CONDUITS, (0.018, 0.018, 0.034)):
            level = Place(builder, 0, 0).matrix.translation.z + height
            pipe = rod((front, DOORS_Y + 0.6, level), (front, BACK_Y - 0.6, level), radius, 8)
            builder.add(pipe, "steel_bare" if radius < 0.03 else "guard_red", 0.05, flat=0)
        for y in places_y:
            place = Place(builder, x, y, turn)
            place.face(pad(0.05, 0.40, 0.012).at(-0.10, _FRONT - 0.066, 3.68), "steel_dark", 0.2)
            place.face([disc(0.05, 0.05, 10).at(0.13, _FRONT - 0.03, 3.80)], "guard_red", 0.2)


def signs(builder):
    """What a visitor on foot can read on the walls."""
    for x, y in ((13.6, DOORS_Y + 0.02), (-7.8, DOORS_Y + 0.02)):
        place = Place(builder, x, y, 180)
        place.placard(0, -0.14, 2.25, ("FIRE POINT",), 0.12, ground="guard_red", ink="label")
    for x, y, turn, words in (
        (EAST_X, 5.75, -90, ("GROUND EQUIPMENT", "RETURN HERE")),
        (WEST_X, -4.6, 90, ("STORES", "SIGN OUT ALL PARTS")),
    ):
        Place(builder, x, y, turn).placard(0, -0.14, 2.35, words, 0.11, ground="yellow", ink="label")


def hook(builder, x, y, level):
    """The crane's block, its hook with its catch, and the pendant to drive it."""
    place = Place(builder, x, y)
    z = level - place.matrix.translation.z
    points = [(0.0, 0.0), (0.0, -0.12), (0.10, -0.20), (0.13, -0.32), (0.04, -0.43), (-0.09, -0.41), (-0.15, -0.30)]
    place.add(tube([(a, 0, z + b) for a, b in points], [0.03, 0.03, 0.036, 0.042, 0.042, 0.032, 0.014], 7), "steel_bare", 0.3)
    place.add(rod((0.02, 0, z - 0.16), (-0.13, 0, z - 0.29), 0.008, 5), "guard_red", 0.2)
    for side in (-1, 1):
        sheave = lathe([(0, 0), (0.15, 0), (0.15, 0.02), (0, 0.02)], 14).turned(90, "X").at(0, side * 0.125, z + 0.32)
        place.add(sheave, "steel_dark", 0.3)
        place.add(rod((side * 0.1, 0, z + 0.4), (side * 0.1, 0, z + 3.2), 0.009, 5), "steel_dark", 0.05)
    # The pendant hangs to where a hand finds it
    place.add(tube([(1.1, 0, z + 3.3), (1.1, 0, 1.75)], 0.014, 6), "rubber", 0.05)
    place.add(standing_box((0.09, 0.07, 0.34), 0.012).at(1.1, 0, 1.42), "yellow", 0.4)
    for index in range(4):
        place.face(disc(0.018, 0.012, 8).at(1.1, -0.035, 1.49 + 0.055 * index), "powder_black", 0.3)
    place.face(disc(0.024, 0.018, 10).at(1.1, -0.035, 1.71), "guard_red", 0.3)


def build(builder, places_y):
    columns(builder, places_y)
    conduits(builder, places_y)
    signs(builder)
