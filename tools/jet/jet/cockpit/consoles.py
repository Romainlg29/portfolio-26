"""The panels on both consoles and on the pod, and the pads beside them."""

from . import layout
from .cushion import Cushion
from .fittings import screws
from .solids import basis, box
from .switches import add_panel


def add(part, parent, detail):
    left, right = -0.352, 0.352
    # Left: starting, data entry, power, and the emergency row by the screen
    for name, x, y in (
        ("engine_start", left, 3.793),
        ("data_entry", -0.300, 3.677),
        ("flight", -0.4015, 3.677),
        ("power", -0.281, 4.014),
        ("lights", -0.379, 4.124),
        ("stick_base", right, 4.099),
        ("environment", right, 3.957),
        ("oxygen", right, 3.552),
    ):
        add_panel(part, parent, name, layout.console_matrix(x, y), detail)
    middle = layout.RISE_LENGTH / 2 + 0.002
    add_panel(part, parent, "emergency", layout.rise_matrix(-0.320, middle), detail)
    add_panel(part, parent, "gear", layout.rise_matrix(-0.4145, middle), detail)
    add_panel(part, parent, "arming", layout.rise_matrix(0.346, middle), detail)
    add_panel(part, parent, "display_pod", layout.pod_matrix(), detail)
    if not detail.is_far:
        for side, name in ((-1, "display_knob"), (1, "volume_knob")):
            add_panel(part, parent, name, layout.pod_knob_matrix(side), detail)
    _arm_pad(part, (left, 3.520), (0.150, 0.180), detail)
    _arm_pad(part, (right + 0.004, 3.755), (0.150, 0.250), detail)
    _blank_panel(part, right, 3.455, detail)


def _arm_pad(part, middle, size, detail):
    """A stitched cushion for a forearm, dished along its middle."""
    spot = layout.console_matrix(*middle)
    pad = Cushion(spot, *size, 0.034, dish=0.005, seams=(-0.74, 0.74), seam_depth=0.0035)
    part.add(pad.solid(detail, 13, 19), "Seat_Fabric")
    pad.stitch(part, detail)
    base = box((size[0] + 0.012, size[1] + 0.012, 0.008), (0, 0, 0.004), 0.003, detail.fine_bevel)
    part.add(base.at(spot), "Cockpit_MetalDark")


def _blank_panel(part, x, y, detail):
    """A cover plate with quarter-turn fasteners behind the regulator."""
    plate = box((0.196, 0.064, 0.0045), (x, y, layout.CONSOLE_Z + 0.002), 0.0015, detail.fine_bevel)
    part.add(plate, "Cockpit_Grey")
    frame = basis((x, y, layout.CONSOLE_Z + 0.004), (1, 0, 0), (0, 1, 0))
    screws(
        part,
        frame,
        [(a, b) for a in (-0.09, -0.03, 0.09) for b in (-0.024, 0.024)],
        detail,
        0.0034,
        "Metal_Steel",
    )
