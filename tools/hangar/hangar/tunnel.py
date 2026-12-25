"""The exhaust tunnel: the steel mouth behind the nozzles that swallows their flames.

As in a hush house: a bell mouth in a square frame, a ring that sprays water, a
perforated liner that goes back into the dark, and a stack that turns the gas up.
It runs on rails, as it is rolled up to a jet's tail.
"""

import math

from mathutils import Matrix, Vector

from . import layout, palette, rig, tunnel_frame, tunnel_rig
from .solid import Solid, beam, box, lathe, tube
from .tunnel_frame import FRAME_TOP, LIP_RADIUS, MOUTH_SIDES, PLATE_DEPTH, joined, stud, turned_to

# Turned so that z runs aft, its mouth at the origin, up its y
PLACE = Matrix.Translation((0, layout.TUNNEL_Y, layout.TUNNEL_Z)) @ Matrix.Rotation(math.radians(90), 4, "X")

RIB_SIDES = 42
LIP_STRAPS = 16
BEACON_X = tunnel_frame.FRAME_HALF_WIDTH
LAMP_ANGLES = (35, 145, 215, 325)
# Leaning to the mouth, for the jet's side to see each
_LAMP = ((0.03, -0.055, -0.02), (0.03, 0.055, -0.02), (0, 0.055, 0.05), (0, -0.055, 0.05))

# Over the plate, on arms from the frame's top: what the shapes on it are seen by
FLOODS_X = (-2.15, 2.15)
FLOOD_Y, FLOOD_DEPTH = tunnel_frame.FRAME_TOP + 0.34, -0.52

# Radius and depth, from inside the throat round the lip to the plate
_LIP = (
    (layout.TUNNEL_RADIUS, 0.42), (1.77, 0.18), (1.80, 0.09), (1.84, 0.02), (1.89, -0.038), (1.945, -0.082),
    (2.0, -0.11), (2.055, -0.12), (2.11, -0.108), (2.155, -0.075), (LIP_RADIUS - 0.012, -0.03), (LIP_RADIUS, 0.03),
    (LIP_RADIUS, PLATE_DEPTH),
)


def radius_at(depth):
    """The liner closes towards its end, and looks deeper than it is."""
    share = min(max(depth / layout.TUNNEL_LENGTH, 0), 1)
    return layout.TUNNEL_RADIUS + (layout.TUNNEL_END_RADIUS - layout.TUNNEL_RADIUS) * share


def rib_depths():
    count = int(layout.TUNNEL_LENGTH / layout.TUNNEL_RIB_PITCH)
    return [(index + 1) * layout.TUNNEL_RIB_PITCH for index in range(count)]


def _lip_strap():
    """The strap over a joint of the lip's sections, with its bolts, at x."""
    half, high = 0.052, 0.022
    path = [Vector((radius, 0, depth)) for radius, depth in _LIP[:-1]]
    vertices, faces, outs = [], [], []
    for index, point in enumerate(path):
        along = path[min(index + 1, len(path) - 1)] - path[max(index - 1, 0)]
        out = Vector((along.z, 0, -along.x)).normalized()
        outs.append(out)
        for aside, rise in ((-half, -0.004), (-half + 0.006, high), (half - 0.006, high), (half, -0.004)):
            vertices.append(point + out * rise + Vector((0, aside, 0)))
    for ring in range(len(path) - 1):
        for side in range(3):
            low, next_ring = ring * 4 + side, (ring + 1) * 4 + side
            faces.append((low, next_ring, next_ring + 1, low + 1))
    strap = Solid(vertices, faces)
    heads = []
    for index in (3, 7, 10):
        out = outs[index]
        turn = out.to_track_quat("Z", "Y").to_matrix().to_4x4()
        for aside in (-0.026, 0.026):
            place = path[index] + out * (high - 0.001) + Vector((0, aside, 0))
            heads.append(stud(0.017, 0.014).moved(Matrix.Translation(place) @ turn))
    return joined([strap, *heads])


def _liner(root, made):
    """What the flames light from inside: the lip, the liner's bays and its end."""
    profile = []
    for depth in rib_depths():
        radius = radius_at(depth)
        profile += [
            (radius, depth - 0.07), (radius - 0.10, depth - 0.05),
            (radius - 0.10, depth + 0.05), (radius, depth + 0.07),
        ]
    # Behind the lip's own end, for no gap to be seen between the two
    profile.insert(0, (layout.TUNNEL_RADIUS + 0.012, _LIP[0][1] - 0.02))
    end = layout.TUNNEL_LENGTH
    profile += [(radius_at(end), end + 0.2), (0.9, end + 0.35), (0, end + 0.42)]
    # Wound to be seen from within
    builder = rig.Builder()
    strap = _lip_strap()
    straps = joined(strap.moved(turned_to(360 * (i + 0.5) / LIP_STRAPS)) for i in range(LIP_STRAPS))
    for solid in (lathe(_LIP, MOUTH_SIDES), lathe(list(reversed(profile)), RIB_SIDES), straps):
        builder.add(_rounded(solid.moved(PLACE)), material="Tunnel_Liner")
    _without_uv(builder.node(
        "TUNNEL_Liner", made, root, mouth_m=-layout.TUNNEL_Y, height_m=layout.TUNNEL_Z,
        length_m=layout.TUNNEL_LENGTH, rib_pitch_m=layout.TUNNEL_RIB_PITCH, radius_m=layout.TUNNEL_RADIUS,
    ))


def _without_uv(node):
    """Its material works out its look from where it is."""
    while node.data.uv_layers:
        node.data.uv_layers.remove(node.data.uv_layers[0])


def _lamps(root, made):
    """Four rows of small lamps, that tell how deep it is."""
    builder = rig.Builder()
    for depth in rib_depths():
        reach = radius_at(depth) - 0.115
        for degrees in LAMP_ANGLES:
            angle = math.radians(degrees)
            place = Matrix.Translation((reach * math.cos(angle), reach * math.sin(angle), depth))
            lamp = Solid([Vector(c) for c in _LAMP], [(0, 1, 2, 3)])
            builder.add(lamp.moved(PLACE @ place @ Matrix.Rotation(angle, 4, "Z")), material="Tunnel_Lamp")
    for x in FLOODS_X:
        builder.add(box((0.34, 0.012, 0.08)).at(x, FLOOD_Y - 0.03, FLOOD_DEPTH).moved(PLACE), material="Tunnel_Lamp")
    for x in (-BEACON_X, BEACON_X):
        dome = lathe([(0.045, 0.05), (0.048, 0.13), (0.034, 0.17), (0, 0.185)], 10)
        builder.add(dome.turned(-90, "X").at(x, FRAME_TOP + 0.11, 0.2).moved(PLACE), material="Tunnel_Lamp")
    _without_uv(builder.node("LIGHT_Tunnel", made, root, states="lit, daylight"))


def _floods(put):
    """Two small lamps on arms, that let the plate be read while nothing burns."""
    for x in FLOODS_X:
        put(beam((x, FRAME_TOP + 0.05, 0.1), (x, FLOOD_Y + 0.06, FLOOD_DEPTH), 0.035), "structure", 0.15)
        put(box((0.40, 0.09, 0.13), 0.02).at(x, FLOOD_Y + 0.02, FLOOD_DEPTH), "steel_dark", 0.3)


def _beacons(put):
    """A caged lamp on each corner of the frame."""
    for x in (-BEACON_X, BEACON_X):
        put(lathe([(0.085, 0), (0.085, 0.05), (0.06, 0.06)], 12).turned(-90, "X").at(x, FRAME_TOP + 0.11, 0.2), "steel_dark", 0.2)
        bars = [tube([(0.07, 0, 0.05), (0.07, 0, 0.17), (0, 0, 0.215)], 0.006, 4).turned(90 * i + 45) for i in range(4)]
        put(joined(bars).turned(-90, "X").at(x, FRAME_TOP + 0.11, 0.2), "steel_bare", 0.1)


def _rounded(solid, steps=1024):
    """On a grid of a millimetre, or two, whose numbers take half as many bytes."""
    return Solid([Vector(round(c * steps) / steps for c in v) for v in solid.vertices], solid.faces)


def build(root, made):
    builder = rig.Builder()

    def put_in_room(solid, finish, density=1.0, flat=None, steps=512):
        # One place in its finish's square: the page wears it by where it is
        across, up, size = palette.square_of(finish)
        middle = (across + size / 2, up + size / 2)
        builder.add(
            _rounded(solid, steps), density=density, flat=flat, material="Tunnel_Frame",
            uv=[middle] * len(solid.vertices),
        )

    def put(solid, finish, density=1.0, flat=None):
        put_in_room(solid.moved(PLACE), finish, density, flat)

    _liner(root, made)
    _lamps(root, made)
    tunnel_frame.build(put)
    _floods(put)
    _beacons(put)
    tunnel_rig.build(put)
    tunnel_rig.carriage(put_in_room)
    builder.node("HANGAR_Tunnel", made, root)
