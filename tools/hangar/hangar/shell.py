"""The building: floor, walls, doors, roof, crane and the two rows of lights."""

import math

import numpy
from mathutils import Matrix, Vector

from . import layout, materials, rig
from .layout import BACK_Y, CENTER_X, DOORS_Y, EAST_X, EAVES_HEIGHT, FLOOR_Z, RIDGE_HEIGHT, WEST_X
from .solid import Solid, beam, box, rod, standing_box

RIB_PITCH_METERS = 1.1
RIB_DEPTH_METERS = 0.13
TRUSS_PITCH_METERS = 6.6
# Dark and far: a texel there is worth less than one beside the jet
WALL_DENSITY = 0.5
ROOF_DENSITY = 0.14
FRAME_DENSITY = 0.22

# The floor's lightmap spends most of itself on what the visitor stands near
FLOOR_BREAKS_X = ((WEST_X, 0.0), (-12.0, 0.07), (8.0, 0.92), (EAST_X, 1.0))
FLOOR_BREAKS_Y = ((DOORS_Y, 0.0), (-11.0, 0.06), (25.0, 0.96), (BACK_Y, 1.0))


def at_floor(x, y, turn_degrees=0.0):
    """A frame on the hangar's floor."""
    return Matrix.Translation((x, y, FLOOR_Z)) @ Matrix.Rotation(math.radians(turn_degrees), 4, "Z")


def floor(root, made):
    """One sheet. Its second UVs are its own lightmap, closer in the middle."""
    corners = [(x, y) for y, _ in FLOOR_BREAKS_Y for x, _ in FLOOR_BREAKS_X]
    light = [(u, v) for _, v in FLOOR_BREAKS_Y for _, u in FLOOR_BREAKS_X]
    wide = len(FLOOR_BREAKS_X)
    faces = [
        (row * wide + i, row * wide + i + 1, (row + 1) * wide + i + 1, (row + 1) * wide + i)
        for row in range(len(FLOOR_BREAKS_Y) - 1) for i in range(wide - 1)
    ]
    builder = rig.Builder()
    tile = materials.FLOOR_TILE_METERS
    builder.add(
        Solid([Vector((x, y, FLOOR_Z)) for x, y in corners], faces),
        material="Floor",
        uv=[(x / tile, y / tile) for x, y in corners],
        chart_uv=([[light[i] for i in face] for face in faces], [0] * len(faces)),
    )
    return builder.node("FLOOR_Hangar", made, root)


def _ribbed_sheet(length, height):
    """A wall in x, z with its face to -Y, its ribs standing out of it."""
    flat, slope = 0.62, 0.10
    along = []
    for rib in range(math.ceil(length / RIB_PITCH_METERS)):
        start = rib * RIB_PITCH_METERS
        for share, depth in ((0, 0), (flat, 0), (flat + slope, 1), (1 - slope, 1)):
            place = start + share * RIB_PITCH_METERS
            if place < length:
                along.append((place, -depth * RIB_DEPTH_METERS))
    along.append((length, 0))
    vertices = [Vector((x, y, z)) for x, y in along for z in (0, height)]
    faces = [(2 * i, 2 * i + 2, 2 * i + 3, 2 * i + 1) for i in range(len(along) - 1)]
    return Solid(vertices, faces)


def _wall(builder, x, y, turn, length, height, base=0.0):
    sheet = _ribbed_sheet(length, height).at(z=base)
    builder.add(
        sheet.moved(at_floor(x, y, turn)), "wall", WALL_DENSITY, flat=0 if turn % 180 else 1
    )


def _walls(builder):
    depth = BACK_Y - DOORS_Y
    width = EAST_X - WEST_X
    _wall(builder, EAST_X, BACK_Y, -90, depth, EAVES_HEIGHT)
    _wall(builder, WEST_X, DOORS_Y, 90, depth, EAVES_HEIGHT)
    _wall(builder, WEST_X, BACK_Y, 0, width, RIDGE_HEIGHT)
    opening = layout.DOOR_LEAF_WIDTH - 0.6
    side = width / 2 - opening
    _wall(builder, EAST_X, DOORS_Y, 180, side, EAVES_HEIGHT)
    _wall(builder, CENTER_X - opening, DOORS_Y, 180, side, EAVES_HEIGHT)
    header = RIDGE_HEIGHT - layout.DOOR_HEIGHT
    _wall(builder, CENTER_X + opening, DOORS_Y, 180, 2 * opening, header, layout.DOOR_HEIGHT)


def _truss_places():
    count = int((BACK_Y - DOORS_Y - 2) // TRUSS_PITCH_METERS)
    return [DOORS_Y + 2.6 + i * TRUSS_PITCH_METERS for i in range(count + 1)]


def _roof_height(x):
    share = 1 - abs(x - CENTER_X) / layout.HALF_WIDTH
    return EAVES_HEIGHT + (RIDGE_HEIGHT - EAVES_HEIGHT) * share


def _truss(y):
    """A roof truss across the room, all its members one solid."""
    truss = Solid()
    low, bays = FLOOR_Z + EAVES_HEIGHT - 0.9, 16
    places = [WEST_X + (EAST_X - WEST_X) * i / bays for i in range(bays + 1)]
    truss += beam((WEST_X, y, low), (EAST_X, y, low), 0.18, 0.14)
    ridge = (CENTER_X, y, FLOOR_Z + RIDGE_HEIGHT - 0.12)
    for end in (WEST_X, EAST_X):
        truss += beam((end, y, FLOOR_Z + EAVES_HEIGHT - 0.12), ridge, 0.18, 0.14)
    for index, (left, right) in enumerate(zip(places, places[1:])):
        top_left, top_right = _roof_height(left) - 0.12, _roof_height(right) - 0.12
        start = (left, y, low if index % 2 else FLOOR_Z + top_left)
        end = (right, y, FLOOR_Z + top_right if index % 2 else low)
        truss += beam(start, end, 0.09)
        truss += beam((right, y, low), (right, y, FLOOR_Z + top_right), 0.07)
    return truss


def _roof(builder):
    ridge = FLOOR_Z + RIDGE_HEIGHT
    eaves = FLOOR_Z + EAVES_HEIGHT
    for start, end in ((WEST_X, CENTER_X), (CENTER_X, EAST_X)):
        low, high = (eaves, ridge) if start == WEST_X else (ridge, eaves)
        sheet = Solid(
            [Vector(p) for p in (
                (start, DOORS_Y, low), (start, BACK_Y, low), (end, BACK_Y, high), (end, DOORS_Y, high)
            )],
            [(0, 1, 2, 3)],
        )
        builder.add(sheet, "wall", ROOF_DENSITY, flat=2)
    for y in _truss_places():
        builder.add(_truss(y), "structure", FRAME_DENSITY, flat=1)
        for x in (WEST_X + 0.28, EAST_X - 0.28):
            column = standing_box((0.34, 0.30, EAVES_HEIGHT)).moved(at_floor(x, y))
            builder.add(column, "structure", FRAME_DENSITY)
    for step in range(1, 12):
        x = WEST_X + (EAST_X - WEST_X) * step / 12
        height = FLOOR_Z + _roof_height(x) - 0.06
        purlin = beam((x, DOORS_Y, height), (x, BACK_Y, height), 0.09)
        builder.add(purlin, "structure", ROOF_DENSITY, flat=2)


def _crane(builder, y=-8.0, height=10.4):
    """The gantry: a bridge on two rails, its trolley and hook off to a side."""
    level = FLOOR_Z + height
    for x in (WEST_X + 0.8, EAST_X - 0.8):
        rail = beam((x, DOORS_Y + 0.4, level - 0.42), (x, BACK_Y - 0.4, level - 0.42), 0.26, 0.4)
        builder.add(rail, "structure", ROOF_DENSITY, flat=0)
        carriage = box((0.5, 2.6, 0.42), 0.04).at(x, y, level)
        builder.add(carriage, "yellow", FRAME_DENSITY)
    for side in (-0.7, 0.7):
        girder = box((EAST_X - WEST_X - 1.6, 0.30, 0.78), 0.02).at(CENTER_X, y + side, level + 0.1)
        builder.add(girder, "structure", FRAME_DENSITY)
    trolley_x = 13.0
    builder.add(box((1.5, 1.9, 0.5), 0.05).at(trolley_x, y, level + 0.72), "steel_dark", 0.3)
    builder.add(rod((trolley_x, y, level + 0.5), (trolley_x, y, level - 2.6), 0.03, 6), "steel_dark", 0.2)
    builder.add(box((0.34, 0.22, 0.52), 0.05).at(trolley_x, y, level - 2.8), "yellow", 0.4)


def strip_places():
    """Where each fitting hangs, by its middle."""
    for x in layout.STRIP_ROWS_X:
        for index in range(layout.STRIP_COUNT):
            yield x, layout.STRIP_FIRST_Y - (index + 0.5) * layout.STRIP_PITCH


def _strip_housings(builder):
    level = FLOOR_Z + layout.STRIP_HEIGHT
    ceiling = FLOOR_Z + EAVES_HEIGHT - 0.9
    for x, y in strip_places():
        length = layout.STRIP_LENGTH
        housing = box((layout.STRIP_WIDTH + 0.12, length + 0.06, 0.09), 0.02).at(x, y, level + 0.055)
        builder.add(housing, "powder_black", 0.25)
        for end in (-0.4, 0.4):
            hanger = rod((x, y + end * length, level + 0.1), (x, y + end * length, ceiling), 0.009, 3)
            builder.add(hanger, "steel_dark", 0.02, flat=1)
    for x in layout.STRIP_ROWS_X:
        last = layout.STRIP_FIRST_Y - layout.STRIP_COUNT * layout.STRIP_PITCH
        tray = beam((x, layout.STRIP_FIRST_Y, ceiling), (x, last, ceiling), 0.12, 0.06)
        builder.add(tray, "structure", 0.1, flat=2)


def _strip_lights(root, made):
    builder = rig.Builder()
    level = FLOOR_Z + layout.STRIP_HEIGHT
    for x, y in strip_places():
        tube = box((layout.STRIP_WIDTH, layout.STRIP_LENGTH, 0.035), 0.012).at(x, y, level)
        builder.add(tube, material="Strip_Light")
    return builder.node("LIGHT_Strips", made, root, states="lit")


def _overhead(root, made, builder):
    """The desk's own lamp, on in both states."""
    wide, deep = layout.OVERHEAD_SIZE
    place = Matrix.Translation(layout.OVERHEAD) @ Matrix.Rotation(layout.DESK.to_euler().z, 4, "Z")
    tube = rig.Builder()
    tube.add(box((wide, deep, 0.03), 0.01).moved(place), material="Overhead_Light")
    tube.node("LIGHT_Overhead", made, root, states="lit, daylight")
    builder.add(box((wide + 0.06, deep + 0.10, 0.09), 0.02).at(z=0.055).moved(place), "powder_black", 0.4)
    for x in (-wide * 0.42, wide * 0.42):
        foot = place @ Vector((x, 0, 0.09))
        hanger = rod(foot, (foot.x, foot.y, FLOOR_Z + EAVES_HEIGHT), 0.009, 3)
        builder.add(hanger, "steel_dark", 0.02, flat=1)


def _leaf():
    """A door leaf in x, z with its face to +Y: framed panels with cross bars."""
    width, height = layout.DOOR_LEAF_WIDTH, layout.DOOR_HEIGHT
    builder = rig.Builder()
    builder.add(standing_box((width, 0.10, height)), "wall", WALL_DENSITY)
    for index in range(4):
        x = -width / 2 + 0.11 + index * (width - 0.22) / 3
        stile = standing_box((0.22, 0.12, height), 0.015).at(x, 0.10)
        builder.add(stile, "structure", WALL_DENSITY)
    for level in (0.15, 2.6, 5.4, 8.2, height - 0.15):
        rail = box((width, 0.09, 0.20), 0.015).at(0, 0.085, level)
        builder.add(rail, "structure", WALL_DENSITY)
    return builder


def _doors(root, made):
    for name, side in (("L", -1), ("R", 1)):
        middle = CENTER_X + side * layout.DOOR_LEAF_WIDTH / 2
        _leaf().node(
            f"DOOR_Hangar_{name}", made, root, at_floor(middle, DOORS_Y + 0.42),
            travel_m=side * layout.DOOR_TRAVEL, axis="X", rest=0.0, states="lit: 0, daylight: 1",
        )


def _door_gear(builder):
    """The rail the leaves run in, and the header they hang from."""
    span = 2 * layout.DOOR_LEAF_WIDTH + 2
    for y in (0.36, 0.48):
        rail = box((span, 0.03, 0.02)).at(CENTER_X, DOORS_Y + y, FLOOR_Z + 0.01)
        builder.add(rail, "steel_dark", 0.4)
    header = box((span, 0.5, 0.5), 0.03).at(CENTER_X, DOORS_Y + 0.42, FLOOR_Z + layout.DOOR_HEIGHT + 0.27)
    builder.add(header, "structure", FRAME_DENSITY)


def _facing_card(builder, y, low, high, left, right, material):
    """An upright card seen from +Y."""
    solid, uv = rig.quad(((right, y, low), (left, y, low), (left, y, high), (right, y, high)))
    builder.add(solid, material=material, uv=uv)


def _daylight(root, made):
    """What stands outside the doors. The room's light of it is baked."""
    builder = rig.Builder()
    _facing_card(
        builder, DOORS_Y - 0.6, FLOOR_Z, FLOOR_Z + layout.DOOR_HEIGHT, CENTER_X - 3, CENTER_X + 3,
        "Daylight",
    )
    builder.node("LIGHT_Daylight", made, root, states="daylight")


# From 5 m before a row to just short of the exhaust tunnel, which would cut it
_HAZE_LENGTH = layout.STRIP_FIRST_Y + 5 - (layout.TUNNEL_Y + 0.5)


# How far to each side the air glows about the open doors
_GLOW_REACH = 17.0


def _haze(root, made):
    """Glows in the air: an upright card along each row, one before the doors."""
    row = rig.Builder()
    level = FLOOR_Z + layout.STRIP_HEIGHT
    reach = 5.0
    near = layout.STRIP_FIRST_Y + reach
    far = near - _HAZE_LENGTH
    for x in layout.STRIP_ROWS_X:
        solid, uv = rig.quad((
            (x, near, FLOOR_Z), (x, far, FLOOR_Z), (x, far, level + reach), (x, near, level + reach),
        ))
        row.add(solid, material="Haze_Strips", uv=uv)
    _facing_card(row, DOORS_Y + 2.5, FLOOR_Z, FLOOR_Z + 11, WEST_X, EAST_X, "Haze_Mist")
    row.node("HAZE_Strips", made, root, states="lit", blending="additive")
    glow = rig.Builder()
    _facing_card(
        glow, DOORS_Y + 1.2, FLOOR_Z, FLOOR_Z + 13, CENTER_X - _GLOW_REACH, CENTER_X + _GLOW_REACH,
        "Haze_Daylight",
    )
    glow.node("HAZE_Daylight", made, root, states="daylight", blending="additive")


def paint_haze(directory, pixels=256):
    """The glows' textures: light falls off as one over the distance to a lamp."""
    u = (numpy.arange(pixels) + 0.5) / pixels
    v = u[:, None]
    u = u[None, :]
    from_near = u * _HAZE_LENGTH - 5
    row = layout.STRIP_COUNT * layout.STRIP_PITCH
    past_end = numpy.maximum(numpy.maximum(-from_near, from_near - row), 0)
    below = v * (layout.STRIP_HEIGHT + 5) - layout.STRIP_HEIGHT
    distance = numpy.hypot(past_end, below)
    glow = 0.55 / (distance + 0.55)
    edge = numpy.clip(numpy.minimum(1 - v, v) * 5, 0, 1) * numpy.clip(numpy.minimum(u, 1 - u) * 3.2, 0, 1)
    _save_glow(directory / "haze_strips.png", glow * _ease(edge))

    # Mist lies on the floor, and glows widely where the rows end in the distance
    ground = 0.45 * numpy.exp(-v * 7)
    ends = numpy.exp(-(((u - 0.5) * 2 * layout.HALF_WIDTH / 11) ** 2) - ((v * 11 - 5.2) / 3.4) ** 2)
    sides = _ease(numpy.clip(numpy.minimum(u, 1 - u) * 3.2, 0, 1))
    _save_glow(directory / "haze_mist.png", (ground + 0.75 * ends) * sides * _ease(numpy.clip((1 - v) * 3, 0, 1)))

    across = numpy.abs(u - 0.5) * 2 * _GLOW_REACH
    blade = 1.3 / (across + 1.3) * (0.4 + 0.6 * numpy.exp(-v * 2.6))
    fade = _ease(numpy.clip((1 - v) * 5, 0, 1)) * (1 - across / _GLOW_REACH) ** 2
    _save_glow(directory / "haze_daylight.png", blade * fade)


def _ease(share):
    return share * share * (3 - 2 * share)


def _save_glow(path, alpha):
    from PIL import Image

    # A grain finer than one step hides the bands an 8 bit slope has
    grain = numpy.random.default_rng(3).uniform(-0.5, 0.5, alpha.shape)
    levels = numpy.clip(alpha * 255 + grain, 0, 255).astype(numpy.uint8)[::-1]
    white = numpy.full_like(levels, 255)
    Image.fromarray(numpy.dstack([white, white, white, levels])).save(path)


def build(root, builder, made):
    """Everything of the building. What never moves goes into the builder."""
    floor(root, made)
    _walls(builder)
    _roof(builder)
    _crane(builder)
    _strip_housings(builder)
    _door_gear(builder)
    _strip_lights(root, made)
    _overhead(root, made, builder)
    _doors(root, made)
    _daylight(root, made)
    _haze(root, made)
