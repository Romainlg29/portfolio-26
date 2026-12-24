"""The keys' legends: one atlas for QWERTY and one for AZERTY, cell for cell.

White on black. A cell is `(1 / COLUMNS, 1 / ROWS)` and the first is empty.
"""

import numpy
from PIL import Image, ImageDraw, ImageFont

COLUMNS, ROWS = 12, 10
CELL_PIXELS = 104
FONT = "/usr/share/fonts/opentype/inter/Inter-Medium.otf"

_NAMED = {
    "Escape": "esc", "PrintScreen": "prt\nsc", "ScrollLock": "scr\nlk", "Pause": "pause",
    "Backspace": "←", "Insert": "ins", "Home": "home", "PageUp": "pg\nup", "NumLock": "num",
    "NumpadDivide": "/", "NumpadMultiply": "×", "NumpadSubtract": "−", "NumpadAdd": "+",
    "NumpadEnter": "enter", "NumpadDecimal": ".", "Tab": "tab", "Enter": "enter", "Delete": "del",
    "End": "end", "PageDown": "pg\ndn", "CapsLock": "caps", "ShiftLeft": "shift",
    "ShiftRight": "shift", "ControlLeft": "ctrl", "ControlRight": "ctrl", "MetaLeft": "meta",
    "MetaRight": "fn", "AltLeft": "alt", "AltRight": "alt gr", "ContextMenu": "menu", "Space": "",
    "ArrowUp": "↑", "ArrowDown": "↓", "ArrowLeft": "←", "ArrowRight": "→",
    **{f"F{n}": f"F{n}" for n in range(1, 13)},
    **{f"Numpad{n}": str(n) for n in range(10)},
}

# Shifted and plain, then the third level where a layout prints one
_QWERTY = {
    "Backquote": "~`", "Minus": "_-", "Equal": "+=", "BracketLeft": "{[", "BracketRight": "}]",
    "Semicolon": ":;", "Quote": "\"'", "Backslash": "|\\", "IntlBackslash": "><", "Comma": "<,",
    "Period": ">.", "Slash": "?/",
    **{f"Digit{(n + 1) % 10}": f"{shifted}{(n + 1) % 10}" for n, shifted in enumerate("!@#$%^&*()")},
    **{f"Key{c}": c for c in "ABCDEFGHIJKLMNOPQRSTUVWXYZ"},
}
_AZERTY = {
    **_QWERTY,
    "Backquote": "²", "Minus": "°)]", "Equal": "+=}", "BracketLeft": "¨^", "BracketRight": "£$¤",
    "Semicolon": "M", "Quote": "%ù", "Backslash": "µ*", "IntlBackslash": "><", "KeyM": "?,",
    "Comma": ".;", "Period": "/:", "Slash": "§!",
    **{f"Digit{(n + 1) % 10}": legend for n, legend in enumerate(
        ("1&", "2é~", "3\"#", "4'{", "5([", "6-|", "7è`", "8_\\", "9ç^", "0à@")
    )},
    "KeyQ": "A", "KeyW": "Z", "KeyA": "Q", "KeyZ": "W",
}
LAYOUTS = {"qwerty": _QWERTY, "azerty": _AZERTY}

CODES = [*_NAMED, *_QWERTY]


def _cell_corner(index):
    """The lower left of a cell, v upwards: the first is at the top left."""
    return (index % COLUMNS) / COLUMNS, 1 - (index // COLUMNS + 1) / ROWS


def cell_uv(index, u, v):
    left, low = _cell_corner(index)
    return left + u / COLUMNS, low + v / ROWS


def blank_uv():
    """A corner that is black in every cell: a cap's plain faces are laid there."""
    return cell_uv(0, 0.97, 0.97)


def offset_of(code):
    """From the first cell to this key's own, in glTF's v downwards."""
    index = CODES.index(code) + 1
    (left, low), (first_left, first_low) = _cell_corner(index), _cell_corner(0)
    return left - first_left, first_low - low


def _write(draw, x, y, text, pixels):
    font = ImageFont.truetype(FONT, pixels)
    draw.multiline_text((x, y), text, fill=255, font=font, anchor="la" if "\n" not in text else None, spacing=2)


def _draw_cell(draw, x, y, legend, is_named):
    size = CELL_PIXELS
    if is_named:
        pixels = int(size * (0.42 if len(legend) == 1 else 0.28))
        _write(draw, x + size * 0.12, y + size * 0.12, legend, pixels)
    elif len(legend) == 1:
        _write(draw, x + size * 0.13, y + size * 0.08, legend, int(size * 0.50))
    else:
        _write(draw, x + size * 0.13, y + size * 0.05, legend[0], int(size * 0.38))
        _write(draw, x + size * 0.13, y + size * 0.50, legend[1], int(size * 0.38))
        if len(legend) > 2:
            _write(draw, x + size * 0.58, y + size * 0.50, legend[2], int(size * 0.34))


def paint(directory):
    for layout, own in LAYOUTS.items():
        image = Image.new("L", (COLUMNS * CELL_PIXELS, ROWS * CELL_PIXELS), 0)
        draw = ImageDraw.Draw(image)
        for index, code in enumerate(CODES, start=1):
            x, y = (index % COLUMNS) * CELL_PIXELS, (index // COLUMNS) * CELL_PIXELS
            _draw_cell(draw, x, y, own.get(code) or _NAMED[code], code in _NAMED)
        levels = numpy.asarray(image)
        Image.fromarray(numpy.dstack([levels] * 3)).save(directory / f"legends_{layout}.png")
