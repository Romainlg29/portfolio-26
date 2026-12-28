"""The legends' atlas: which rectangle of it each panel and placard owns.

Geometry asks where a cell is; `textures` paints the cells. The packing is
worked out from the same list on both sides, so it is never stored: paint the
textures again after any change to a cell or a panel.
"""

from dataclasses import dataclass
from functools import cache

import numpy as np

from .panels import AMBER, PANELS

SIZE = 2048
BLACK = (0.012, 0.012, 0.012)
MARGIN = 6


@dataclass(frozen=True)
class Cell:
    width: float
    height: float
    # (kind, x, y, ...) in metres from the middle, y up
    marks: tuple = ()
    base: str = "panel"


BUTTON_SIZE = (0.0260, 0.0180)
KEY_SIZE = (0.0165, 0.0155)
LAMP_SIZE = (0.0200, 0.0100)
# A guard's cover laid flat, a side to either hand of its top
GUARD_CELL = (0.092, 0.064)
COMPASS_RADIUS = 0.0205
COMPASS_HEIGHT = 0.0240
# The heading in the middle of its card, whose ends then meet between two numbers
COMPASS_MIDDLE = 15

# Capital letters' heights: what a pilot reads at arm's length, and no less
TITLE, LABEL, END = 0.0060, 0.0057, 0.0046


def _panel_marks(panel):
    """The writing round a panel's controls. A name stands on the pilot's side
    of what it names, where neither a lever nor a knob can hide it."""
    marks = [("frame",)]
    if panel.title:
        marks.append(("heading", panel.length / 2 - 0.0095, panel.title))
    for item in panel.items:
        if item.kind == "knob":
            marks.append(("dial", item.x, item.y, 0.0135 * item.size))
            away = 0.0240 if item.is_label_above else -0.0210 * item.size
            marks.append(("text", item.x, item.y + away, item.label, LABEL))
        elif item.kind == "toggle":
            marks.append(("ring", item.x, item.y, 0.0080))
            # Its ends stand on the pilot's side, where the lever hides neither
            side = -1 if item.control.endswith("_R") else 1
            marks.append(("text", item.x + side * 0.0050, item.y - 0.0155, item.label, LABEL))
            for end, away in zip(item.ends, (0.0048, -0.0048)):
                marks.append(("side", item.x + side * 0.0098, item.y + away, end, END, "lm" if side > 0 else "rm"))
        elif item.kind == "guard":
            if item.control.startswith("MasterArm"):
                # Its name is on its cover, and its panel says which way is which round it
                marks.append(("hazard", item.x, item.y + 0.002, 0.046, 0.074, 0.0080))
                continue
            marks.append(("hazard", item.x, item.y + 0.002, 0.038, 0.070, 0.0045))
            marks.append(("text", item.x, item.y - 0.0410, item.label.replace(" ", "\n"), LABEL))
    return tuple(marks) + panel.marks


def _compass_marks():
    """The compass's card, laid flat: east to the right of north, as the
    world is and as the screens' tapes have it."""
    metres = COMPASS_RADIUS * np.pi / 180
    points = {0: "N", 90: "E", 180: "S", 270: "W"}
    marks = []
    for heading in range(0, 360, 10):
        x = ((heading - COMPASS_MIDDLE + 180) % 360 - 180) * metres
        is_named = heading % 30 == 0
        marks.append(("line", x, -0.0085, x, -0.0045 if is_named else -0.0062, 0.0005))
        if is_named:
            word = points.get(heading, str(heading // 10))
            marks.append(("text", x, 0.0015, word, 0.0066 if heading in points else 0.0048))
    return tuple(marks)


def _all_cells():
    cells = {name: Cell(panel.width, panel.length, _panel_marks(panel)) for name, panel in PANELS.items()}
    for panel in PANELS.values():
        for item in panel.items:
            if item.kind in ("button", "key"):
                size = BUTTON_SIZE if item.kind == "button" else KEY_SIZE
                cells[f"cap_{item.label}"] = Cell(*size, (("cap", item.label),), "cap")
            elif item.kind == "lamp":
                cells[f"lamp_{item.label}"] = Cell(*LAMP_SIZE, (("lamp", item.label),))
    cells |= {
        "plain": Cell(0.026, 0.026, (), "cap"),
        "white": Cell(0.006, 0.006, (("fill", (0.62, 0.62, 0.60)),)),
        "amber": Cell(0.006, 0.006, (("lit", AMBER),)),
        "guard": Cell(*GUARD_CELL, (("guard",),)),
        "guard_arm": Cell(*GUARD_CELL, (("guard",), ("text", 0.0, 0.0085, "MASTER\nARM", 0.0046))),
        "stripes": Cell(0.330, 0.024, (("stripes", 0.020),)),
        "arch": Cell(
            0.128,
            0.200,
            (
                ("text", 0.0, -0.0426, "IDLE", TITLE),
                ("text", 0.0, 0.0280, "MIL", TITLE),
                ("text", 0.0, 0.0450, "MAX", TITLE),
                ("text", -0.0475, 0.0, "L ENG", LABEL),
                ("text", 0.0475, 0.0, "R ENG", LABEL),
                *(
                    ("line", side * 0.0200, y, side * (0.0150 if index % 2 else 0.0125), y, 0.0005)
                    for index, y in enumerate(np.linspace(-0.0426, 0.0426, 13))
                    for side in (-1, 1)
                ),
            ),
        ),
        "placard_seat": Cell(
            0.060,
            0.040,
            (
                ("triangle", -0.0185, -0.001, 0.0095),
                ("text", 0.0095, 0.010, "DANGER", 0.0056),
                ("text", 0.0095, 0.001, "EJECTION SEAT", 0.0034),
                ("text", 0.0095, -0.005, "CHECK PINS", 0.0034),
                ("text", 0.0095, -0.011, "BEFORE ENTRY", 0.0034),
                ("box", 0, 0, 0.057, 0.037, 0.003, 0.0006),
            ),
        ),
        "placard_safe": Cell(
            0.050,
            0.018,
            (
                ("text", -0.0125, 0.0, "SAFE", 0.0042),
                ("text", 0.0105, 0.0, "ARMED", 0.0042),
                ("box", 0, 0, 0.047, 0.015, 0.002, 0.0005),
            ),
        ),
        "placard_eject": Cell(0.046, 0.017, (("text", 0.0, 0.0, "EJECT", 0.0086, BLACK),), "yellow"),
        "placard_canopy": Cell(
            0.060,
            0.020,
            (
                ("text", 0.0, 0.0035, "CANOPY", 0.0050),
                ("text", 0.0, -0.0045, "PULL TO OPEN", 0.0034),
                ("box", 0, 0, 0.057, 0.017, 0.002, 0.0005),
            ),
        ),
        "placard_step": Cell(0.050, 0.014, (("text", 0.0, 0.0, "NO STEP", 0.0060),)),
        "placard_data": Cell(
            0.044,
            0.026,
            (
                ("box", 0, 0, 0.041, 0.023, 0.002, 0.0004),
                ("text", 0.0, 0.0065, "SURVIVAL KIT", 0.0032),
                ("text", 0.0, 0.0010, "INSPECT 180 DAYS", 0.0026),
                ("text", 0.0, -0.0040, "SER 0026-114", 0.0026),
                ("text", 0.0, -0.0085, "LOT 07", 0.0024),
            ),
        ),
        "compass": Cell(2 * np.pi * COMPASS_RADIUS, COMPASS_HEIGHT, _compass_marks()),
        "placard_hose": Cell(0.040, 0.012, (("text", 0.0, 0.0, "OXY  G-SUIT", 0.0040),)),
    }
    return cells


CELLS = _all_cells()


@cache
def _layout():
    """The finest texel density the cells fit at, and where each then is."""
    for density in range(3600, 2400, -25):
        sizes = {
            name: (round(cell.width * density), round(cell.height * density)) for name, cell in CELLS.items()
        }
        by_width = sorted(sizes, key=lambda name, of=sizes: (of[name], name), reverse=True)
        by_height = sorted(sizes, key=lambda name, of=sizes: (of[name][1], of[name][0], name), reverse=True)
        by_side = sorted(sizes, key=lambda name, of=sizes: (max(of[name]), min(of[name]), name), reverse=True)
        for names in (by_width, by_height, by_side):
            places, reach = _pack(sizes, names)
            if reach <= SIZE:
                return density, places
    raise ValueError(f"the legends need {reach} pixels, have {SIZE}")


def pixels_per_meter():
    return _layout()[0]


def packed():
    """Each cell's left, top, width and height in the atlas, in pixels."""
    return _layout()[1]


def _pack(sizes, names):
    """Put rectangles as high up as the skyline lets each. Returns where they
    went, and how far down they reach."""
    places, skyline = {}, np.full(SIZE, MARGIN)
    for name in names:
        width, height = sizes[name]
        spans = np.lib.stride_tricks.sliding_window_view(skyline[MARGIN : SIZE - MARGIN], width + MARGIN).max(
            1
        )
        left = int(np.argmin(spans))
        top = int(spans[left])
        places[name] = (left + MARGIN, top, width, height)
        skyline[left + MARGIN : left + width + 2 * MARGIN] = top + height + MARGIN
    return places, int(skyline.max())


def place(uvs, name):
    """UVs in metres from a cell's middle, as UVs of the atlas."""
    left, top, width, height = packed()[name]
    middle = np.array([left + width / 2, SIZE - top - height / 2]) / SIZE
    half = np.array([width / 2 - 1, height / 2 - 1]) / SIZE
    scale = pixels_per_meter() / SIZE
    if name in ("plain", "white", "amber"):
        extent = max(np.abs(np.vstack(uvs)).max(), 1e-6)
        scale = min(scale, half.min() / extent)
    return [np.clip(corner * scale, -half, half) + middle for corner in uvs]
