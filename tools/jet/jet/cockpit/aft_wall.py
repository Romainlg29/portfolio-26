"""What stands on the wall behind the seat, seen when the canopy is open: ribs,
a beam, two boxes and the lines between them."""

import numpy as np

from .. import openings, shape
from .fittings import screws
from .solids import basis, box, tube

RIBS = (-0.42, -0.21, 0.0, 0.21, 0.42)
RIB_SIZE, BEAM_SIZE = (0.026, 0.024), (0.018, 0.030)
# The canopy closes this far under the skin
UNDER_CANOPY = 0.022
# Across, up from the wall's foot, size
BOXES = (((-0.105, 0.15), (0.150, 0.050, 0.110)), ((0.315, 0.13), (0.130, 0.044, 0.090)))


def _crest(x, back):
    return float(shape.upper_z(x, back)) - openings.RIM_DEPTH - UNDER_CANOPY


def add(part, detail, back, foot):
    """Ribs and boxes on a wall at a station, from its foot up."""
    for x in RIBS:
        wide, deep = RIB_SIZE
        low, high = foot, min(_crest(x - wide, back), _crest(x + wide, back))
        rib = box((wide, deep, high - low), (x, back + deep / 2, (high + low) / 2), 0.004, detail.bevel)
        part.add(rib, "Cockpit_Grey")
        if detail.is_hero:
            face = basis((x, back + deep + 0.0005, 0), (-1, 0, 0), (0, 0, 1))
            screws(part, face, [(0, z) for z in np.arange(low + 0.05, high - 0.02, 0.07)], detail, 0.0034, "Metal_Steel")
    deep, tall = BEAM_SIZE
    height = foot + 0.245
    beam = box((1.02, deep, tall), (0, back + deep / 2, height), 0.003, detail.fine_bevel)
    part.add(beam, "Cockpit_Grey")
    for (x, up), size in BOXES:
        _box(part, detail, (x, back + size[1] / 2, foot + up), size)
    for x, radius, material in ((-0.325, 0.0085, "Hose_Rubber"), (-0.300, 0.005, "Metal_Steel"), (0.115, 0.006, "Metal_Steel")):
        run = [(x, back + 0.030, z) for z in (foot, foot + 0.20, foot + 0.30)]
        run += [(x * 0.55, back + 0.032, foot + 0.36)]
        part.add(tube(run, radius, detail.sides(8), detail.steps(12)), material)


def _box(part, detail, centre, size):
    """A case with a paler lid, screwed on at its corners."""
    part.add(box(size, centre, 0.005, detail.bevel), "Panel_Black")
    x, y, z = centre
    front = y + size[1] / 2
    lid = box((size[0] - 0.014, 0.005, size[2] - 0.014), (x, front + 0.002, z), 0.0015, detail.fine_bevel)
    part.add(lid, "Cockpit_Grey")
    if detail.is_hero:
        face = basis((x, front + 0.0045, z), (-1, 0, 0), (0, 0, 1))
        across, up = size[0] / 2 - 0.016, size[2] / 2 - 0.016
        screws(part, face, [(a * across, b * up) for a in (-1, 1) for b in (-1, 1)], detail, 0.0032, "Metal_Steel")
