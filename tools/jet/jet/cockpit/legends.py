"""The legends' atlas: which rectangle of it each panel and placard owns.

Geometry asks where a cell is; `textures` paints the cells. The packing is
worked out from the same list on both sides, so it is never stored: paint the
textures again after any change to a cell or a panel.
"""

from dataclasses import dataclass
from functools import cache

import numpy as np

from .panels import PANELS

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


BUTTON_SIZE = (0.0220, 0.0160)
KEY_SIZE = (0.0165, 0.0155)


def _panel_marks(panel):
    """The writing round a panel's controls."""
    marks = [("frame",)]
    if panel.title:
        marks.append(("text", 0, panel.length / 2 - 0.0085, panel.title, 0.0044))
    for item in panel.items:
        if item.kind == "knob":
            marks.append(("dial", item.x, item.y, 0.0135 * item.size))
            away = 0.0240 if item.is_label_above else -0.0215 * item.size
            marks.append(("text", item.x, item.y + away, item.label, 0.0034))
        elif item.kind == "toggle":
            marks.append(("ring", item.x, item.y, 0.0078 * item.size))
            away = -0.0205 if item.is_label_below else 0.0185
            marks.append(("text", item.x, item.y + away * item.size, item.label, 0.0034 * item.size**0.5))
            for end, away in zip(item.ends, (0.0115, -0.0125)):
                marks.append(("text", item.x, item.y + away * item.size, end, 0.0026 * item.size))
        elif item.kind == "lamp":
            marks.append(("text", item.x, item.y - 0.0088, item.label, 0.0024))
        elif item.kind == "guard":
            if item.control.startswith("MasterArm"):
                # Its panel writes its own legends round it, larger
                marks.append(("hazard", item.x, item.y + 0.002, 0.046, 0.082, 0.0080))
                continue
            marks.append(("hazard", item.x, item.y + 0.002, 0.038, 0.070, 0.0045))
            marks.append(("text", item.x, item.y + 0.0425, item.label, 0.0034))
    return tuple(marks) + panel.marks


def _all_cells():
    cells = {name: Cell(panel.width, panel.length, _panel_marks(panel)) for name, panel in PANELS.items()}
    for panel in PANELS.values():
        for item in panel.items:
            if item.kind in ("button", "key"):
                size = BUTTON_SIZE if item.kind == "button" else KEY_SIZE
                cells[f"cap_{item.label}"] = Cell(*size, (("cap", item.label),), "cap")
    cells |= {
        "plain": Cell(0.026, 0.026, (), "cap"),
        "white": Cell(0.006, 0.006, (("fill", (0.62, 0.62, 0.60)),)),
        "guard": Cell(0.092, 0.064, (("guard",),)),
        "guard_arm": Cell(0.092, 0.064, (("guard",), ("text", 0.0, 0.0085, "MASTER\nARM", 0.0042))),
        "stripes": Cell(0.330, 0.024, (("stripes", 0.020),)),
        "worn_edge": Cell(0.560, 0.0060, (("worn",),)),
        "lamp_lit": Cell(0.006, 0.006, (("lit", (1.0, 0.72, 0.42)),)),
        "lamp_dark": Cell(0.006, 0.006, (("fill", (0.10, 0.075, 0.05)),)),
        "lamp_green": Cell(0.006, 0.006, (("lit", (0.25, 1.0, 0.45)),)),
        "arch": Cell(
            0.128,
            0.200,
            (
                ("text", 0.0, -0.0426, "IDLE", 0.0044),
                ("text", 0.0, 0.0280, "MIL", 0.0044),
                ("text", 0.0, 0.0450, "MAX", 0.0044),
                ("text", -0.0475, 0.0, "L ENG", 0.0040),
                ("text", 0.0475, 0.0, "R ENG", 0.0040),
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
        "compass": Cell(
            0.044,
            0.025,
            (
                *(
                    ("text", x, 0.0025, word, 0.0062)
                    for x, word in ((-0.0145, "33"), (0.0, "N"), (0.0145, "3"))
                ),
                *(
                    ("line", x, -0.0085, x, -0.0045 if index % 3 == 0 else -0.0062, 0.0005)
                    for index, x in enumerate(np.linspace(-0.01933, 0.01933, 9) + 0.0)
                ),
                ("line", 0.0, -0.0105, 0.0, 0.0105, 0.0004),
            ),
        ),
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
    if name in ("plain", "white") or name.startswith("lamp_"):
        extent = max(np.abs(np.vstack(uvs)).max(), 1e-6)
        scale = min(scale, half.min() / extent)
    return [np.clip(corner * scale, -half, half) + middle for corner in uvs]
