"""What stands on the skin: lights, sensors, antennas, pylons and anchors."""

import bpy
import numpy as np
from mathutils import Matrix, Vector

from .. import rig, shape
from . import atlas, layout, solids
from .solids import Shell

WINDOW = "Sensor_Window"
PAINT = "Airframe_RAM_Grey"
DARK = "Metal_Dark"
RED, GREEN, WHITE = "#ff2020", "#20ff40", "#ffffff"


def on_skin(x, y, upper):
    """A frame on the skin: its Z out of the jet, its Y as near forward as may be."""
    height = shape.upper_z if upper else shape.lower_z
    point = np.array([[x, y]], float)
    normal = solids.height_normals(height, point)[0] * (1 if upper else -1)
    z = Vector(normal)
    forward = (Vector((0, 1, 0)) - z * z.y).normalized()
    matrix = Matrix((forward.cross(z), forward, z)).transposed().to_4x4()
    matrix.translation = (x, y, float(height(x, y)))
    return matrix


def _placed(matrix, points, directions=False):
    array = np.array(matrix)
    moved = np.asarray(points) @ array[:3, :3].T
    return moved if directions else moved + array[:3, 3]


def _draped(x, y, upper, points):
    """Points of the frame there laid on the skin, and the skin's normals."""
    height, out = (shape.upper_z, 1) if upper else (shape.lower_z, -1)
    laid = _placed(on_skin(x, y, upper), np.column_stack([points, np.zeros(len(points))]))
    laid[:, 2] = height(laid[:, 0], laid[:, 1])
    return laid, solids.height_normals(height, laid[:, :2]) * out


def _add_flush(shell, x, y, upper, outline, profile, uv, material=0):
    """A lid that follows the skin: rings of (share of the outline, height over
    the skin) from its edge inwards, the last closed over its middle."""
    outline = np.asarray(outline, float)
    count = len(outline)
    laid = [_draped(x, y, upper, outline * share) for share, _ in profile]
    rings = np.array([points + normals * lift for (points, normals), (_, lift) in zip(laid, profile)])
    normals = np.array([each for _, each in laid])
    uvs = np.array([np.tile(uv, (count, 1)) + outline * share * 0.02 for share, _ in profile])
    solids.strip(shell, rings, normals, uvs, True, material)
    (middle, up), lift = _draped(x, y, upper, np.zeros((1, 2))), profile[-1][1]
    faces = np.stack([np.arange(count), (np.arange(count) + 1) % count, np.full(count, count)], 1)
    crown = np.vstack([rings[-1], middle + up * lift])
    shell.add(crown, np.vstack([normals[-1], up]), np.vstack([uvs[-1], np.reshape(uv, (1, 2))]), faces, material)


def add_dome(shell, matrix, outline, height, inset, material=0, rings=2, lift=0.0008, uv=None):
    """A low lens over an outline on the skin: a bevelled edge, then a crown."""
    outline = np.asarray(outline, float)
    count = len(outline)
    levels = [(1.0, 0.0), (1.0 - inset, height * 0.6)]
    levels += [((1.0 - inset) * (1 - k / rings), height * (0.6 + 0.4 * (1 - (1 - k / rings) ** 2))) for k in range(1, rings)]
    points = np.array([np.column_stack([outline * s, np.full(count, h + lift)]) for s, h in levels])
    points[0, :, 2] = -0.004
    edge = np.column_stack([outline, np.zeros(count)])
    edge = solids.unit(edge)
    normals = [edge * 0.8 + solids.UP * 0.6, edge * 0.3 + solids.UP]
    normals += [edge * 0.15 * s + solids.UP for s, _ in levels[2:]]
    uvs = np.zeros((len(levels), count, 2)) if uv is None else np.repeat(np.reshape(uv, (1, 1, 2)), len(levels), 0).repeat(count, 1)
    uvs = uvs + points[..., :2] * 0.02
    solids.strip(shell, _placed(matrix, points), _placed(matrix, np.array(normals), True), uvs, True, material)
    crown = np.vstack([points[-1], [[0, 0, height + lift]]])
    faces = np.stack([np.arange(count), (np.arange(count) + 1) % count, np.full(count, count)], 1)
    ups = np.vstack([normals[-1], solids.UP[None]])
    shell.add(_placed(matrix, crown), _placed(matrix, ups, True), np.vstack([uvs[-1], uvs[-1, :1]]), faces, material)


def _polygon(sides, width, length, turn=0.0):
    angle = 2 * np.pi * (np.arange(sides) + turn) / sides
    return np.stack([np.sin(angle) * width / 2, np.cos(angle) * length / 2], 1)


def _slab(points_low, points_high, shell, material=0, uv=(0.0, 0.0)):
    """A closed prism between two like outlines, its faces flat."""
    low, high = np.asarray(points_low, float), np.asarray(points_high, float)
    count = len(low)
    middle = np.vstack([low, high]).mean(0)
    for index in range(count):
        after = (index + 1) % count
        quad = np.array([low[index], low[after], high[after], high[index]])
        _flat(shell, quad, middle, material, uv)
    _flat(shell, low, middle, material, uv)
    _flat(shell, high, middle, material, uv)


def _flat(shell, polygon, middle, material, uv):
    normal = np.zeros(3)
    for a, b in zip(polygon, np.roll(polygon, -1, axis=0)):
        normal += np.cross(a - polygon[0], b - polygon[0])
    normal = solids.unit(normal[None])[0]
    if normal @ (polygon.mean(0) - middle) < 0:
        normal = -normal
    count = len(polygon)
    faces = np.stack([np.zeros(count - 2, int), np.arange(1, count - 1), np.arange(2, count)], 1)
    uvs = np.array(uv) + (polygon - polygon[0])[:, :2] * 0.02 + (polygon - polygon[0])[:, 2:] * 0.02
    shell.add(polygon, np.repeat(normal[None], count, 0), uvs, faces, material)


# --- Lights -------------------------------------------------------------------


def _light(name, matrix, kind, color, intensity, material, outline, height, parent, detail):
    extras = {"light_type": kind, "color": color, "intensity_hint": intensity}
    node = rig.empty(name, parent, matrix=matrix, extras={**extras, "anchor": f"{name}_Anchor"})
    out = Matrix.Translation((0, 0, 0.04 if kind == "formation" else 0.02))
    rig.empty(f"{name}_Anchor", node, matrix=matrix @ out, extras=extras)
    shell = Shell()
    add_dome(shell, matrix, outline, height, 0.12, rings=1 if detail == 2 else 3)
    shell.object(f"{name}_Lens", [material], node)


def _add_bezel(shell, matrix, outline, height):
    """A frame that stands over a lens's edge, so that the lens lies in it."""
    outline = np.asarray(outline, float)
    out = solids.unit(outline)
    profile = ((0.0075, -0.004), (0.0060, height), (0.0010, height), (-0.0010, 0.0006))
    rings = np.array([np.column_stack([outline + out * wide, np.full(len(outline), z)]) for wide, z in profile])
    paint = np.full((len(outline), 2), atlas.uv(0.25, 7.05, True))
    up = np.tile(solids.UP, (len(outline), 1))
    slant = np.column_stack([out, np.zeros(len(outline))])
    for index, facing in enumerate((slant + 0.4 * up, up, -slant + 0.4 * up)):
        low, high = _placed(matrix, rings[index]), _placed(matrix, rings[index + 1])
        normal = _placed(matrix, facing, True)
        solids.strip(shell, np.array([low, high]), np.array([normal, normal]), np.array([paint, paint]), True)


# Dull, as a lens is with no current in it: linear colour, roughness
DULL_LENSES = {
    "Light_Formation": ((0.055, 0.064, 0.052), 0.60),
    "Light_White": ((0.075, 0.078, 0.082), 0.28),
}
# A lens lies this far under its frame's edge, metres
BEZEL_HEIGHT, LENS_HEIGHT = 0.0022, 0.0002


def _build_lights(groups, painted, detail):
    for name, (color, roughness) in DULL_LENSES.items():
        lens = rig.material(name).node_tree.nodes["Principled BSDF"]
        lens.inputs["Base Color"].default_value = (*color, 1)
        lens.inputs["Roughness"].default_value = roughness
    sides = 8 if detail == 2 else 20
    round_lens = _polygon(sides, 0.055, 0.055)
    long_lens = _polygon(sides, 0.030, 0.150)
    aft, forward = groups["AftBody_C"], groups["FwdFuselage_C"]
    strobe = ("strobe", WHITE, 8, "Light_White", round_lens, 0.018)
    _light("LIGHT_Strobe_Top_C", on_skin(0, -3.7, True), *strobe, aft, detail)
    strobe = ("strobe", "#ff3030", 8, "Light_Nav_Red", round_lens, 0.018)
    _light("LIGHT_Strobe_Bottom_C", on_skin(0, -3.7, False), *strobe, aft, detail)
    tail = on_skin(0, -7.70, True)
    tail_lens = _polygon(sides, 0.05, 0.09)
    _light("LIGHT_Nav_Tail_C", tail, "nav", WHITE, 2, "Light_White", tail_lens, 0.004, aft, detail)
    _add_bezel(painted, tail, tail_lens, 0.0045)
    for side, letter in ((1, "R"), (-1, "L")):
        wing = groups[f"Wing_{letter}"]
        color, material = (GREEN, "Light_Nav_Green") if side > 0 else (RED, "Light_Nav_Red")
        _light(f"LIGHT_Nav_{letter}", on_skin(side * 6.745, -5.30, True), "nav", color, 2, material, long_lens, 0.012, wing, detail)
        strip = ("formation", "#c8ffc8", 0.5, "Light_Formation")
        number = "01" if side > 0 else "02"
        fore = np.array([(-0.013, -0.20), (0.013, -0.18), (0.013, 0.20), (-0.013, 0.18)])
        _light(f"LIGHT_Formation_{letter}_{number}", on_skin(side * 0.80, 5.15, True), *strip, fore, LENS_HEIGHT, forward, detail)
        _add_bezel(painted, on_skin(side * 0.80, 5.15, True), fore, BEZEL_HEIGHT)
        number = "03" if side > 0 else "04"
        _light(f"LIGHT_Formation_{letter}_{number}", on_skin(side * 6.40, -5.55, True), *strip, fore * 0.9, LENS_HEIGHT, wing, detail)
        _add_bezel(painted, on_skin(side * 6.40, -5.55, True), fore * 0.9, BEZEL_HEIGHT)


# --- Sensors ------------------------------------------------------------------

DAS = ("das_ir", 95)
MAWS = ("maws_lws", 110)
HEXAGON = _polygon(6, 0.150, 0.180)
# The antennas' covers: long ones with their corners cut
SATCOM = _polygon(8, 0.34, 0.46, 0.5)
GPS = _polygon(8, 0.19, 0.19, 0.5)
IFF = _polygon(6, 0.13, 0.30)


def _windows():
    """name, x, y, upper, group, extras, outline."""
    rows = [
        ("SNS_DAS_Aperture_R_01", 0.50, 6.70, True, "FwdFuselage_C", DAS, "das_1"),
        ("SNS_DAS_Aperture_L_02", -0.50, 6.70, True, "FwdFuselage_C", DAS, "das_2"),
        ("SNS_DAS_Aperture_R_03", 0.75, -5.45, True, "AftBody_C", DAS, "das_3"),
        ("SNS_DAS_Aperture_L_04", -0.75, -5.45, True, "AftBody_C", DAS, "das_4"),
        ("SNS_DAS_Aperture_C_05", 0.0, 1.85, True, "FwdFuselage_C", DAS, "das_5"),
        ("SNS_DAS_Aperture_C_06", 0.0, 3.98, False, "FwdFuselage_C", DAS, "das_6"),
        ("SNS_MAWS_R_01", 6.52, -6.42, True, "Wing_R", MAWS, "maws_1"),
        ("SNS_MAWS_L_02", -6.52, -6.42, True, "Wing_L", MAWS, "maws_2"),
        ("SNS_MAWS_C_03", 0.0, -6.75, True, "AftBody_C", MAWS, "maws_3"),
    ]
    for name, x, y, upper, group, (kind, view), identity in rows:
        extras = {"sensor_type": kind, "sensor_id": identity, "fov_deg_hint": view}
        size = 0.62 if kind == "maws_lws" else 1.0
        yield name, x, y, upper, group, extras, HEXAGON * size


def _antennas():
    """What lies under covers of the skin's own paint, as `_windows` gives it."""
    fore, aft = "FwdFuselage_C", "AftBody_C"
    yield "SNS_Antenna_GPS_C", -0.21, 0.95, True, fore, {"sensor_type": "gps", "sensor_id": "gps"}, GPS
    yield "SNS_Antenna_SATCOM_C", 0.20, 0.10, True, fore, {"sensor_type": "satcom_datalink", "sensor_id": "satcom"}, SATCOM
    yield "SNS_IFF_Blade_C_01", 0.0, 0.62, True, fore, {"sensor_type": "iff", "sensor_id": "iff_top"}, IFF
    yield "SNS_IFF_Blade_C_02", 0.0, -3.30, False, aft, {"sensor_type": "iff", "sensor_id": "iff_bottom"}, IFF


def _anchor_name(name):
    for whole, short in (("DAS_Aperture", "DAS_Anchor"), ("Antenna_GPS", "GPS_Anchor"), ("Antenna_SATCOM", "SATCOM_Anchor")):
        if whole in name:
            return name.replace(whole, short)
    for kind in ("MAWS", "IRST", "EOTS", "IFF_Blade", "ESM_Fairing"):
        if kind in name:
            return name.replace(kind, f"{kind.split('_')[0]}_Anchor")
    raise KeyError(name)


def _sensor(name, matrix, extras, parent):
    anchor = _anchor_name(name)
    node = rig.empty(name, parent, matrix=matrix, extras={**extras, "anchor": anchor})
    rig.empty(anchor, node, matrix=matrix @ Matrix.Translation((0, 0, 0.02)), extras=extras)
    return node


def _build_sensors(groups, painted, root):
    """Every window is one mesh: they never move and share a material."""
    glass, metal = Shell(), Shell()
    paint = atlas.uv(0.25, 7.05, True)
    for name, x, y, upper, group, extras, outline in _windows():
        _sensor(name, on_skin(x, y, upper), extras, groups[group])
        # In a thin frame, and no higher than it
        _add_flush(painted, x, y, upper, outline * 1.10, ((1.0, -0.003), (0.985, 0.0022), (0.92, 0.0022)), paint)
        _add_flush(glass, x, y, upper, outline, ((1.0, 0.0020), (0.97, 0.0032)), (0.0, 0.0))
    for name, x, y, upper, group, extras, outline in _antennas():
        _sensor(name, on_skin(x, y, upper), extras, groups[group])
        _add_flush(painted, x, y, upper, outline, ((1.0, -0.003), (0.985, 0.0022), (0.6, 0.0026)), paint)
    _build_irst(glass, painted, groups["FwdFuselage_C"])
    _build_targeting(glass, painted, groups["FwdFuselage_C"])
    _build_air_data(metal, groups["FwdFuselage_C"])
    glass.object("SNS_Windows_C", [WINDOW], root)
    painted.object("SNS_Blades_C", [PAINT], root)
    metal.object("SNS_AirData_C", [DARK], root)


def _add_facets(glass, painted, matrix, base, top, height):
    """A window of flat panes in the thin frame that holds them."""
    count, paint = len(base), atlas.uv(0.25, 7.05, True)

    def ring(outline, up):
        return _placed(matrix, np.column_stack([outline, np.full(count, up)]))

    # Its foot runs down into the skin, which curves away under it
    _slab(ring(base * 1.10, -0.055), ring(base * 1.05, 0.005), painted, uv=paint)
    low, high = ring(base, 0.002), ring(top, height)
    _slab(low, high, painted, uv=paint)
    middle = np.vstack([low, high]).mean(0)
    after = np.roll(np.arange(count), -1)
    sides = [np.array([low[i], low[j], high[j], high[i]]) for i, j in enumerate(after)]
    for pane in (*sides, high):
        _add_pane(glass, pane, middle)


# How much of a frame shows round a pane, and how far it stands out: metres
PANE_EDGE, PANE_LIFT = 0.0055, 0.0012


def _add_pane(glass, corners, middle):
    centre = corners.mean(0)
    normal = solids.unit(np.cross(corners[1] - corners[0], corners[2] - corners[0])[None])[0]
    normal *= np.sign(normal @ (centre - middle))
    along = solids.unit(np.roll(corners, -1, 0) - corners)
    inward = np.cross(normal, along)
    inward *= np.sign(((centre - corners) * inward).sum(1))[:, None]
    before = np.roll(inward, 1, 0)
    # Mitred, so that the frame is as wide along every edge
    shift = (before + inward) / (1 + (before * inward).sum(1))[:, None]
    _flat(glass, corners + shift * PANE_EDGE + normal * PANE_LIFT, middle, 0, (0.0, 0.0))


def _build_irst(glass, painted, parent):
    """A small faceted turret ahead of the windscreen."""
    matrix = on_skin(0, 6.56, True)
    extras = {"sensor_type": "irst_eo", "sensor_id": "irst", "fov_deg_hint": 60}
    _sensor("SNS_IRST_C", matrix, extras, parent)
    base = np.array([(-0.060, -0.104), (0.060, -0.104), (0.080, 0.0), (0.044, 0.084), (-0.044, 0.084), (-0.080, 0.0)])
    _add_facets(glass, painted, matrix, base, base * 0.55 + (0, -0.030), 0.044)


# Under the nose, ahead of the nose gear's well
TARGETING_Y = 6.86


def _build_targeting(glass, painted, parent):
    """The infrared window that looks ahead and down: a cut stone, its point
    forward."""
    matrix = on_skin(0, TARGETING_Y, False)
    extras = {"sensor_type": "eo_targeting", "sensor_id": "eots", "fov_deg_hint": 70}
    _sensor("SNS_EOTS_C", matrix, extras, parent)
    base = np.array([(0, 0.235), (0.125, 0.095), (0.150, -0.050), (0.085, -0.215), (-0.085, -0.215), (-0.150, -0.050), (-0.125, 0.095)])
    top = np.array([(0, 0.075), (0.060, 0.030), (0.078, -0.045), (0.050, -0.130), (-0.050, -0.130), (-0.078, -0.045), (-0.060, 0.030)])
    _add_facets(glass, painted, matrix, base, top, 0.088)


def _build_air_data(metal, parent):
    """Ports flush with the skin, and the angle of attack's vanes."""
    places = (
        ("SNS_Pitot", 7.30, 0.04, ("R_01", "L_02"), "air_data", ("pitot_1", "pitot_2")),
        ("SNS_Static", 7.08, 0.16, ("R_03", "L_04"), "air_data", ("static_1", "static_2")),
        ("SNS_AoA_Vane", 7.16, 0.05, ("R", "L"), "aoa_vane", ("aoa_r", "aoa_l")),
    )
    for name, y, below, letters, kind, identities in places:
        for side, letter, identity in zip((1, -1), letters, identities):
            matrix = on_skin(side * (float(shape.edge_x(y)) - below), y, name == "SNS_AoA_Vane")
            extras = {"sensor_type": kind, "sensor_id": identity}
            rig.empty(f"{name}_{letter}", parent, matrix=matrix, extras=extras)
            if name == "SNS_AoA_Vane":
                add_dome(metal, matrix, _polygon(12, 0.046, 0.046), 0.003, 0.1, rings=1)
                foot = np.array([(-0.0035, -0.020), (0.0035, -0.020), (0.0015, 0.020), (-0.0015, 0.020)])
                tip = foot * (0.5, 0.55) + (0, -0.030)
                low, high = (np.column_stack([each, np.full(4, up)]) for each, up in ((foot, 0.0), (tip, 0.034)))
                _slab(_placed(matrix, low), _placed(matrix, high), metal)
                continue
            _add_port(metal, matrix, 0.020 if name == "SNS_Pitot" else 0.026)


def _add_port(metal, matrix, radius):
    """A polished plate with a hole that the air presses on."""
    around = _polygon(14, 2, 2)
    profile = ((radius, -0.003), (radius * 0.94, 0.0018), (radius * 0.30, 0.0022), (radius * 0.24, -0.006))
    out = np.column_stack([around, np.zeros(14)])
    rings = np.array([np.column_stack([around * r, np.full(14, z)]) for r, z in profile])
    normals = np.array([out + solids.UP, 0.2 * out + solids.UP, -0.4 * out + solids.UP, -out + 0.2 * solids.UP])
    uvs = rings[..., :2] * 0.02
    solids.strip(metal, _placed(matrix, rings), _placed(matrix, solids.unit(normals.reshape(-1, 3)).reshape(normals.shape), True), uvs, True)
    # The hole's floor
    _flat(metal, _placed(matrix, rings[-1]), np.array(matrix)[:3, 3] - np.array(matrix)[:3, 2], 0, (0.0, 0.0))


def _build_emitters(detail):
    """The passive receivers' fairings, on the upper drag rudders."""
    for side, letter in ((1, "R"), (-1, "L")):
        control = bpy.data.objects[f"CTRL_DragRudder_Upper_{letter}"]
        matrix = on_skin(side * 5.86, -6.52, True)
        _sensor(f"SNS_ESM_Fairing_{letter}", matrix, {"sensor_type": "esm_rwr", "sensor_id": f"esm_{letter.lower()}"}, control)
        if detail == 2:
            continue
        shell = Shell()
        add_dome(shell, matrix, _polygon(12, 0.075, 0.30), 0.014, 0.3, rings=3, uv=atlas.uv(0.25, 7.05, True))
        shell.object(f"SNS_ESM_Cover_{letter}", [PAINT], control)


# --- Radar --------------------------------------------------------------------


RADAR_Y, RADAR_Z = layout.RADOME_Y + 0.17, -0.02


def _build_radar(parent, detail):
    """The array behind the radome, on the bulkhead the radome closes on."""
    y = layout.RADOME_Y + 0.03
    count = (48, 32, 16)[detail]
    x = float(shape.edge_x(y)) * np.sin(np.linspace(-np.pi / 2, np.pi / 2, count)) * 0.985
    top, bottom = shape.upper_z(x, np.full(count, y)) - 0.012, shape.lower_z(x, np.full(count, y)) + 0.012
    bulkhead = Shell()
    rings = np.array([np.column_stack([x, np.full(count, y - 0.035), z]) for z in (top, bottom)])
    solids.strip(bulkhead, rings, np.tile([0, 1.0, 0], (2, count, 1)), np.zeros((2, count, 2)), False)
    bulkhead.object("AIRFRAME_RadarBulkhead_C", ["Bay_Primer"], parent)
    control = rig.control("Radar_Array_C", (0, RADAR_Y, RADAR_Z), (1, 0, 0), (-10, 10), "radar", "tilt_down", parent=parent)
    extras = {"sensor_type": "radar_aesa", "sensor_id": "radar"}
    rig.empty("SNS_Radar_Anchor_C", control, (0, RADAR_Y, RADAR_Z), {**extras, "fov_deg_hint": 120})
    shell = Shell()
    angle = np.linspace(0, 2 * np.pi, count, endpoint=False)
    ring = np.column_stack([0.33 * np.sin(angle), np.zeros(count), 0.27 * np.cos(angle)])
    for y_low, y_high, size in ((-0.07, 0.01, 1.0), (0.01, 0.025, 0.93)):
        low, high = ring * size + (0, RADAR_Y + y_low, RADAR_Z), ring * size + (0, RADAR_Y + y_high, RADAR_Z)
        _slab(low, high, shell)
    node = shell.object("SNS_Radar_Array_C", [DARK], control)
    for key, value in {**extras, "anchor": "SNS_Radar_Anchor_C"}.items():
        node[key] = value


# --- Hardpoints ---------------------------------------------------------------

HARDPOINTS = (
    # group, name, x, y, height, half length fore, aft, half width
    ("CenterBody_C", "Fuse_C_01", "fuselage", 0.0, -1.3, 0.22, 0.75, 0.75, 0.04),
)
# On the wing's skin, where the app hangs a pylon of `stores.glb`
WING_STORE_KINDS = "aam_long_range,aam_short_range,gbu_small,fuel_tank,cruise_missile"


def _build_wing_hardpoints(groups):
    for index, (x, y) in enumerate(layout.WING_HARDPOINTS, 1):
        for side, letter in ((1, "R"), (-1, "L")):
            name = f"Wing_{letter}_{index:02d}"
            rig.empty(
                f"HP_{name}", groups[f"Wing_{letter}"], (side * x, y, float(shape.lower_z(x, y))),
                {"hp_id": name.lower(), "hp_kind": "wing", "has_pylon": False, "pylon_object": "", "loaded_store": "",
                 "store_kinds": WING_STORE_KINDS},
            )


def _build_hardpoints(groups, detail):
    for group, name, kind, x, y, height, fore, aft, half_width in HARDPOINTS:
        z = float(shape.lower_z(x, y)) - height
        extras = {
            "hp_id": name.lower(), "hp_kind": kind, "has_pylon": True,
            "pylon_object": f"PYLON_{name}", "pylon_height_m": height,
        }
        hardpoint = rig.empty(f"HP_{name}", groups[group], (x, y, z), extras)
        pylon = rig.empty(f"PYLON_{name}", hardpoint, (x, y, z), {"visible_default": False})
        shell = Shell()
        _add_pylon(shell, x, y, z, fore, aft, half_width, detail)
        for along in (0.25, -0.25):
            low = np.array([(-0.13, -0.015), (0.13, -0.015), (0.13, 0.015), (-0.13, 0.015)])
            _slab(
                np.column_stack([low + (x, y + along), np.full(4, z - 0.06)]),
                np.column_stack([low * (0.3, 1) + (x, y + along), np.full(4, z + 0.03)]),
                shell, 1,
            )
        shell.object(f"PYLON_{name}_Body", [PAINT, DARK], pylon)["visible_default"] = False


def _add_pylon(shell, x, y, z, fore, aft, half_width, detail):
    """A blade with a pointed nose and tail, its top buried in the skin."""
    count = (15, 9, 5)[detail]
    along = np.linspace(-1, 1, count)
    width = half_width * (1 - np.abs(along) ** 3)
    right = np.stack([x + width, y + np.where(along > 0, along * fore, along * aft)], 1)
    loop = np.vstack([right, right[::-1][1:-1] * (-1, 1) + (2 * x, 0)])
    # The foot is shorter than the root: the nose and the tail are raked
    foot = np.column_stack([loop[:, 0], y + (loop[:, 1] - y) * 0.86, np.full(len(loop), z)])
    root = np.column_stack([loop, shape.lower_z(loop[:, 0], loop[:, 1]) + 0.012])
    out, _ = solids.outward(np.column_stack([loop, np.zeros(len(loop))])[::-1], True)
    out = out[::-1]
    if (out * (np.column_stack([loop, np.zeros(len(loop))]) - (x, y, 0))).sum() < 0:
        out = -out
    uvs = np.array([atlas.uv(loop[:, 0], loop[:, 1], False), atlas.uv(loop[:, 0] + 0.2, loop[:, 1], False)])
    solids.strip(shell, np.array([root, foot]), np.array([out, out]), uvs, True)
    _flat(shell, foot, foot.mean(0) + (0, 0, 1), 0, uvs[1, 0])


def _build_wingtips(groups):
    for side, letter in ((1, "R"), (-1, "L")):
        z = float(shape.chine_z(6.8, -6.0))
        rig.empty(f"FX_Wingtip_{letter}", groups[f"Wing_{letter}"], (side * 6.8, -6.15, z), {"fx_kind": "wingtip_vortex"})


def build(groups, root, detail):
    """Everything that stands on the skin."""
    painted = Shell()
    _build_lights(groups, painted, detail)
    _build_sensors(groups, painted, root)
    _build_emitters(detail)
    _build_radar(groups["FwdFuselage_C"], detail)
    _build_hardpoints(groups, detail)
    _build_wing_hardpoints(groups)
    _build_wingtips(groups)
    x = float(shape.edge_x(6.70))
    rig.empty("HINGE_Probe_R", groups["FwdFuselage_C"], matrix=rig.frame((x, 6.70, 0), (0, 1, 0)))
