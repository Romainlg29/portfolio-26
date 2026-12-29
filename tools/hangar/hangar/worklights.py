"""Lamps over the stores and by the tool carts, left on for whoever works late.

Without them what stands there is a shape in the dark. They hang low and shine
down, so that from the desk only their pools are seen.
"""

import math

from mathutils import Matrix, Vector

from . import rig
from .place import Place
from .solid import box, cylinder, prism, rod

LENGTH, DEPTH = 0.9, 0.07
RADIANCE = 34.0
COLOR = (1.0, 0.86, 0.68)

# x, y and turn of what it hangs from, its height, and how far it reaches out
PLACES = (
    (23.15, 3.0, -90, 2.95, 1.15),
    (23.15, -4.4, -90, 3.15, 1.15),
    (-17.95, -7.5, 90, 2.95, 1.15),
    (-17.95, -13.0, 90, 3.15, 1.15),
)

# The one on a stand: where, which way it looks, how high, and how far it leans down
STAND_AT = (15.3, 4.9, -80)
STAND_HEIGHT, STAND_LEAN = 1.95, 33
STAND_SIZE = (0.40, 0.15)


def _head():
    """The frame of the lamp on the stand, which shines to its own -Y."""
    turn = Matrix.Rotation(math.radians(STAND_LEAN), 4, "X")
    return Matrix.Translation((0, 0, STAND_HEIGHT)) @ turn


def _hood():
    """A gutter upside down, open below."""
    outline = [(-0.075, 0), (-0.062, 0), (-0.036, 0.05), (0.036, 0.05), (0.062, 0), (0.075, 0), (0.045, 0.066), (-0.045, 0.066)]
    return prism(outline, LENGTH + 0.08).turned(90, "X").turned(90).at(-(LENGTH + 0.08) / 2)


def places():
    """Each lamp's place in the room, its turn from shining down, and its size."""
    for x, y, turn, height, reach in PLACES:
        middle = Place(None, x, y, turn).matrix @ Vector((0, -reach, height - 0.012))
        yield middle, (0, 0, math.radians(turn)), (LENGTH, DEPTH)
    # Clear of the glass it stands for
    face = Place(None, *STAND_AT).matrix @ _head() @ Matrix.Translation((0, -0.06, 0))
    shining = face @ Matrix.Rotation(math.radians(-90), 4, "X")
    yield shining.translation, shining.to_euler(), STAND_SIZE


def _on_the_wall(builder, tubes, x, y, turn, height, reach):
    place = Place(builder, x, y, turn)
    place.add(_hood().at(0, -reach, height - 0.005), "powder_black", 0.4)
    for side in (-0.3, 0.3):
        place.add(rod((side, 0.44, height + 0.16), (side, -reach, height + 0.055), 0.012, 6), "steel_dark", 0.2)
        place.add(rod((side, 0.44, height + 0.42), (side, -reach * 0.55, height + 0.10), 0.008, 5), "steel_dark", 0.2)
    tube = box((LENGTH, DEPTH * 0.6, 0.012), 0.004).at(0, -reach, height + 0.030)
    tubes.add(tube.moved(place.matrix), material="Work_Lamp")


def _on_a_stand(builder, tubes):
    """A flood on three legs, its cable let down beside them."""
    place, head = Place(builder, *STAND_AT), _head()
    width, tall = STAND_SIZE
    place.add(box((width + 0.05, 0.07, tall + 0.05), 0.012).moved(head), "yellow", 0.5)
    for side in (-1, 1):
        place.add(rod((side * 0.235, 0, STAND_HEIGHT), (side * 0.235, 0.05, STAND_HEIGHT - 0.17), 0.009, 6), "steel_bare", 0.3)
    place.add(rod((-0.24, 0.05, STAND_HEIGHT - 0.17), (0.24, 0.05, STAND_HEIGHT - 0.17), 0.010, 6), "steel_bare", 0.3)
    place.add(rod((0, 0.05, 0.42), (0, 0.05, STAND_HEIGHT - 0.17), 0.016, 8), "steel_bare", 0.4)
    place.add(cylinder(0.030, 0.07, 8).at(0, 0.05, 1.05), "powder_black", 0.3)
    for degrees in (90, 210, 330):
        out = Vector((math.cos(math.radians(degrees)), math.sin(math.radians(degrees)), 0)) * 0.48
        place.add(rod((0, 0.05, 0.62), (out.x, out.y + 0.05, 0.015), 0.012, 6), "steel_dark", 0.3)
    glass = box((width, 0.006, tall), 0.002).at(0, -0.036)
    tubes.add(glass.moved(place.matrix @ head), material="Work_Lamp")


def build(root, builder, made):
    tubes = rig.Builder()
    for place in PLACES:
        _on_the_wall(builder, tubes, *place)
    _on_a_stand(builder, tubes)
    tubes.node("LIGHT_Work", made, root, states="lit, daylight")
