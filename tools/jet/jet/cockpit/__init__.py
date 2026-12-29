"""Everything inside the canopy. `build(root, detail)` makes it."""

from .. import rig
from . import bow, consoles, dashboard, furnishings, grips, layout, seat, tub
from .detail import Detail
from .part import Part, shade


def build(root, detail=0):
    """Make the cockpit under a node, at a level of detail from 0 to 2."""
    detail = Detail(min(detail, 2))
    # What a build that failed left behind is gone with its scene
    Part.finished = []
    Part.is_merged = not detail.is_hero
    fixed = Part()
    tub.add(fixed, detail)
    tub.add_hoses(fixed, detail)
    dashboard.add(fixed, root, detail)
    consoles.add(fixed, root, detail)
    furnishings.add(fixed, detail)
    grips.add(fixed, root, detail)
    # The seat never leaves the tub: one mesh, but where it is looked at closely
    chair = Part() if detail.is_hero else fixed
    seat.add(chair, root, detail)
    fixed.finish("CKPT_Tub_C", root)
    if detail.is_hero:
        chair.finish("CKPT_Seat_C", root)
    dashboard.make_screens(root, detail)
    bow.add(root, detail)
    _anchors(root)
    shade(samples=detail.pick(48, 32, 32))


def _anchors(root):
    """Where a headset's eyes and hands go."""
    rig.empty(
        "VR_Eye_C",
        root,
        layout.EYE,
        {
            "vr_anchor": "seated_eye",
            "seated": True,
            "ipd_default_m": 0.063,
            "forward": [0, 1, 0],
            "up": [0, 0, 1],
            "head_box_m": [0.3, 0.3, 0.25],
            "near_clip_m": 0.02,
            "note": "place the XR origin so the HMD eye centre lands here",
        },
    )
    for side, name, hand in ((-1, "L", "left"), (1, "R", "right")):
        rig.empty(
            f"VR_Hand_Rest_{name}",
            root,
            (side * 0.356, 3.780, 0.460),
            {"vr_anchor": "hand_rest", "hand": hand},
        )
