"""The armoured cables, from the desk's box over the floor to the jet's belly."""

import math

import numpy
from mathutils import Matrix, Vector

from . import desk, layout, rig, rope
from .layout import FLOOR_Z, PANEL_SIZE, PANEL_X, PANEL_Y
from .solid import Solid, across_path, beam, box, curve, cylinder, lathe, standing_box, tube

POINTS = 420
SIDES = 12
# The lightmap folds each cable into pieces this long
CHART_METERS = 2.4
ARMOUR_TILE_METERS = 0.16

# radius, how far to the left of the bundle's line it lies, how much further it wanders
CABLES = (
    (0.027, 0.17, 1.10),
    (0.034, 0.02, 1.00),
    (0.030, -0.15, 0.86),
    (0.024, -0.31, 0.70),
)

# The bundle over the floor, from where the visitor stands: right, forward
_PATH = (
    (0.62, 3.86), (0.66, 4.7), (0.36, 5.9), (0.86, 7.2), (1.70, 8.5), (1.40, 9.9),
    (1.85, 11.4), (3.00, 13.0), (3.15, 15.2),
)
_PANEL_DROP = 0.13


def _world_of_box():
    return layout.DESK @ desk.connector_box_matrix()


def _socket_places(belly_z):
    """Where the cables meet the jet, in a row across the panel."""
    for index in range(len(CABLES)):
        x = PANEL_X + 0.205 - 0.137 * index
        yield Vector((x, PANEL_Y + 0.05 - 0.05 * (index % 2), belly_z - 0.035))


def _starting_path(index, belly_z, end):
    """A rough line for one cable that its weight then settles."""
    radius, aside, wander = CABLES[index]
    matrix = _world_of_box()
    x, height = desk.BOX_PORTS[index]
    depth = desk.BOX_SIZE[1] / 2
    start = [matrix @ Vector((x, depth + out, height)) for out in (0.085, 0.12, 0.155)]
    over = matrix @ Vector((x * 1.4 + 0.03, depth + 0.33, 0.045))
    drop = matrix @ Vector((x * 2.0 + 0.10, depth + 0.52, -0.38))
    middle = sum(right for right, _ in _PATH) / len(_PATH)
    line = []
    for step, (right, forward) in enumerate(_PATH):
        bend = (right - middle) * (wander - 1) * 0.35 * min(1, step / 2)
        line.append(layout.from_view(right + bend - aside, forward, radius))
    under = Vector((end.x - 0.10 + 0.05 * index, end.y + 0.55, FLOOR_Z + radius + 0.02))
    rise = Vector((end.x, end.y + 0.10, FLOOR_Z + 0.55))
    top = [Vector((end.x, end.y, end.z - drop_)) for drop_ in (_PANEL_DROP + 0.07, _PANEL_DROP + 0.035, _PANEL_DROP)]
    return [*start, *curve([start[-1], over, drop, *line, under, rise, top[0]], 14)[1:-1], *top]


def settled(belly_z):
    """Each cable's points at rest."""
    ropes = []
    for index, end in enumerate(_socket_places(belly_z)):
        path = rope.resampled(_starting_path(index, belly_z, end), POINTS)
        ropes.append(rope.Rope(path, CABLES[index][0]))
    return rope.settle(ropes, FLOOR_Z)


def _simplified(points, most_error):
    """Fewer points where a cable runs straight, never far apart."""
    kept, start = [0], 0
    while start < len(points) - 1:
        end = start + 1
        while end + 1 < len(points) and end - start < 10:
            chord = points[end + 1] - points[start]
            chord = chord / numpy.linalg.norm(chord)
            off = points[start + 1 : end + 1] - points[start]
            off = off - numpy.outer(off @ chord, chord)
            if numpy.linalg.norm(off, axis=1).max() > most_error:
                break
            end += 1
        kept.append(end)
        start = end
    return points[kept]


def _tube_with_charts(points, radius):
    """A cable as a tube, its armour's texture and its folded lightmap."""
    path = [Vector(p) for p in points]
    vertices, uvs, along = [], [], 0.0
    lengths = []
    around = SIDES + 1
    turns = max(1, round(2 * math.pi * radius / ARMOUR_TILE_METERS))
    for index, (point, (across, up)) in enumerate(zip(path, across_path(path))):
        along += (point - path[index - 1]).length if index else 0
        lengths.append(along)
        for side in range(around):
            angle = 2 * math.pi * side / SIDES
            vertices.append(point + (across * math.cos(angle) + up * math.sin(angle)) * radius)
            uvs.append((along / ARMOUR_TILE_METERS, turns * side / SIDES))
    faces, charts, laid = [], [], []
    round_ = 2 * math.pi * radius
    for ring in range(len(path) - 1):
        piece = int(lengths[ring] // CHART_METERS)
        base = piece * CHART_METERS
        for side in range(SIDES):
            low, high = ring * around, (ring + 1) * around
            faces.append((low + side, low + side + 1, high + side + 1, high + side))
            charts.append(piece)
            here, there = lengths[ring] - base, lengths[ring + 1] - base
            first, second = round_ * side / SIDES, round_ * (side + 1) / SIDES
            laid.append([(here, first), (here, second), (there, second), (there, first)])
    return Solid(vertices, faces), uvs, (laid, charts)


def _plug(radius, length=0.13):
    """The metal end of a cable, standing on z = 0 with the cable leaving upwards."""
    wide = radius * 1.18
    profile = [
        (0, 0), (wide * 0.92, 0), (wide * 0.92, length * 0.10), (wide * 1.22, length * 0.13),
        (wide * 1.22, length * 0.42), (wide * 1.05, length * 0.46), (wide * 1.05, length * 0.70),
        (radius * 1.12, length * 0.84), (radius * 1.10, length * 1.02), (0, length * 1.02),
    ]
    return lathe(profile, 16)


def _sleeve(points, index, radius, length):
    """A frame on a cable: z along it."""
    here, there = Vector(points[index]), Vector(points[index + 1])
    turn = (there - here).to_track_quat("Z", "Y").to_matrix().to_4x4()
    profile = [(radius, 0), (radius * 1.16, length * 0.06), (radius * 1.16, length * 0.94), (radius, length)]
    return lathe(profile, 12).moved(Matrix.Translation(here) @ turn)


def _clamp(builder, ropes, index):
    """A block on the floor that holds the cables side by side."""
    places = [Vector(points[index]) for points in ropes]
    middle = sum(places, Vector()) / len(places)
    along = Vector(ropes[1][index + 2] - ropes[1][index - 2])
    turn = math.atan2(-along.x, along.y)
    frame = Matrix.Translation((middle.x, middle.y, FLOOR_Z)) @ Matrix.Rotation(turn, 4, "Z")
    inside = [frame.inverted() @ p for p in places]
    left, right = min(p.x for p in inside) - 0.07, max(p.x for p in inside) + 0.07
    width = right - left
    base = standing_box((width, 0.075, 0.016), 0.004).at((left + right) / 2)
    builder.add(base.moved(frame), "steel_dark")
    for place, (radius, *_) in zip(inside, CABLES):
        arch = [
            Vector((place.x + (radius + 0.004) * math.cos(a), 0, place.z + (radius + 0.004) * math.sin(a)))
            for a in (math.pi * i / 10 for i in range(11))
        ]
        path = [Vector((arch[0].x, 0, 0.012)), *arch, Vector((arch[-1].x, 0, 0.012))]
        for start, end in zip(path, path[1:]):
            builder.add(beam(start, end, 0.045, 0.006).moved(frame), "steel_bare", 0.4)
        for side in (-1, 1):
            bolt = cylinder(0.007, 0.010, 6).at(place.x + side * (radius + 0.016), 0, 0.016)
            builder.add(bolt.moved(frame), "steel_bare", 0.4)


def _panel(builder, belly_z):
    """The open service panel: a frame under the skin, sockets, and its door.

    The jet's skin is whole here, so the frame and its plate lie against it.
    """
    width, depth = PANEL_SIZE
    frame = Matrix.Translation((PANEL_X, PANEL_Y, belly_z))
    builder.add(box((width, depth, 0.008), 0.002).at(z=-0.007).moved(frame), "primer")
    for side in (-1, 1):
        builder.add(box((0.024, depth + 0.02, 0.022), 0.004).at(side * width / 2, 0, -0.010).moved(frame), "steel_dark")
        builder.add(box((width, 0.024, 0.022), 0.004).at(0, side * depth / 2, -0.010).moved(frame), "steel_dark")
    for end, (radius, *_) in zip(_socket_places(belly_z), CABLES):
        block = box((0.125, 0.125, 0.030), 0.006).at(end.x, end.y, belly_z - 0.020)
        builder.add(block, "steel_dark")
        for x in (-0.05, 0.05):
            for y in (-0.05, 0.05):
                builder.add(cylinder(0.006, 0.005, 6).at(end.x + x, end.y + y, belly_z - 0.040), "steel_bare", 0.5)
    for index in range(5):
        x = PANEL_X - 0.22 + index * 0.11
        finish = ("aluminium", "steel_dark")[index % 2]
        builder.add(box((0.085, 0.075, 0.022), 0.004).at(x, PANEL_Y + 0.195, belly_z - 0.022), finish, 0.9)
    for index in range(4):
        y = PANEL_Y - 0.225 + 0.012 * index
        loom = curve([(PANEL_X + side * width * 0.44, y + bend, belly_z - 0.020)
                      for side, bend in ((-1, 0), (-0.3, 0.012), (0.3, -0.006), (1, 0.010))], 5)
        builder.add(tube(loom, 0.0045, 5), ("canvas", "rubber")[index % 2], 0.6)
    _panel_door(builder, belly_z)


def _panel_door(builder, belly_z, open_degrees=97):
    """Hung from the panel's aft edge, so that its bright inside faces the visitor."""
    width, depth = PANEL_SIZE
    hinge = Matrix.Translation((PANEL_X, PANEL_Y - depth / 2 - 0.012, belly_z - 0.016))
    turn = hinge @ Matrix.Rotation(math.radians(-open_degrees), 4, "X")

    def add(solid, finish, density=1.0):
        # Closed, the door lies forward of its hinge with its inside up
        builder.add(solid.moved(turn), finish, density)

    add(box((width, depth, 0.006), 0.002).at(0, depth / 2, -0.005), "steel_dark")
    add(box((width - 0.03, depth - 0.03, 0.006), 0.002).at(0, depth / 2, 0.001), "primer", 1.5)
    for index in range(4):
        x = -width / 2 + 0.03 + index * (width - 0.06) / 3
        add(box((0.022, depth - 0.05, 0.018), 0.003).at(x, depth / 2, 0.011), "primer")
    for y in (0.04, depth * 0.5, depth - 0.04):
        add(box((width - 0.05, 0.022, 0.016), 0.003).at(0, y, 0.010), "primer")
    for index in range(3):
        add(cylinder(0.010, 0.012, 8).at((index - 1) * width * 0.36, depth - 0.018, 0.004), "steel_bare", 0.6)
    for side in (-1, 1):
        stay = beam(
            turn @ Vector((side * (width * 0.5 - 0.012), depth * 0.62, 0.010)),
            (PANEL_X + side * (width * 0.5 - 0.012), PANEL_Y + depth * 0.30, belly_z - 0.014), 0.010,
        )
        builder.add(stay, "steel_bare", 0.5)


def _work_lamp(root, made, belly_z):
    """A bar of light clipped to the panel's front edge, shining on its door."""
    bar = rig.Builder()
    place = Matrix.Translation(lamp_place(belly_z)) @ Matrix.Rotation(math.radians(-50), 4, "X")
    bar.add(box((0.34, 0.016, 0.010), 0.003).moved(place), material="Work_Lamp")
    bar.node("LIGHT_Panel", made, root, states="lit, daylight")


def lamp_place(belly_z):
    return Vector((PANEL_X, PANEL_Y + PANEL_SIZE[1] / 2 - 0.02, belly_z - 0.034))


def build(root, made, belly_z):
    """The cables' nodes, resting under a belly at a height."""
    points = settled(belly_z)
    armour, fittings = rig.Builder(), rig.Builder()
    for index, (radius, *_) in enumerate(CABLES):
        solid, uv, chart_uv = _tube_with_charts(_simplified(points[index], 0.0025), radius)
        armour.add(solid, material="Cable_Armour", uv=uv, chart_uv=chart_uv)
        box_frame = _world_of_box()
        x, height = desk.BOX_PORTS[index]
        port = box_frame @ Matrix.Translation((x, desk.BOX_SIZE[1] / 2 + 0.008, height))
        out = port @ Matrix.Rotation(math.radians(-90), 4, "X")
        fittings.add(_plug(min(radius, 0.0235), 0.085).moved(out), "aluminium")
        end = Vector(points[index][-1])
        down = Matrix.Translation((end.x, end.y, belly_z - 0.034)) @ Matrix.Rotation(math.pi, 4, "X")
        fittings.add(_plug(radius, 0.15).moved(down), "aluminium")
        for place in range(46 + index * 7, POINTS - 40, 92):
            fittings.add(_sleeve(points[index], place, radius, 0.09), "rubber", 0.6)
    for place in (118, 214, 300):
        _clamp(fittings, points, place)
    _panel(fittings, belly_z)
    _work_lamp(root, made, belly_z)
    fittings.node("CABLE_Fittings", made, root)
    armour.node("CABLE_Armoured", made, root)
