"""What stands along the walls: cabinets, shelves, crates, bottles, extinguishers."""

import math

from .equipment import wheel
from .fittings import disc, handle, hinge, latch, letters, louvres, pad, spot, together, valve
from .solid import beam, box, curve, cylinder, lathe, prism, rod, standing_box, tube


def cabinet(place, title="AVIONICS", number=1, height=2.0):
    place.add(standing_box((0.9, 0.45, height), 0.012), "steel_dark", 0.7)
    face = -0.242
    place.add(standing_box((0.88, 0.42, 0.06)).at(z=-0.03), "powder_black", 0.2)
    for side in (-0.22, 0.22):
        place.add(standing_box((0.42, 0.02, height - 0.1), 0.006).at(side, -0.232, 0.05), "steel_dark", 0.7)
    places = [(side, z) for side in (-0.22, 0.22) for z in (0.20, height - 0.22)]
    place.face([pad(0.30, 0.17, 0.004).at(x, face, z) for x, z in places], "powder_black")
    place.face([louvres(0.27, 0.14, 6).at(x, face - 0.006, z) for x, z in places], "steel_dark")
    place.face([hinge().at(x, face + 0.006, z) for x in (-0.432, 0.432) for z in (0.35, 1.0, 1.65)], "steel_bare", 0.3)
    # A turning handle with its lock, and rods that run to top and bottom
    place.face(pad(0.045, 0.19, 0.010).at(-0.05, face, height * 0.52), "powder_black")
    place.face([pad(0.022, 0.13, 0.034, 0.006).at(-0.05, face, height * 0.51), disc(0.010, 0.014, 8).at(-0.05, face, height * 0.555)], "aluminium")
    place.placard(0.22, face, 1.52, (title, f"BAY {number}"), 0.032)
    place.placard(-0.22, face, 1.52, ("DANGER", "115 V"), 0.028, ground="yellow", ink="label")
    place.face(pad(0.21, 0.297, 0.003, 0.001).at(0.22, face, 1.18), "label")
    lines = [spot(0.16 - 0.05 * (i % 3 == 2), 0.005, 0.0045).at(0.22 - 0.025 * (i % 3 == 2), face, 1.29 - 0.022 * i) for i in range(11)]
    place.face(lines, "powder_black", 0.2)
    # Its cables leave by the roof
    for x in (-0.25, 0.2):
        place.add(tube([(x, 0.05, height - 0.01), (x, 0.05, height + 0.4), (x, 0.12, height + 0.62), (x, 0.28, height + 0.66), (x, 0.70, height + 0.66)], 0.02, 6), "rubber", 0.3)
        place.add(cylinder(0.034, 0.03, 8).at(x, 0.05, height), "steel_bare", 0.3)


def crate(place, words=("ACTUATOR LH", "HANDLE WITH CARE"), width=1.2, depth=0.8, height=0.7):
    base = 0.12
    place.add(standing_box((width, depth, height), 0.02).at(z=base), "canvas", 0.8)
    corners = []
    for x in (-width * 0.38, width * 0.38):
        place.add(standing_box((0.09, depth, base)).at(x), "steel_dark", 0.4)
        place.add(standing_box((0.07, depth + 0.03, height + 0.02), 0.006).at(x, 0, base), "steel_dark", 0.5)
    # The lid's joint, its latches, corners of steel, and rope handles at the ends
    place.add(box((width + 0.012, depth + 0.012, 0.022), 0.004).at(0, 0, base + height * 0.74), "steel_dark", 0.5)
    for x in (-width / 2, width / 2):
        for y in (-depth / 2, depth / 2):
            for z in (base + 0.05, base + height - 0.05):
                corners.append(box((0.10, 0.10, 0.108)).at(x * 0.925, y * 0.885, z))
    place.add(together(corners), "steel_bare", 0.35)
    for turn in (0, 180):
        place.face([latch(0.07).at(x, -depth / 2 - 0.006, base + height * 0.68) for x in (-0.22, 0.22)], "steel_bare", turn=turn)
    for turn in (90, -90):
        place.face(pad(0.22, 0.10, 0.008).at(0, -width / 2, base + height * 0.52), "steel_dark", turn=turn)
        place.face(handle(0.17, 0.05, 0.010).at(0, -width / 2 - 0.006, base + height * 0.52), "rubber", turn=turn)
    place.placard(0, -depth / 2, base + height * 0.32, words, 0.034)
    # Which way is up
    arrow = prism([(-0.012, -0.05), (0.012, -0.05), (0.012, 0.01), (0.035, 0.01), (0, 0.055), (-0.035, 0.01), (-0.012, 0.01)], 0.002).turned(90, "X")
    place.face([arrow.at(x, -depth / 2 - 0.001, base + height * 0.32) for x in (-0.36, 0.36)], "label", 0.3)


def bottle_rack(place, gas="NITROGEN"):
    whites, metal = [], []
    for index in range(4):
        x = -0.42 + index * 0.28
        profile = [(0, 0), (0.105, 0), (0.115, 0.02), (0.115, 1.25), (0.105, 1.31), (0.05, 1.40), (0.03, 1.42),
                   (0.03, 1.5), (0, 1.5)]
        place.add(lathe(profile, 14).at(x), "steel_dark" if index % 2 else "powder_black", 0.6)
        place.add(lathe([(0.1155, 1.20), (0.1165, 1.20), (0.1165, 1.25), (0.1065, 1.312), (0.105, 1.312)], 14).at(x), "label", 0.3)
        metal += [cylinder(0.022, 0.07, 8).at(x, 0, 1.5), rod((x, 0, 1.535), (x, -0.075, 1.535), 0.011, 6)]
        metal.append(valve(0.032).turned(-90, "X").at(x, 0, 1.56))
        whites.append(letters("N2" if gas == "NITROGEN" else "O2", 0.05).at(x, -0.117, 0.86))
    place.add(together(metal), "steel_bare", 0.3)
    place.face(whites, "label", 0.3)
    # Pigtails to a manifold, its regulator and its two gauges
    place.add(rod((-0.52, 0.14, 1.74), (0.60, 0.14, 1.74), 0.016, 8), "steel_bare", 0.5)
    for index in range(4):
        x = -0.42 + index * 0.28
        place.add(tube(curve([(x, -0.075, 1.535), (x + 0.05, -0.10, 1.66), (x + 0.03, 0.03, 1.80), (x, 0.14, 1.74)], 4), 0.008, 5), "rubber", 0.3)
    place.add(lathe([(0, 0), (0.05, 0), (0.05, 0.05), (0.025, 0.09), (0, 0.09)], 10).turned(90, "X").at(0.60, 0.17, 1.74), "aluminium", 0.4)
    place.face([disc(0.038, 0.03, 12).at(x, 0.12, 1.83) for x in (0.54, 0.66)], "steel_bare")
    place.face([disc(0.032, 0.032, 12).at(x, 0.12, 1.83) for x in (0.54, 0.66)], "label")
    for x in (-0.58, 0.70):
        place.add(beam((x, 0.16, 0), (x, 0.16, 1.95), 0.05), "yellow", 0.4)
    for level in (0.35, 1.05, 1.93):
        place.add(box((1.33, 0.03, 0.05), 0.006).at(0.06, 0.15, level), "yellow", 0.5)
        if level > 1.5:
            continue
        chain = [(x, -0.13 - 0.012 * math.cos((x + 0.42) * 2 * math.pi / 0.28), level + 0.02) for x in (-0.56 + 0.14 * i for i in range(9))]
        place.add(tube([(-0.58, 0.14, level), *chain, (0.70, 0.14, level)], 0.008, 4), "steel_bare", 0.3)
    place.placard(0.06, 0.13, 1.93, (f"{gas}  200 BAR",), 0.036)


def extinguisher(place):
    profile = [(0, 0.12), (0.13, 0.12), (0.15, 0.16), (0.15, 0.78), (0.09, 0.90), (0, 0.92)]
    place.add(lathe(profile, 16), "guard_red", 0.7)
    place.add(rod((0, 0.1, 0.2), (0, 0.26, 1.15), 0.014, 6), "steel_bare", 0.4)
    place.add(rod((-0.13, 0.26, 1.15), (0.13, 0.26, 1.15), 0.014, 6), "rubber", 0.4)
    # Its valve, two levers and the gauge between them
    place.add(cylinder(0.035, 0.09, 8).at(z=0.91), "steel_bare", 0.4)
    place.add(together((box((0.022, 0.17, 0.010)).turned(14, "X").at(0, -0.05, 1.03), box((0.022, 0.15, 0.010)).at(0, -0.05, 0.99))), "powder_black", 0.4)
    place.face(disc(0.024, 0.012, 10).at(0, -0.035, 0.945), "label")
    for x in (-0.17, 0.17):
        place.add(wheel(0.12, 0.04, x, 0.1), "rubber", 0.5)
    place.add(rod((-0.2, 0.1, 0.12), (0.2, 0.1, 0.12), 0.012, 6), "steel_bare", 0.3)
    hose = curve([(0, 0, 0.94), (0.14, -0.08, 0.98), (0.18, -0.14, 0.6), (0.12, -0.17, 0.35)], 5)
    place.add(tube(hose, 0.014, 6), "rubber", 0.4)
    place.add(lathe([(0, 0), (0.018, 0), (0.045, 0.22), (0, 0.22)], 8).turned(172, "X").at(0.12, -0.17, 0.36), "powder_black", 0.4)
    band = lathe([(0.1505, 0.40), (0.152, 0.40), (0.152, 0.62), (0.1505, 0.62)], 16)
    place.add(band, "label", 0.4)
    place.face(letters("CO2", 0.07).at(0, -0.153, 0.53), "powder_black", 0.3)


_CONTENTS = ("canvas", "powder_black", "steel_dark")


def shelving(place, aisle="A", width=2.4, height=2.6):
    for x in (-width / 2, 0, width / 2):
        for y in (-0.28, 0.28):
            place.add(beam((x, y, 0), (x, y, height), 0.05), "structure", 0.5)
            place.add(standing_box((0.11, 0.11, 0.012)).at(x, y), "steel_bare", 0.2)
        place.face([spot(0.012, 0.022).at(x, -0.305, 0.1 + 0.1 * i) for i in range(25)], "rubber", 0.15)
    place.add(beam((-width / 2, 0.29, 0.3), (0, 0.29, 2.4), 0.03, 0.006), "steel_dark", 0.2)
    place.add(beam((width / 2, 0.29, 0.3), (0, 0.29, 2.4), 0.03, 0.006), "steel_dark", 0.2)
    for index, level in enumerate((0.25, 1.0, 1.75, 2.5)):
        place.add(box((width, 0.62, 0.04), 0.004).at(0, 0, level), "steel_dark", 0.5)
        place.face(pad(width - 0.06, 0.05, 0.006).at(0, -0.31, level - 0.01), "yellow")
        if level > 2:
            continue
        place.face([spot(0.12, 0.032, 0.0075).at(-0.88 + slot * 0.58, -0.31, level - 0.01) for slot in range(4)], "label", 0.3)
        place.face([letters(f"{aisle}{index + 1}{slot + 1}", 0.02).at(-0.88 + slot * 0.58, -0.3185, level - 0.01) for slot in range(4)], "powder_black", 0.2)
        for slot in range(4):
            _on_shelf(place, index, slot, -0.88 + slot * 0.58, level + 0.02)


def _on_shelf(place, index, slot, x, level):
    """A case, an open bin, a drum of cable or tins, by its place."""
    kind = (slot * 3 + index * 5) % 4
    size = 0.30 + 0.17 * kind / 3
    if kind == 1:
        _bin(place, x, level)
        return
    if kind == 2:
        _drum(place, x, level)
        return
    finish = _CONTENTS[(slot + index) % 3]
    place.add(standing_box((0.44, 0.46, size), 0.02).at(x, -0.02, level), finish, 0.5)
    place.add(box((0.45, 0.47, 0.014)).at(x, -0.02, level + size * 0.72), "steel_dark", 0.3)
    place.face([latch(0.04).at(x + side * 0.13, -0.254, level + size * 0.68) for side in (-1, 1)], "steel_bare")
    place.face(handle(0.13, 0.03).at(x, -0.25, level + size * 0.52), "rubber")
    place.face(spot(0.11, 0.05).at(x, -0.25, level + size * 0.24), "label", 0.3)


def _bin(place, x, level):
    """Open at its front, with tins and coils in it."""
    walls = [box((0.008, 0.46, 0.24)).at(x + side * 0.22, -0.02, level + 0.12) for side in (-1, 1)]
    walls += [box((0.44, 0.008, 0.24)).at(x, 0.21, level + 0.12), box((0.44, 0.008, 0.11)).at(x, -0.25, level + 0.055)]
    place.add(together(walls), "yellow", 0.4)
    place.face(spot(0.12, 0.045).at(x, -0.254, level + 0.06), "label", 0.3)
    for i in range(6):
        tin = cylinder(0.055, 0.17 + 0.03 * (i % 2), 10).at(x - 0.14 + 0.14 * (i % 3), -0.14 + 0.16 * (i // 3), level)
        place.add(tin, ("steel_bare", "guard_red", "aluminium")[(i * 2 + i // 3) % 3], 0.3)


def _drum(place, x, level):
    """A reel of cable on its side."""
    flange = lathe([(0.03, 0), (0.19, 0), (0.19, 0.012), (0.03, 0.012)], 16, is_closed=True)
    turned = [part.turned(90, "Y").at(x + at, -0.03, level + 0.19) for part, at in ((flange, -0.20), (flange, 0.188))]
    place.add(together(turned), "steel_dark", 0.4)
    wound = [(0.0, 0)]
    for i in range(8):
        wound += [(0.143, i * 0.046 + 0.002), (0.156, i * 0.046 + 0.023)]
    wound += [(0.143, 0.370), (0.0, 0.372)]
    place.add(lathe(wound, 12).turned(90, "Y").at(x - 0.186, -0.03, level + 0.19), "rubber", 0.4)
