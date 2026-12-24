"""What a working leg is dressed with: hoses in clips, junction boxes, placards."""

import numpy as np

from . import kit, parts

# A piston's grease: old and brown at its ends, clean where the gland wipes it
GREASE = np.array((0.30, 0.24, 0.17))
WARNING = (1.0, 0.10, 0.07)
CREAM = (1.0, 0.97, 0.86)
WORN_STEEL = np.array((0.62, 0.60, 0.57))
INK = (0.10, 0.10, 0.10)
# Of the legs' paint, as dark as rubber
BLACK = (0.055, 0.056, 0.064)


def hose(points, radius, level, clips=(), away=None, band=None, has_rubber=True, steps=4):
    """A hose hung through points, held by a clip at some of them.

    `clips` are indices into the points and `away` the way off the surface at
    each point. `steps` is how many pieces the finest level bends it in between
    two points. Where the part it hangs on has no rubber of its own, black paint
    saves a draw call.
    """
    points = np.asarray(points, float)
    path = kit.curve(points, (steps, 2, 2)[level.detail])
    tube = kit.tube(path, radius, "Hose_Rubber" if has_rubber else "Gear_White", 6 if level.fine else 4, caps=False)
    made = [tube if has_rubber else tube.tinted(BLACK)]
    made += [each.tinted(WORN_STEEL) for each in parts.unions(path, radius, level, band) if each]
    for index in clips:
        along = points[min(index + 1, len(points) - 1)] - points[max(index - 1, 0)]
        made.append(parts.clip(points[index], along, away[index], radius, level))
    return kit.join(made)


def junction_box(centre, away, up, size, level, ports=(4, 3)):
    """A box the lines pass through: glands along its top and its bottom, a lid
    with its screws and a label. `size` is (up, across, away)."""
    tall, wide, deep = size
    made = [kit.box((tall, wide, deep * 0.80), "Gear_White", 0.004).moved(z=-deep * 0.10).tinted((0.55, 0.56, 0.55))]
    made.append(kit.box((tall * 0.92, wide * 0.94, deep * 0.22), "Gear_White", 0.003).moved(z=deep * 0.40).tinted((0.8, 0.8, 0.78)))
    if level.fine:
        corners = [(x * tall * 0.38, y * wide * 0.39, deep * 0.51) for x in (-1, 1) for y in (-1, 1)]
        made.append(kit.dome(corners, [(0, 0, 1)] * 4, 0.0042, "Metal_Steel", 6))
        made.append(_lettering(tall * 0.42, wide * 0.52, 3).moved(z=deep * 0.512))
        for end, count in zip((1, -1), ports):
            for index in range(count):
                y = ((index + 0.5) / count - 0.5) * wide * 0.92
                gland = kit.lathe([(-0.002, 0.0105), (0.011, 0.0105), (0.013, 0.007)], "Metal_Steel", 6, crease_degrees=40)
                made.append(gland.at(kit.along((end * tall / 2, y, -deep * 0.08), (end, 0, 0))))
    return kit.join(made).at(kit.along(centre, away, up))


def placard(position, away, up, height, width, color=CREAM, rows=4):
    """A riveted plate with lines too small to read."""
    made = [
        kit.box((height, width, 0.0022), "Gear_White", 0).tinted(color),
        kit.dome([(x * height * 0.43, y * width * 0.43, 0.0011) for x in (-1, 1) for y in (-1, 1)],
                 [(0, 0, 1)] * 4, 0.0022, "Metal_Steel", 4),
        _lettering(height * 0.72, width * 0.74, rows, INK if color != WARNING else CREAM).moved(z=0.0016),
    ]
    return kit.join(made).at(kit.along(position, away, up))


def _lettering(height, width, rows, color=INK):
    """Rows of uneven words, as flat strips facing +Z with +X up."""
    random = np.random.default_rng(rows)
    pitch = height / rows
    made = []
    for row in range(rows):
        left, x = -width / 2, height / 2 - (row + 0.5) * pitch
        while left < width * 0.40:
            right = min(left + width * random.uniform(0.18, 0.45), width / 2)
            made.append(kit.sheet([(x - pitch * 0.27, left), (x + pitch * 0.27, left), (x + pitch * 0.27, right),
                                   (x - pitch * 0.27, right)], "Gear_White").tinted(color))
            left = right + width * 0.06
    return kit.join(made)


def shackle(centre, axis, down, radius, level, wire=0.007):
    """A steel bow through an eye, for the tow bar or the tie-down chain."""
    if not level.fine:
        return None
    angle = np.linspace(-0.25, np.pi + 0.25, 9)
    axis, down = (kit._unit(np.asarray(each, float)) for each in (axis, down))
    bow = np.asarray(centre, float) + radius * (np.outer(np.cos(angle), axis) + np.outer(np.sin(angle) * 1.35, down))
    return kit.join([kit.tube(bow, wire, "Metal_Steel", 6), parts.bolt(bow[0], axis, wire * 1.5, washer=False),
                     parts.bolt(bow[-1], -axis, wire * 1.5, washer=False),
                     kit.tube([bow[0], bow[-1]], wire * 0.9, "Metal_Steel", 6, caps=False)])


def piston(foot, top, radius, seen_top, level):
    """A chromed piston about Z, greasy at its foot and under the gland.

    `seen_top` is where the gland closes round it.
    """
    span = seen_top - foot
    stations = [(foot, 1.0), (foot + 0.12 * span, 0.9), (foot + 0.20 * span, 0.0), (seen_top - 0.13 * span, 0.0),
                (seen_top - 0.05 * span, 0.7), (top, 0.7)]
    if not level.fine:
        stations = [stations[index] for index in ((0, 2, 5) if level.fair else (2, 5))]
        stations[0] = (foot, stations[0][1])
    body = kit.lathe([(foot, 0), *((z, radius) for z, _ in stations), (top, 0)], "Metal_Chrome", level.round(30))
    heights = body.vertices[body.corners][:, 2]
    share = np.interp(heights, *np.array(stations).T)[:, None]
    return body.tinted(1 - share + share * GREASE)
