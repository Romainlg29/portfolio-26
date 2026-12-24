"""What the weapon bay takes: two missiles and a small bomb."""

import numpy as np

from ..gear import kit, parts
from .pieces import LUG_DROP, PAINT, band, body, fins, hung, lugs, ogive, screws, seam


def long_range(level):
    """A long, slender missile with strakes amidships and clipped tail fins."""
    r, nose, tail = 0.089, 1.42, -1.42
    count = 16 if level.fine else 8
    made = [
        body([(tail, 0.050), (tail, 0.078), (tail + 0.05, 0.086), (tail + 0.13, r), (0.93, r)], level),
        body([(0.93, r)] + ogive(0.935, nose, r, 0.004, count) + [(nose + 0.003, 0)], level, "Missile_Grey").tinted((1.35, 1.33, 1.28)),
        body([(tail + 0.001, 0.051), (tail + 0.05, 0.030), (tail + 0.055, 0.0)], level, "Metal_Soot"),
    ]
    if level.fine:
        made.append(body([(nose - 0.02, 0.011), (nose + 0.004, 0.004), (nose + 0.012, 0)], level, "Metal_Steel", 16))
        made.append(body([(tail - 0.004, 0.049), (tail - 0.004, 0.070), (tail + 0.004, 0.078)], level, "Metal_Titanium"))
    made += [seam(y, r, level) for y in (0.93, 0.62, 0.30, -0.52, -1.10)]
    made += [screws(y, r, 10, level) for y in (0.905, 0.605, -0.545, -1.075)]
    made += [band(0.70, 0.030, r, kit.AMBER, level), band(-0.42, 0.030, r, (0.45, 0.22, 0.08), level)]
    strake = [(r - 0.004, 0.34), (0.128, 0.05), (0.128, -0.36), (r - 0.004, -0.40)]
    made += fins(strake, (45, 135, 225, 315), level, 0.007)
    fin = [(r - 0.006, -1.09), (0.162, -1.24), (0.162, -1.355), (r - 0.006, -1.375)]
    made += fins(fin, (45, 135, 225, 315), level, 0.011, foot=(r, -1.37, -1.10))
    # Cable ducts along both flanks
    for side in (-1, 1):
        rings = [[(side * (r - 0.004 + 0.012 * k * a), y, 0.016 * b) for a, b in ((0, -1), (1, -0.7), (1, 0.7), (0, 1))]
                 for y, k in ((0.56, 0.1), (0.50, 1), (-1.00, 1), (-1.06, 0.1))]
        made.append(kit.loft(rings, PAINT))
    if level.fine:
        for y in (0.79, 0.12, -0.80):
            made.append(kit.box((0.05, 0.075, 0.0012), "Gear_White", 0).tinted((0.75, 0.75, 0.72)).at(
                kit.along((r * 0.72, y, r * 0.70), (0.72, 0, 0.70), (0, 1, 0))))
        for angle in np.radians((0, 90, 180, 270)):
            way = np.array((np.cos(angle), 0, np.sin(angle)))
            made.append(kit.lathe([(-0.002, 0.012), (0.0015, 0.011), (0.0015, 0)], "Missile_Seeker", 12).at(kit.along(way * r + (0, 0.78, 0), way)))
    made += [each.moved(z=r + LUG_DROP) for each in lugs(level, r)]
    return hung(made, r), {"length_m": 2.85, "diameter_m": 0.178}


def short_range(level):
    """A heat seeker: a glass eye, small forward fins and swept tail fins."""
    r, nose, tail = 0.066, 1.12, -1.13
    dome = [(1.03 + 0.09 * np.sin(a), 0.047 * np.cos(a)) for a in np.linspace(0, np.pi / 2, 8 if level.fine else 4)]
    dome[-1] = (nose, 0.0)
    made = [
        body([(tail, 0.040), (tail, 0.060), (tail + 0.04, r), (0.80, r), (0.90, 0.062), (1.02, 0.051), (1.032, 0.049), (1.032, 0.046)], level),
        body(dome, level, "Missile_Seeker", 32),
        body([(tail + 0.001, 0.041), (tail + 0.05, 0.022), (tail + 0.05, 0.0)], level, "Metal_Soot"),
    ]
    if level.fine:
        made.append(body([(1.018, 0.0515), (1.022, 0.0535), (1.034, 0.0525), (1.036, 0.047)], level, "Metal_Steel", 32))
    made += [seam(y, r, level) for y in (0.78, 0.46, -0.05, -0.86)]
    made += [screws(y, r, 8, level) for y in (0.755, 0.435, -0.075, -0.835)]
    made += [band(0.36, 0.026, r, kit.AMBER, level), band(-0.16, 0.026, r, (0.45, 0.22, 0.08), level)]
    forward = [(r - 0.012, 0.92), (0.118, 0.80), (0.118, 0.765), (r - 0.008, 0.785)]
    made += fins(forward, (45, 135, 225, 315), level, 0.007, foot=(0.060, 0.79, 0.90))
    fin = [(r - 0.005, -0.74), (0.156, -0.95), (0.156, -1.06), (r - 0.005, -1.10)]
    made += fins(fin, (45, 135, 225, 315), level, 0.009, foot=(r, -1.09, -0.76))
    if level.fair:
        # Thrust vanes in the jet's edge
        made += fins([(0.022, -1.125), (0.050, -1.125), (0.050, -1.165), (0.026, -1.160)], (0, 90, 180, 270), level, 0.006, "Metal_Titanium")
    if level.fine:
        for side in (-1, 1):
            rings = [[(side * (r - 0.003 + 0.009 * k * a), y, 0.012 * b) for a, b in ((0, -1), (1, -0.7), (1, 0.7), (0, 1))]
                     for y, k in ((0.42, 0.1), (0.38, 1), (-0.80, 1), (-0.84, 0.1))]
            made.append(kit.loft(rings, PAINT))
        made.append(kit.box((0.04, 0.06, 0.0012), "Gear_White", 0).tinted((0.75, 0.75, 0.72)).at(
            kit.along((r * 0.72, 0.56, r * 0.70), (0.72, 0, 0.70), (0, 1, 0))))
    made += [each.moved(z=r + LUG_DROP) for each in lugs(level, r)]
    return hung(made, r), {"length_m": 2.29, "diameter_m": 0.132}


def bomb(level):
    """A small glide bomb: a slab-sided body, wings folded along its belly."""
    half, top = 0.082, 0.086
    square = kit.rounded([(-half, -half), (half, -half), (half, half), (-half, half)], 0.030, 4 if level.fine else 2, closed=True)
    stations = [(-0.66, 0.62), (-0.60, 0.80), (-0.48, 1.0), (0.42, 1.0), (0.52, 0.965), (0.60, 0.86), (0.66, 0.66)]
    rings = [np.column_stack([square[:, 0] * k, np.full(len(square), y), square[:, 1] * k]) for y, k in stations]
    made = [
        kit.loft(rings, PAINT, crease_degrees=35),
        body([(0.65, 0.052), (0.672, 0.050), (0.735, 0.030), (0.78, 0.010), (0.785, 0)], level, "Metal_Steel", 28),
        body([(-0.74, 0), (-0.74, 0.040), (-0.66, 0.050)], level, "Metal_Dark", 24),
    ]
    for y in (0.30, -0.10, -0.46):
        if level.fine:
            ring = kit.inset(kit._wound(square, True), -0.0006)
            made.append(kit.loft([np.column_stack([ring[:, 0], np.full(len(ring), y + d), ring[:, 1]]) for d in (-0.0018, 0.0018)], "Metal_Dark", (False, False)))
    band = kit.inset(kit._wound(square, True), -0.0005)
    made.append(kit.loft([np.column_stack([band[:, 0], np.full(len(band), y), band[:, 1]]) for y in (0.345, 0.372)], "Gear_White", (False, False)).tinted(kit.AMBER))
    # Folded wings under the belly, and the pivot they swing on
    for side in (-1, 1):
        wing = kit.rounded([(-0.058, -0.50), (-0.004, -0.50), (-0.004, 0.24), (-0.040, 0.24), (-0.058, 0.16)], 0.010, 2, closed=True)
        plank = kit.prism(np.array(wing) * (-side, 1), 0.010, PAINT, bevel=0.0035 if level.fair else 0)
        made.append(plank.moved(0, 0, -half - 0.010))
    made.append(kit.lathe([(-0.004, 0.030), (0.014, 0.028), (0.016, 0.018), (0.016, 0)], "Metal_Steel", level.round(20)).at(
        kit.along((0, 0.19, -half - 0.008), (0, 0, -1))))
    fin = [(0.030, -0.56), (0.155, -0.665), (0.155, -0.725), (0.030, -0.730)]
    made += fins(fin, (45, 135, 225, 315), level, 0.008, foot=(0.058, -0.72, -0.60))
    if level.fine:
        for y in (0.44, -0.30):
            for side in (-1, 1):
                made.append(parts.bolt((side * half, y, 0.03), (side, 0, 0), 0.006, washer=False))
                made.append(parts.bolt((side * half, y, -0.03), (side, 0, 0), 0.006, washer=False))
        made.append(kit.box((0.09, 0.04, 0.0012), "Gear_White", 0).tinted((0.75, 0.75, 0.72)).at(kit.along((half, 0.10, 0.01), (1, 0, 0), (0, 1, 0))))
        made.append(kit.box((0.09, 0.04, 0.0012), "Gear_White", 0).tinted((0.75, 0.75, 0.72)).at(kit.along((-half, 0.10, 0.01), (-1, 0, 0), (0, 1, 0))))
    made += [each.moved(z=top + LUG_DROP) for each in lugs(level, top)]
    return hung(made, top), {"length_m": 1.53, "diameter_m": 0.164}
