"""The armoured cables, from the desk's box over the floor to the jet's belly."""

import math

import numpy
from mathutils import Matrix, Vector

from . import desk, hoses, layout, panel, rig, rope
from .layout import FLOOR_Z
from .solid import Solid, across_path, beam, curve, cylinder, lathe, standing_box

# Of each cable's run over the floor, about 5 cm apart
POINTS = 330
CLAMPS = (118, 214, 300)
HOSE_STEP_METERS = 0.04
LEAST_BEND_METERS = 0.25
SIDES = 12
# The lightmap folds each cable into pieces this long
CHART_METERS = 2.4
# Its light changes slowly along it: fewer texels there, more for the panel
CHART_STRETCH = 0.5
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
# Past the last clamp each cable finds its own way to its plug
_FAN_START = (3.22, 17.0)
# In the cables' order, which fans them out to the visitor's right: a hose seen
# from where it heads looks like a rod
HANGS = (
    hoses.Hang(floor_radius=0.46, heading=38),
    hoses.Hang(floor_radius=0.34, heading=52),
    hoses.Hang(floor_radius=0.62, heading=61),
    hoses.Hang(floor_radius=0.48, heading=80),
)


def _world_of_box():
    return layout.DESK @ desk.connector_box_matrix()


def _starting_path(index):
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
    along = layout.from_view(*_FAN_START) - layout.from_view(*_PATH[-1])
    return [*start, *curve([start[-1], over, drop, *line, line[-1] + along], 14)[1:]]


def settled():
    """The cables' points at rest, from the desk's box to where they part."""
    paths = [rope.resampled(_starting_path(index), POINTS) for index in range(len(CABLES))]
    ropes = [rope.Rope(path, radius) for path, (radius, *_) in zip(paths, CABLES)]
    return rope.settle(ropes, FLOOR_Z)


def with_hoses(runs, belly_z):
    """Each cable's whole way: its run, its own way under the jet, and up."""
    whole = []
    for run, plug, hang, (radius, *_) in zip(runs, panel.cable_ends(belly_z), HANGS, CABLES):
        up = hoses.hanging(plug, FLOOR_Z + radius, hang)
        rest = numpy.vstack([hoses.lying(run, up[0], hang.heading)[1:], up[1:]])
        count = round(numpy.linalg.norm(numpy.diff(rest, axis=0), axis=1).sum() / HOSE_STEP_METERS)
        whole.append(numpy.vstack([run, rope.resampled(rest, count)]))
        bend = hoses.tightest_bend(whole[-1][POINTS:])
        if bend < LEAST_BEND_METERS:
            raise RuntimeError(f"a hose kinks: its bend is {bend:.2f} m")
    return whole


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
            here, there = ((lengths[at] - base) * CHART_STRETCH for at in (ring, ring + 1))
            first, second = round_ * side / SIDES, round_ * (side + 1) / SIDES
            laid.append([(here, first), (here, second), (there, second), (there, first)])
    return Solid(vertices, faces), uvs, (laid, charts)


def _box_plug(radius, length=0.085):
    """The metal end of a cable at the desk, on z = 0 with the cable leaving upwards."""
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


def build(root, made, belly_z):
    """The cables' nodes, resting under a belly at a height."""
    runs = settled()
    points = with_hoses(runs, belly_z)
    armour, fittings = rig.Builder(), rig.Builder()
    for index, (radius, *_) in enumerate(CABLES):
        solid, uv, chart_uv = _tube_with_charts(_simplified(points[index], 0.0025), radius)
        armour.add(solid, material="Cable_Armour", uv=uv, chart_uv=chart_uv)
        x, height = desk.BOX_PORTS[index]
        port = _world_of_box() @ Matrix.Translation((x, desk.BOX_SIZE[1] / 2 + 0.008, height))
        out = port @ Matrix.Rotation(math.radians(-90), 4, "X")
        fittings.add(_box_plug(min(radius, 0.0235)).moved(out), "aluminium")
        for place in range(46 + index * 7, POINTS, 92):
            fittings.add(_sleeve(points[index], place, radius, 0.09), "rubber", 0.6)
    for place in CLAMPS:
        _clamp(fittings, runs, place)
    panel.build(fittings, root, made, belly_z, [radius for radius, *_ in CABLES])
    fittings.node("CABLE_Fittings", made, root)
    armour.node("CABLE_Armoured", made, root)
