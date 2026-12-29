"""The airfields, whose ground is made even for a jet to roll on. `crates/combat/src/airfield.rs` does the same."""

import json
from pathlib import Path

import numpy

AIRFIELDS = json.loads((Path(__file__).resolve().parents[3] / "crates/combat/ground/airfields.json").read_text())
# How far the even ground goes past a runway's sides, seen from its middle line, and past its ends
PAD_HALF_WIDTH_METERS = 75
PAD_PAST_END_METERS = 60


def _even(airfield, square):
    """What an airfield makes of the corners of a square: which ones it moves, and to how many metres."""
    places = numpy.arange(square.cells + 1) * square.cell_meters - square.half_meters
    east, south = numpy.meshgrid(places, places)
    first, last = airfield["ends"]
    way = numpy.array([last["east"] - first["east"], last["south"] - first["south"]])
    length = numpy.hypot(*way)
    ahead, aside = way / length
    middle = [(first[side] + last[side]) / 2 for side in ("east", "south")]
    half_length, half_width = length / 2 + PAD_PAST_END_METERS, PAD_HALF_WIDTH_METERS
    # A corner is moved if one of the cells that it is of has some of the pad: neither the cell's own
    # directions nor the pad's then tell the two apart
    half_cell = square.cell_meters / 2
    reach = half_cell * (abs(ahead) + abs(aside))
    is_even = numpy.zeros(east.shape, bool)
    for down, right in ((-1, -1), (-1, 1), (1, -1), (1, 1)):
        x, z = east + right * half_cell - middle[0], south + down * half_cell - middle[1]
        is_even |= (
            (numpy.abs(x * ahead + z * aside) < half_length + reach)
            & (numpy.abs(z * ahead - x * aside) < half_width + reach)
            & (numpy.abs(x) < half_cell + half_length * abs(ahead) + half_width * abs(aside))
            & (numpy.abs(z) < half_cell + half_length * abs(aside) + half_width * abs(ahead))
        )
    along = (east - middle[0]) * ahead + (south - middle[1]) * aside
    low, high = first["heightMeters"], last["heightMeters"]
    return is_even, (low + high) / 2 + along / length * (high - low)


def level(meters, square):
    """The heights with every runway on an even slope, and which of them that has moved."""
    is_moved = numpy.zeros(meters.shape, bool)
    for airfield in AIRFIELDS:
        is_even, even = _even(airfield, square)
        meters = numpy.where(is_even, even, meters)
        is_moved |= is_even
    return meters, is_moved


def reaches(west, north, side):
    """Whether some of a square of ground, in metres from the middle, may have been moved."""
    around = PAD_HALF_WIDTH_METERS + PAD_PAST_END_METERS + 300
    return any(
        west - around < max(end["east"] for end in airfield["ends"])
        and west + side + around > min(end["east"] for end in airfield["ends"])
        and north - around < max(end["south"] for end in airfield["ends"])
        and north + side + around > min(end["south"] for end in airfield["ends"])
        for airfield in AIRFIELDS
    )
