"""Where a thing stands in the room, and how its parts get there."""

import math

from mathutils import Matrix, Vector

from .fittings import FRONT, front_of, letters, pad, screws, together
from .layout import FLOOR_Z
from .solid import Solid

# A small part's share of the lightmap: its light hardly changes over it
FACE_DENSITY = 0.45


def at_floor(x, y, turn_degrees=0.0):
    """A frame on the hangar's floor."""
    return Matrix.Translation((x, y, FLOOR_Z)) @ Matrix.Rotation(math.radians(turn_degrees), 4, "Z")


class Place:
    """Puts parts given in a thing's own frame where it stands in the room."""

    def __init__(self, builder, x, y, turn=0.0):
        self.builder = builder
        self.matrix = at_floor(x, y, turn)

    def add(self, solid, finish, density=1.0):
        self.builder.add(solid.moved(self.matrix), finish, density)

    def face(self, solids, finish, density=FACE_DENSITY, turn=0.0):
        """Parts seen from the front, or from a side by a turn, as one chart.

        They are given as seen from -Y, before the turn about the thing's middle.
        """
        solid = together([solids] if isinstance(solids, Solid) else solids).turned(turn)
        towards = Matrix.Rotation(math.radians(turn), 3, "Z") @ FRONT
        seen = front_of(solid, towards).moved(self.matrix)
        out = self.matrix.to_3x3() @ towards
        self.builder.add(seen, finish, density, flat=0 if abs(out.x) > abs(out.y) else 1)

    def placard(self, x, y, z, words, height=0.022, turn=0.0, ground="label", ink="powder_black"):
        """Lines of words on a plate that is as wide as they need."""
        lines = [letters(word, height) for word in words]
        wide = max(max(v.x for v in line.vertices) - min(v.x for v in line.vertices) for line in lines)
        tall = height * (1.7 * len(lines) + 0.9)
        size = (wide + 2.2 * height, tall)
        self.face(pad(*size, 0.003, 0.002).at(x, y, z), ground, turn=turn)
        top = z + 0.85 * height * (len(lines) - 1)
        self.face(
            [line.at(x, y - 0.003, top - 1.7 * height * i) for i, line in enumerate(lines)], ink, 0.2, turn
        )
        return size

    def fastened(self, x, y, z, size, finish="steel_bare", turn=0.0, **options):
        """Screw heads in a plate's corners."""
        self.face(screws(*size, **options).at(x, y, z), finish, 0.25, turn)
