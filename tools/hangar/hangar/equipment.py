"""What rolls up to the jet: tool carts, stairs, the ground power unit."""

import math

from .fittings import disc, gauge, handle, latch, louvres, pad, spot, together
from .solid import beam, box, cylinder, lathe, prism, rod, standing_box, tube

_DRAWERS = (0.20, 0.17, 0.12, 0.09, 0.09, 0.07)


def wheel(radius, width, x, y, z=None):
    profile = [(radius * 0.55, 0), (radius * 0.92, 0), (radius, width * 0.2),
               (radius, width * 0.8), (radius * 0.92, width), (radius * 0.55, width)]
    return lathe(profile, 14, is_closed=True).turned(90, "Y").at(x - width / 2, y, z or radius)


def _hub(radius, width, x, y, z=None):
    """The rim in a tyre, dished, and its nut."""
    rim = lathe([(0, 0.15 * width), (radius * 0.24, 0.3 * width), (radius * 0.56, 0.12 * width),
                 (radius * 0.56, 0.88 * width), (0, 0.72 * width)], 10)
    return rim.turned(90, "Y").at(x - width / 2, y, z or radius)


def _caster(place, radius, width, x, y, top):
    """A wheel in its fork under a plate."""
    place.add(wheel(radius, width, x, y), "rubber", 0.6)
    fork = [box((0.005, radius * 1.1, top - radius * 0.7)).at(x + side * (width / 2 + 0.006), y, (top + radius * 0.7) / 2)
            for side in (-1, 1)]
    plate = box((width + 0.06, radius * 1.7, 0.008)).at(x, y, top - 0.004)
    axle = rod((x - width / 2 - 0.014, y, radius), (x + width / 2 + 0.014, y, radius), 0.009, 6)
    place.add(together((*fork, plate, axle, _hub(radius, width, x, y))), "steel_bare", 0.4)


def _spanner(length):
    """Flat, from its open jaw to its ring, lying on z = 0."""
    r = length * 0.085
    jaw = [(-r * 0.4, r * 1.5), (-r * 1.3, r), (-r * 1.2, -r * 0.4), (-r * 0.45, -r * 1.2)]
    shank = length - 2 * r
    ring = [(r * math.cos(a), -shank + r * math.sin(a)) for a in (math.radians(d) for d in (150, 210, 270, 330, 390))]
    back = [(r * 0.45, -r * 1.2), (r * 1.2, -r * 0.4), (r * 1.3, r), (r * 0.4, r * 1.5), (r * 0.35, r * 0.2), (-r * 0.35, r * 0.2)]
    neck = -shank + r * 1.3
    return prism([*jaw, (-r * 0.42, neck), *ring, (r * 0.42, neck), *back], 0.006)


def _driver(length, radius=0.013):
    """A screwdriver's handle and its blade, lying along x."""
    grip = lathe([(0, 0), (radius, 0.004), (radius, length * 0.32), (radius * 0.6, length * 0.42), (0, length * 0.42)], 6)
    blade = cylinder(radius * 0.25, length * 0.6, 5).at(z=length * 0.4)
    return tuple(part.turned(90, "Y").at(z=radius) for part in (grip, blade))


def _tools_on(place, top):
    """Laid out on a cart's mat as they were put down."""
    spanners = [_spanner(0.26 - 0.03 * i).turned(8 - 3 * i).at(-0.33 + 0.055 * i, 0.10, top) for i in range(5)]
    place.add(together(spanners), "steel_bare", 0.5)
    grips, blades = zip(*(
        [part.turned(12 * i - 8).at(-0.02, -0.17 + 0.05 * i, top) for part in _driver(0.24 - 0.02 * i)] for i in range(3)
    ))
    place.add(together(grips), "guard_red", 0.5)
    place.add(together(blades), "steel_bare", 0.4)
    rail = standing_box((0.30, 0.045, 0.018), 0.003).at(0.26, 0.17, top)
    place.add(rail, "steel_dark", 0.5)
    place.add(together(
        cylinder(0.010 + 0.0011 * i, 0.028 + 0.001 * i, 8, 0.002).at(0.13 + 0.036 * i, 0.17, top + 0.018) for i in range(8)
    ), "aluminium", 0.4)
    tray = [box((0.24, 0.006, 0.05)).at(0.28, y, top + 0.025) for y in (-0.17, 0.02)]
    tray += [box((0.006, 0.19, 0.05)).at(x, -0.075, top + 0.025) for x in (0.16, 0.40)]
    place.add(together(tray), "steel_dark", 0.5)
    place.add(together(
        cylinder(0.012, 0.009, 6).turned(37 * i).at(0.20 + 0.035 * (i % 5), -0.13 + 0.038 * (i // 5), top) for i in range(8)
    ), "steel_bare", 0.3)
    # A torque wrench, along the front edge
    place.add(rod((-0.42, -0.215, top + 0.013), (-0.02, -0.215, top + 0.013), 0.009, 6), "steel_bare", 0.5)
    place.add(rod((-0.43, -0.215, top + 0.013), (-0.30, -0.215, top + 0.013), 0.014, 8), "rubber", 0.5)
    place.add(cylinder(0.022, 0.032, 10, 0.004).at(0.0, -0.215, top), "steel_bare", 0.5)


def _open_drawer(place, level, height, out):
    """A drawer pulled out by so much, with what lies in it."""
    middle = -0.258 - out / 2
    sides = [box((0.006, out, height * 0.8)).at(x, middle, level + height / 2) for x in (-0.40, 0.40)]
    floor = box((0.80, out, 0.004)).at(0, middle, level + height * 0.12)
    place.add(together((*sides, floor)), "steel_dark", 0.6)
    pieces = [_spanner(0.20 - 0.012 * i).at(-0.34 + 0.05 * i, -0.30, level + height * 0.16) for i in range(7)]
    place.add(together(pieces), "steel_bare", 0.4)
    place.add(together(
        cylinder(0.014 + 0.001 * i, 0.03, 8).at(0.08 + 0.045 * i, -0.36, level + height * 0.14) for i in range(6)
    ), "aluminium", 0.4)


def tool_cart(place, open_drawer=None, height=1.02):
    place.add(standing_box((0.96, 0.52, height - 0.16), 0.015).at(z=0.16), "cart_red")
    pulls, frames, cards = [], [], []
    level = 0.22
    for index, drawer in enumerate(_DRAWERS):
        out = 0.24 if index == open_drawer else 0.0
        middle, face = level + drawer / 2, -0.278 - out
        place.add(box((0.86, 0.02, drawer - 0.012), 0.005).at(0, -0.268 - out, middle), "cart_red")
        high = level + drawer - 0.022
        pulls.append(pad(0.80, 0.020, 0.016, 0.006).at(0, face, high))
        frames.append(pad(0.12, 0.026, 0.003, 0.002).at(-0.32, face, middle - 0.012))
        cards.append(spot(0.105, 0.016, 0.0045).at(-0.32, face, middle - 0.012))
        if out:
            _open_drawer(place, level, drawer, out)
        level += drawer
    place.face(pulls, "aluminium")
    place.face(frames, "steel_dark", 0.3)
    place.face(cards, "label", 0.3)
    place.face([disc(0.011, 0.006).at(0.38, -0.26, 0.985), pad(0.03, 0.03, 0.003).at(0.38, -0.26, 0.985)], "steel_bare")
    place.add(standing_box((0.98, 0.54, 0.025), 0.006).at(z=height), "rubber")
    # Rubber on the corners, where it meets a jet
    for x in (-0.48, 0.48):
        for y in (-0.26, 0.26):
            place.add(standing_box((0.035, 0.035, 0.10), 0.008).at(x, y, 0.17), "rubber", 0.3)
    for x in (-0.40, 0.40):
        for y in (-0.18, 0.18):
            _caster(place, 0.065, 0.035, x, y, 0.16)
    place.add(tube([(0.47, -0.2, 0.86), (0.53, -0.2, 0.88), (0.545, -0.18, 0.89), (0.545, 0.18, 0.89),
                    (0.53, 0.2, 0.88), (0.47, 0.2, 0.86)], 0.013, 6), "steel_bare", 0.5)
    place.placard(0, -0.262, 0.62, ("TOOL CONTROL", "COUNT IN  COUNT OUT"), 0.018, turn=-90 + 180)
    _tools_on(place, height + 0.025)


def access_stand(place, steps=8, rise=0.24, going=0.23, width=0.82):
    """Rolling stairs up to a platform with rails."""
    top = steps * rise
    end = steps * going
    ridges, noses = [], []
    for index in range(steps):
        y, level = index * going, (index + 1) * rise
        place.add(box((width, going + 0.03, 0.035), 0.006).at(0, y, level), "aluminium", 0.6)
        ridges += [box((width - 0.08, 0.012, 0.006)).at(0, y - 0.05 + 0.045 * i, level + 0.019) for i in range(4)]
        noses.append(pad(width - 0.02, 0.028, 0.004, 0.002).at(0, y - going / 2 - 0.015, level))
    place.add(together(ridges), "steel_dark", 0.3)
    place.face(noses, "yellow", 0.4)
    place.add(box((width, 1.1, 0.05), 0.008).at(0, end + 0.42, top), "aluminium", 0.6)
    place.add(together(
        box((width - 0.1, 0.014, 0.006)).at(0, end - 0.05 + 0.095 * i, top + 0.027) for i in range(11)
    ), "steel_dark", 0.4)
    for x in (-width / 2, width / 2):
        _stand_side(place, x, end, top, rise)
    foot = end + 0.92
    place.add(rod((-width / 2, foot, top + 1.05), (width / 2, foot, top + 1.05), 0.018, 6), "yellow", 0.4)
    place.add(rod((-width / 2, foot, top + 0.55), (width / 2, foot, top + 0.55), 0.018, 6), "yellow", 0.4)
    place.add(beam((-width / 2, foot, 0.12), (width / 2, foot, top - 0.1), 0.03), "steel_dark", 0.4)
    place.add(beam((width / 2, foot, 0.12), (-width / 2, foot, top - 0.1), 0.03), "steel_dark", 0.4)
    # What touches the skin of a jet is soft
    place.add(rod((-width / 2 - 0.03, end + 0.99, top), (width / 2 + 0.03, end + 0.99, top), 0.045, 8), "rubber", 0.5)
    place.placard(0, -0.17, 0.52 * rise + 0.06, ("MAX 2 PERSONS  250 KG",), 0.026)


def _stand_side(place, x, end, top, rise):
    place.add(beam((x, -0.16, 0.05), (x, end - 0.1, top - 0.03), 0.05, 0.10), "yellow", 0.6)
    place.add(beam((x, -0.16, 0.08), (x, end + 0.95, 0.08), 0.06), "steel_dark", 0.5)
    for y in (end - 0.08, end + 0.92):
        place.add(beam((x, y, 0.05), (x, y, top + 1.05), 0.045), "yellow", 0.5)
    for level in (top + 0.55, top + 1.05):
        place.add(rod((x, end - 0.1, level), (x, end + 0.94, level), 0.018, 6), "yellow", 0.5)
    place.add(rod((x, 0, rise + 0.9), (x, end - 0.08, top + 1.02), 0.018, 6), "yellow", 0.5)
    place.add(rod((x, 0, rise + 0.45), (x, end - 0.08, top + 0.55), 0.014, 6), "yellow", 0.4)
    place.add(rod((x, 0, rise), (x, 0, rise + 0.9), 0.018, 6), "yellow", 0.4)
    place.add(rod((x, end / 2, top / 2), (x, end / 2, top / 2 + 1.0), 0.016, 6), "yellow", 0.4)
    # A board that keeps a dropped tool on the platform
    place.add(box((0.008, 0.98, 0.10)).at(x, end + 0.42, top + 0.075), "yellow", 0.4)
    place.add(beam((x, end - 0.08, 0.12), (x, end + 0.90, top - 0.08), 0.035), "steel_dark", 0.4)
    place.add(beam((x, end / 2, 0.10), (x, end - 0.08, top * 0.62), 0.035), "steel_dark", 0.4)
    for y in (0.0, end + 0.8):
        place.add(wheel(0.08, 0.04, x, y), "rubber", 0.5)
        place.add(_hub(0.08, 0.04, x, y), "steel_bare", 0.4)
    # The jacks that take it off its wheels
    out = x * 1.14
    for y in (0.22, end + 0.55):
        place.add(rod((out, y, 0.02), (out, y, 0.34), 0.012, 6), "steel_bare", 0.4)
        place.add(cylinder(0.045, 0.015, 8).at(out, y), "steel_dark", 0.4)
        place.add(box((abs(out - x) + 0.03, 0.05, 0.05)).at((x + out) / 2, y, 0.09), "steel_dark", 0.3)
        place.add(rod((out - 0.05, y, 0.34), (out + 0.05, y, 0.34), 0.008, 5), "steel_bare", 0.3)


def power_unit(place):
    """The ground power unit: a louvred box on wheels with its cable on hooks."""
    place.add(standing_box((2.1, 1.1, 0.95), 0.05).at(z=0.34), "steel_dark")
    place.add(standing_box((1.7, 0.9, 0.10), 0.03).at(z=1.29), "steel_dark")
    _unit_front(place)
    _unit_flanks(place)
    place.add(rod((0.75, 0.2, 1.38), (0.75, 0.2, 1.72), 0.05, 10), "steel_dark", 0.6)
    place.add(cylinder(0.075, 0.18, 12, 0.01).at(0.75, 0.2, 1.44), "steel_bare", 0.5)
    place.add(cylinder(0.062, 0.01, 10).turned(35, "X").at(0.75, 0.25, 1.75), "steel_dark", 0.4)
    # Lifting eyes on the roof, and its filler
    for x in (-0.7, 0.55):
        ring = [(x + 0.035 * math.cos(a), 0, 1.425 + 0.04 * math.sin(a)) for a in (i * math.pi / 5 for i in range(11))]
        place.add(tube(ring, 0.009, 5, has_caps=False), "steel_bare", 0.4)
    place.add(cylinder(0.055, 0.035, 12, 0.006).at(-0.3, -0.25, 1.39), "guard_red", 0.5)
    for x in (-0.72, 0.72):
        for y in (-0.46, 0.46):
            place.add(wheel(0.21, 0.13, x, y), "rubber", 0.7)
            place.add(_hub(0.21, 0.13, x, y), "steel_bare", 0.5)
        place.add(rod((x, -0.46, 0.21), (x, 0.46, 0.21), 0.025, 6), "steel_dark", 0.4)
        place.add(box((0.06, 0.62, 0.05), 0.005).at(x, 0, 0.31), "steel_dark", 0.4)
    # The tow bar, its eye and its safety chain's hook
    place.add(rod((-1.05, 0.3, 0.36), (-1.7, 0, 0.19), 0.022, 6), "yellow", 0.5)
    place.add(rod((-1.05, -0.3, 0.36), (-1.7, 0, 0.19), 0.022, 6), "yellow", 0.5)
    place.add(rod((-1.66, 0, 0.20), (-2.0, 0, 0.12), 0.028, 8), "yellow", 0.6)
    eye = [(-2.05 + 0.05 * math.cos(a), 0.05 * math.sin(a), 0.115) for a in (i * math.pi / 5 for i in range(11))]
    place.add(tube(eye, 0.014, 6, has_caps=False), "steel_bare", 0.4)


def _unit_front(place):
    face = -0.55
    place.face(pad(0.80, 0.70, 0.016, 0.008).at(0.48, face, 0.80), "powder_black")
    place.face(louvres(0.72, 0.62, 10).at(0.48, face - 0.022, 0.80), "steel_dark")
    place.fastened(0.48, face - 0.016, 0.80, (0.80, 0.70))
    place.face(pad(0.66, 0.46, 0.022, 0.008).at(-0.50, face, 0.94), "powder_black")
    place.fastened(-0.50, face - 0.022, 0.94, (0.66, 0.46))
    rims, needles, glasses, knobs, marks = [], [], [], [], []
    for index in range(4):
        x = -0.71 + index * 0.14
        rim, needle = gauge(0.046)
        rims.append(rim.at(x, face - 0.022, 1.06))
        needles.append(needle.at(x, face - 0.022, 1.06))
        glasses.append(disc(0.044, 0.009, 14).at(x, face - 0.022, 1.06))
        knobs.append((disc(0.021, 0.022, 10) + pad(0.008, 0.034, 0.030, 0.002)).at(x, face - 0.022, 0.93))
        marks.append(spot(0.06, 0.012).at(x, face - 0.022, 0.975))
    place.face(rims, "steel_bare")
    place.face(glasses, "glass_black")
    place.face(needles, "label")
    place.face(knobs, "aluminium")
    place.face(marks, "label", 0.3)
    breakers = [pad(0.034, 0.06, 0.012).at(-0.74 + 0.05 * i, face - 0.022, 0.79) for i in range(6)]
    toggles = [pad(0.012, 0.022, 0.026, 0.002).at(-0.74 + 0.05 * i, face - 0.022, 0.80) for i in range(6)]
    place.face(breakers, "steel_dark")
    place.face(toggles, "label", 0.3)
    place.face(disc(0.032, 0.020, 12).at(-0.30, face - 0.022, 0.79), "yellow")
    place.face(disc(0.022, 0.040, 12).at(-0.30, face - 0.022, 0.79), "guard_red")
    # Where the jet's cables plug in, and the drain below
    for x, finish in ((-0.72, "steel_bare"), (-0.54, "guard_red"), (-0.36, "steel_bare")):
        place.face([disc(0.055, 0.010, 14).at(x, face, 0.56), disc(0.042, 0.045, 14).at(x, face, 0.56)], finish)
    place.placard(-0.54, face, 0.655, ("115 V  400 HZ     28 V DC",), 0.020)
    place.placard(0.48, face, 1.205, ("GROUND POWER 02",), 0.034)


def _unit_flanks(place):
    """Doors on its ends and its back, with the cable on hooks at the front."""
    for turn, reach in ((90, 1.05), (-90, 1.05)):
        place.face(pad(0.82, 0.74, 0.014, 0.008).at(0, -reach, 0.82), "steel_dark", turn=turn)
        place.face([latch().at(x, -reach - 0.014, 0.82) for x in (-0.34, 0.34)], "steel_bare", turn=turn)
        place.face(louvres(0.5, 0.22, 5).at(0, -reach - 0.02, 0.62), "powder_black", turn=turn)
        place.face(handle(0.16).at(0, -reach - 0.014, 1.02), "steel_bare", turn=turn)
    for x in (-0.5, 0.5):
        place.face(pad(0.88, 0.78, 0.014, 0.008).at(x, -0.55, 0.82), "steel_dark", turn=180)
        place.face([latch().at(x + side * 0.36, -0.564, z) for side in (-1, 1) for z in (0.6, 1.0)], "steel_bare", turn=180)
    place.placard(0.5, -0.564, 1.05, ("HOT EXHAUST", "KEEP CLEAR 3 M"), 0.03, turn=180, ground="yellow", ink="label")
    coil = [(-0.95 + 0.16 * math.cos(a), -0.62 - 0.012 * a, 0.72 + 0.24 * math.sin(a)) for a in (i * math.pi / 6 for i in range(29))]
    place.add(tube(coil, 0.022, 6), "rubber", 0.5)
    place.add(tube([(-0.95, -0.55, 0.93), (-0.95, -0.84, 0.92), (-0.95, -0.86, 1.0)], 0.014, 6), "steel_bare", 0.4)
