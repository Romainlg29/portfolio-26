"""Small hardware used all over the cockpit: screws, connectors, hoses."""

import numpy as np
from mathutils import Matrix

from .solids import Solid, basis, box, circle, curve, joined, lathe, loft, sweep


def screw(radius, detail, sides=6):
    """A flush screw head sunk in the middle, its face just proud."""
    height = radius * 0.32
    if not detail.is_hero:
        rim = circle(radius, sides)
        return Solid(np.column_stack([rim, np.full(sides, height)]), [tuple(range(sides))])
    return lathe(
        [
            (radius * 1.02, 0),
            (radius * 0.88, height),
            (radius * 0.45, height * 0.2),
        ],
        sides,
    )


def screws(part, matrix, places, detail, radius=0.0026, material="Cockpit_MetalDark", sides=6):
    """Screws on a surface whose frame is `matrix`, at (x, y) or (x, y, z)."""
    if detail.is_far:
        return
    head = screw(radius, detail, sides if detail.is_hero else 6)
    if not detail.is_hero:
        # Flat, bright steel would flash where a dished head stays dark
        material = "Cockpit_MetalDark"
    for index, place in enumerate(places):
        place = tuple(place) + (0,) * (3 - len(place))
        turned = Matrix.Rotation(index * 2.4, 4, "Z")
        part.add(head.at(matrix @ Matrix.Translation(place) @ turned), material)


def corner_places(width, length, inset, lift=0.0, between=0):
    """Screw places round a rectangle: its corners, and more along its length."""
    x, y = width / 2 - inset, length / 2 - inset
    steps = np.linspace(-y, y, between + 2)
    return [(side * x, step, lift) for side in (-1, 1) for step in steps]


def stitches(part, path, normals, detail, pitch=0.0065, material="Seat_Harness"):
    """A row of thread standing a little proud of a surface."""
    if not detail.is_hero:
        return
    path = np.asarray(path, float)
    normals = np.asarray(normals, float)
    along = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(path, axis=0), axis=1))])
    count = int(along[-1] / pitch)
    # Thinner than a pixel from the pilot's eye: only its top is made
    thread = box((0.0011, pitch * 0.64, 0.0008), bevel=0)
    thread = Solid(thread.vertices[4:], [(0, 1, 2, 3)])
    for index in range(count):
        at = (index + 0.5) * pitch
        point = [np.interp(at, along, path[:, k]) for k in range(3)]
        ahead = [np.interp(min(at + 0.001, along[-1]), along, path[:, k]) for k in range(3)]
        behind = [np.interp(max(at - 0.001, 0), along, path[:, k]) for k in range(3)]
        normal = np.array([np.interp(at, along, normals[:, k]) for k in range(3)])
        direction = np.array(ahead) - np.array(behind)
        part.add(thread.at(basis(point, np.cross(direction, normal), direction)), material)


def ribbed_hose(points, radius, detail, pitch=0.0092):
    """A corrugated hose through points."""
    length = np.linalg.norm(np.diff(curve(points, 60), axis=0), axis=1).sum()
    if detail.is_hero:
        rings = int(length / pitch) * 2
        scale = np.where(np.arange(rings) % 2, 1.0, 0.86)
    else:
        rings, scale = detail.pick(0, 14, 6), None
    return sweep(curve(points, rings), circle(radius, detail.sides(10)), scale=scale)


def connector(radius, length, detail, is_knurled=False):
    """A round electrical or gas connector standing along Z: a flange, a
    collar and a back shell."""
    if not detail.is_hero:
        return lathe([(radius * 1.25, 0), (radius, length * 0.14), (radius * 0.72, length)], 6)
    sides = detail.sides(16 if is_knurled else 10)
    parts = [
        lathe(
            [
                (radius * 1.25, 0),
                (radius * 1.25, length * 0.10),
                (radius, length * 0.14),
                (radius, length * 0.55),
                (radius * 0.85, length * 0.62),
                (radius * 0.72, length),
            ],
            sides,
        )
    ]
    if is_knurled:
        for index in range(10):
            angle = index * np.pi / 5
            rib = box((radius * 0.18, radius * 0.18, length * 0.32))
            parts.append(rib.at((np.cos(angle) * radius, np.sin(angle) * radius, length * 0.34)))
    return joined(*parts)


def strap(path, normals, width, thickness=0.0022, edge=0.0, is_open_below=False):
    """Webbing along a path, its flat against the surface below.

    UVs run along the strap, so the weave does too.
    """
    path, normals = np.asarray(path, float), np.asarray(normals, float)
    normals = normals / np.linalg.norm(normals, axis=1)[:, None]
    tangent = np.gradient(path, axis=0)
    side = np.cross(tangent, normals)
    side /= np.linalg.norm(side, axis=1)[:, None]
    # Round a sharp bend the given normals may turn over: the webbing does not
    turned = np.cumprod(np.r_[1, np.where((side[1:] * side[:-1]).sum(axis=1) < 0, -1, 1)])
    side = side * turned[:, None]
    normals = np.cross(side, tangent)
    normals /= np.linalg.norm(normals, axis=1)[:, None]
    half = width / 2
    # Clockwise from the start of the strap, underside last
    section = [(-half, 0.0), (-half, thickness), (half, thickness), (half, 0.0)]
    across = [-half, -half + thickness, half - thickness, half, 3 * half]
    if edge:
        section.insert(2, (0, thickness + edge))
        across.insert(2, 0)
    rings = np.stack([path + side * x + normals * z for x, z in section], 1)
    along = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(path, axis=0), axis=1))])
    made = loft(rings, uv=[[(x, y) for x in across] for y in along])
    if is_open_below:
        # Where the strap twists, its underside would come up through its top
        round_it, ends = len(section), len(section) * (len(path) - 1)
        kept = [k for k in range(len(made.faces)) if k >= ends or k % round_it != round_it - 1]
        made = Solid(made.vertices, [made.faces[k] for k in kept], [made.uvs[k] for k in kept])
    return made


def ladder_buckle(width, detail):
    """The metal slide a strap is shortened with, flat in XY."""
    bar = detail.pick(0.0045, 0.0045, 0.005)
    length = 0.030
    parts = [
        box((width + 2 * bar, bar, 0.004), (0, y, 0.002), 0.0012, detail.fine_bevel)
        for y in (-length / 2, 0, length / 2)
    ]
    parts += [
        box((bar, length + bar, 0.004), (x, 0, 0.002), 0.0012, detail.fine_bevel)
        for x in (-(width + bar) / 2, (width + bar) / 2)
    ]
    return joined(*parts)
