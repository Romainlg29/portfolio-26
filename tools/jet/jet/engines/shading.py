"""How dark each part of the engines lies, baked into its vertex colours: a
real-time renderer casts no light's shadow down a pipe."""

import re

import numpy as np

from ..cockpit import occlusion
from . import numbers as eng

PARTS = re.compile(r"^(NOZ_|ENG_|AIRFRAME_(Duct|NozzleSeal|NozzleTrough)_)")
SAMPLES = (64, 48, 32)
# Long enough that a pipe's end stays dark however far from its wall one looks
REACH_METERS = 2.5
DARKEST = 0.015
# A blade's end that pokes through its wall sees daylight: not inside a tailpipe
INSIDE = re.compile(r"^NOZ_(Face|FlameHolder)_")
BRIGHTEST_INSIDE = 0.2
# How steeply the duct darkens, as a power of what its walls see
DUCT_FALL = 1.1


def shade(root, detail):
    nodes = [node for node in root.children_recursive if node.type == "MESH" and PARTS.match(node.name)]
    shades = {}
    for node, seen in zip(nodes, occlusion.sky_seen(nodes, SAMPLES[detail], REACH_METERS)):
        if node.name.startswith("AIRFRAME_Duct"):
            seen = _from_the_lip(node.data, seen)
        elif INSIDE.match(node.name):
            seen = np.minimum(seen, BRIGHTEST_INSIDE)
        shades.setdefault(node.data, []).append(seen)
    for data, each in shades.items():
        # Petals share their meshes, and stand alike round the axis
        occlusion.paint(data, np.maximum(np.mean(each, axis=0), DARKEST))


def _from_the_lip(data, seen):
    """The duct's shade as a share of what its joint with the lip sees: there it
    is as bright as the skin it carries on."""
    y = np.array([vertex.co.y for vertex in data.vertices])
    depth = (y.max() - y) / (y.max() - eng.FAN_Y)
    order = np.argsort(depth)
    # The mean round each section: the wall's own corners are not dirt
    sections = np.array_split(order, max(len(order) // 60, 6))
    at = [depth[each].mean() for each in sections]
    mean = [seen[each].mean() for each in sections]
    level = np.interp(depth, at, np.minimum.accumulate(mean))
    return np.clip(level / mean[0], 0, 1) ** DUCT_FALL
