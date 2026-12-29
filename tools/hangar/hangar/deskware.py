"""The small things of whoever works at the desk: a checklist, a pen, tape, clips."""

from .fittings import letters, together
from .solid import box, curve, cylinder, lathe, prism, rounded_rectangle, standing_box, tube

CLIPBOARD_AT = (0.655, -0.262, -9)
TAPE_AT = (0.47, -0.315)
LINES = ("FUEL", "TYRES", "INTAKES", "CANOPY", "PINS OUT", "BAY DOORS")


def _lying(solid, x=0.0, y=0.0, z=0.0):
    """What was made to be seen from -Y, laid on its back."""
    return solid.turned(-90, "X").at(x, y, z)


def _checklist(put):
    """A page of the walk round, half of it ticked."""
    put(prism(rounded_rectangle(0.160, 0.225, 0.008, 2), 0.0035, 0.001), "steel_dark", 1.2)
    put(standing_box((0.142, 0.196, 0.0008)).at(0, -0.008, 0.0036), "label", 1.6)
    page = 0.0036
    ink = [_lying(letters("BEFORE FLIGHT", 0.0075), 0, 0.072, page)]
    for index, line in enumerate(LINES):
        y = 0.047 - 0.022 * index
        words = letters(line, 0.0055)
        left = min(v.x for v in words.vertices)
        ink.append(_lying(words, -0.040 - left, y, page))
        for dx, dy, size in ((0, 0.0045, (0.010, 0.0008)), (0, -0.0045, (0.010, 0.0008)),
                             (-0.0046, 0, (0.0008, 0.009)), (0.0046, 0, (0.0008, 0.009))):
            ink.append(_sheet(*size).at(-0.054 + dx, y + dy, page + 0.0014))
    put(together(ink), "powder_black", 0.6, flat=2)
    ticks = []
    for index in range(4):
        y = 0.047 - 0.022 * index
        ticks += [_sheet(0.004, 0.0012).turned(-48).at(-0.0565, y - 0.0005, page + 0.0018),
                  _sheet(0.011, 0.0012).turned(56).at(-0.0525, y + 0.0025, page + 0.0018)]
    put(together(ticks), "guard_red", 0.6, flat=2)
    # The clip, sprung on its roll
    put(standing_box((0.074, 0.030, 0.006), 0.002).at(0, 0.095, 0.004), "steel_bare", 1.0)
    put(cylinder(0.006, 0.060, 10).turned(90, "Y").at(-0.030, 0.105, 0.010), "steel_bare", 1.0)
    put(tube(curve([(-0.02, 0.108, 0.012), (-0.017, 0.124, 0.017), (0.017, 0.124, 0.017), (0.02, 0.108, 0.012)], 4), 0.002, 6), "steel_bare", 0.8)


def _sheet(width, depth):
    """One upward face."""
    solid = box((width, depth, 0.0002))
    return type(solid)(solid.vertices, [f for f in solid.faces if all(solid.vertices[i].z > 0 for i in f)])


def _pen(put):
    barrel = [(0, 0), (0.0012, 0.001), (0.0038, 0.014), (0.0042, 0.020), (0.0042, 0.120), (0.0030, 0.124), (0.0030, 0.132), (0, 0.133)]
    turn = 63
    put(lathe(barrel, 10).turned(90, "Y").turned(turn).at(0.020, -0.092, 0.0088), "powder_black", 1.0)
    put(box((0.040, 0.0022, 0.0014)).at(0.105, 0, 0.0048).turned(turn).at(0.020, -0.092, 0.0088), "steel_bare", 0.8)


def _tape(builder, top):
    """A roll of cloth tape, its end stuck down on itself."""
    x, y = TAPE_AT
    roll = lathe([(0.026, 0), (0.042, 0), (0.0425, 0.001), (0.0425, 0.023), (0.042, 0.024), (0.026, 0.024)], 28, is_closed=True)
    core = lathe([(0.0245, 0.0005), (0.0262, 0.0005), (0.0262, 0.0245), (0.0245, 0.0245)], 28, is_closed=True)
    builder.add(roll.at(x, y, top), "steel_dark", 1.2)
    builder.add(core.at(x, y, top), "canvas", 1.0)


def _cable_clips(builder, places, top):
    """Saddles that hold the cables down on the top."""
    for x, y, turn in places:
        band = curve([(-0.009, 0, 0.001), (-0.006, 0, 0.007), (0, 0, 0.0098), (0.006, 0, 0.007), (0.009, 0, 0.001)], 2)
        builder.add(tube(band, 0.0016, 5).turned(turn).at(x, y, top), "steel_bare", 0.6)
        for side in (-1, 1):
            foot = standing_box((0.010, 0.008, 0.0016), 0.0005).at(side * 0.013)
            builder.add(foot.turned(turn).at(x, y, top), "steel_bare", 0.6)


def build(builder, on_top, top):
    matrix = on_top(*CLIPBOARD_AT)

    def put(solid, finish, density, flat=None):
        builder.add(solid.moved(matrix), finish, density, flat=flat)

    _checklist(put)
    _pen(put)
    _tape(builder, top)
    # On the runs of the keyboard's and the mouse's cables, and the button's
    clips = (
        (0.050, 0.122, 20), (0.018, 0.362, 4), (0.360, 0.138, 8),
        (0.360, 0.358, 12), (-0.700, 0.120, 42), (-0.722, 0.358, -4),
    )
    _cable_clips(builder, clips, top)
