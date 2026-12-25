"""Tyres and wheels, about Z with +Z the outboard face and +X up."""

from dataclasses import dataclass

import numpy as np

from . import kit, parts


@dataclass(frozen=True)
class WheelSize:
    """A wheel's dimensions, metres."""

    tire_radius: float
    half_width: float
    rim_radius: float
    grooves: tuple
    windows: int
    bolts: int
    # How far the load presses the tyre's foot in
    deflection: float

    @property
    def axle_height(self):
        """The axle above the ground."""
        return self.tire_radius - self.deflection

    @property
    def gauge(self):
        """How much stouter its metal is than a small wheel's."""
        return max(self.rim_radius / 0.172, 1.0)


# Across a groove: where in its width, and whether at its floor
GROOVE = ((-0.5, 0), (-0.32, 1), (0.32, 1), (0.5, 0))

MAIN = WheelSize(0.410, 0.145, 0.240, (-0.086, -0.031, 0.031, 0.086), 9, 18, 0.018)
NOSE = WheelSize(0.275, 0.063, 0.152, (-0.022, 0.022), 8, 8, 0.012)


def tire(size, level):
    """A ribbed tyre with a flat foot on the ground."""
    segments = {0: 52, 1: 28, 2: 20}[level.detail]
    if size is NOSE:
        segments = {52: 38, 28: 22, 20: 16}.get(segments, segments)
    body = kit.lathe(_tire_profile(size, level), "Rubber", segments, lambda v: _loaded(v, size), 42)
    if not level.fine:
        return body
    return kit.join([body, _sidewall_marks(size)])


def _crown(size, x):
    return size.tire_radius - 0.010 * np.abs(x / size.half_width) ** 2.6


def _tire_profile(size, level):
    w, radius, rim = size.half_width, size.tire_radius, size.rim_radius
    deep = radius - rim
    groove_width, groove_depth = 0.0052 + 0.026 * w, 0.0075
    tread = []
    if level.fair:
        for g in size.grooves:
            for offset, depth in GROOVE if level.fine else GROOVE[::2]:
                x = g + offset * groove_width
                tread.append((x, _crown(size, x) - depth * groove_depth))
    else:
        tread = [(x, _crown(size, x)) for x in (-0.55 * w, 0.55 * w)]
    side = [
        (0.80 * w, radius - 0.007), (0.905 * w, radius - 0.021), (0.965 * w, radius - 0.30 * deep),
        (1.0 * w, radius - 0.50 * deep), (0.985 * w, radius - 0.70 * deep), (0.90 * w, radius - 0.86 * deep),
        (0.80 * w, rim + 0.006), (0.76 * w, rim - 0.006),
    ]
    plain = [side[index] for index in ((0, 1, 3, 5, 7) if level.fair else (0, 2, 3, 7))]
    if level.fine:
        # A raised buffing rib moulded round the outer side
        side[3:3] = [(0.998 * w, radius - 0.325 * deep), (1.0 * w, radius - 0.36 * deep),
                     (0.980 * w, radius - 0.38 * deep)]
    else:
        side = plain
    return [(-x, r) for x, r in plain[::-1]] + tread + side


def _loaded(vertices, size):
    """The foot pressed flat and the sides bulged above it."""
    out = vertices.copy()
    radius = np.hypot(out[:, 0], out[:, 1])
    angle = np.arctan2(out[:, 1], -out[:, 0])
    high = np.clip((radius - size.rim_radius) / (size.tire_radius - size.rim_radius), 0, 1)
    out[:, 2] *= 1 + 0.055 * np.exp(-((angle / 0.42) ** 2)) * np.sin(np.pi * high ** 0.8)
    out[:, 0] = np.maximum(out[:, 0], -size.axle_height)
    return out


def _sidewall_marks(size):
    """Moulded characters round the side, too small to read as any."""
    radius = size.tire_radius - 0.60 * (size.tire_radius - size.rim_radius)
    marks = []
    random = np.random.default_rng(4)
    pattern = ((0.25, 7), (1.9, 4), (3.6, 9))
    for start, count in pattern:
        for index in range(count):
            if random.random() < 0.12:
                continue
            angle = start + index * 0.0165 / radius
            bar = kit.box((0.022, 0.0045 + 0.004 * random.integers(0, 2), 0.0034), "Rubber", 0.0)
            turn = kit.along(
                (radius * np.cos(angle), radius * np.sin(angle), size.half_width * 0.998),
                (0, 0, 1), (np.cos(angle), np.sin(angle), 0),
            )
            marks.append(bar.at(turn))
    return kit.join(marks)


def wheel(size, level, brakes):
    """A forged wheel: a white rim, a windowed web, tie bolts and a hub."""
    rim, w, g = size.rim_radius, size.half_width * 0.80, size.gauge
    lip = rim + 0.016 * g
    barrel = [
        (-w - 0.010 * g, lip), (-w, lip), (-w + 0.004 * g, rim + 0.002), (-w * 0.45, rim - 0.022 * g), (w * 0.45, rim - 0.022 * g),
        (w - 0.004 * g, rim + 0.002), (w, lip), (w + 0.010 * g, lip), (w + 0.012 * g, lip - 0.008 * g), (w * 0.72, rim - 0.018 * g),
        (w * 0.40, rim - 0.034 * g), (-w * 0.40, rim - 0.034 * g), (-w * 0.72, rim - 0.016 * g), (-w - 0.012 * g, lip - 0.008 * g),
        (-w - 0.010 * g, lip),
    ]
    if not level.fair:
        barrel = [barrel[index] for index in (1, 6, 9, 13, 1)]
    else:
        # What the tyre covers
        barrel = [barrel[1]] + barrel[6:14] + barrel[1:2]
    sides = {0: 42 if size is MAIN else 30, 1: 22, 2: 14}[level.detail]
    shell = kit.lathe(barrel, "Gear_White", sides, crease_degrees=40)
    has_rotors = brakes and level.fair
    return kit.join([shell, _web(size, level), _hub(size, level, brakes), _rotors(size, level) if has_rotors else None])


def _web(size, level):
    rim, w, g = size.rim_radius, size.half_width * 0.80, size.gauge
    outer, inner = rim - 0.030 * g, rim * 0.42
    z = w * 0.42
    if not level.fair:
        return kit.lathe([(z, outer), (z + 0.002, 0)], "Wheel_Alloy", 14)
    pitch = 2 * np.pi / size.windows
    holes = [
        kit.rounded(_window(inner + 0.012 * g, outer - 0.016 * g, index * pitch, pitch * 0.30), 0.010 * g,
                    1 if level.fine else 0, closed=True)
        for index in range(size.windows)
    ]
    web = kit.prism(kit.circle(outer, {0: 32, 1: 18}[level.detail]), 0.016 * g, "Wheel_Alloy", holes, 0.003 * g).moved(z=z)
    made = [web]
    if level.fine:
        made += _creep_marks(size)
        made.append(parts.bolt_circle((0, 0, z + 0.008 * g), (0, 0, 1), outer - 0.007 * g, size.bolts, 0.0052 * g, washer=False))
        for a in (np.arange(size.windows) + 0.5) * pitch:
            out = np.array((np.cos(a), np.sin(a), 0))
            rib = kit.box((outer - inner - 0.012 * g, 0.007 * g, 0.018 * g), "Wheel_Alloy", 0)
            made.append(rib.at(kit.along(out * (outer + inner) / 2 + (0, 0, z + 0.010 * g), (0, 0, 1), out)))
        made.append(_valve(outer, z))
    return kit.join(made)


def _creep_marks(size):
    """Painted across the rim's lip, to show whether the tyre has slipped round it."""
    lip = size.rim_radius + 0.016 * size.gauge
    face = size.half_width * 0.80 + 0.010 * size.gauge
    made = []
    for angle in np.radians((35, 155, 275)):
        out = np.array((np.cos(angle), np.sin(angle), 0))
        mark = kit.box((0.012 * size.gauge, 0.011 * size.gauge, 0.004), "Gear_White", 0).tinted((1.0, 0.09, 0.06))
        made.append(mark.at(kit.along(out * (lip - 0.004) + (0, 0, face), (0, 0, 1), out)))
    return made


def _window(inner, outer, angle, half):
    corners = [(inner, -half * 0.9), (outer, -half), (outer, 0), (outer, half), (inner, half * 0.9)]
    return [(r * np.cos(angle + a), r * np.sin(angle + a)) for r, a in corners]


def _valve(radius, z):
    points = [(radius * 0.93, 0.004, z), (radius * 0.93, 0.004, z + 0.026)]
    return kit.join([kit.tube(points, 0.0028, "Metal_Steel", 6), parts.bolt(points[1], (0, 0, 1), 0.004)])


def _hub(size, level, brakes):
    r, w, g = size.rim_radius * 0.42, size.half_width * 0.80, size.gauge
    z = w * 0.42
    # Behind a brake it stops short of the housing, which does not turn
    back = -0.020 if brakes else -w * 0.9
    profile = [
        (back, r * 0.75), (back, r * 0.98), (z - 0.004, r * 1.02), (z + 0.016 * g, r * 1.02), (z + 0.020 * g, r * 0.92),
        (z + 0.028 * g, r * 0.86), (z + 0.030 * g, r * 0.70), (z + 0.046 * g, r * 0.66), (z + 0.050 * g, r * 0.56), (z + 0.050 * g, 0.0),
    ]
    if not level.fair:
        cap = kit.lathe([(z, r), (z + 0.045 * g, r * 0.7), (z + 0.045 * g, 0)], "Wheel_Alloy", 6)
        if brakes:
            return cap
        # An axle, or a twin's hubs would hang free of the leg
        return kit.join([cap, kit.lathe([(-size.half_width, r), (z, r)], "Wheel_Alloy", 6)])
    made = [kit.lathe(profile, "Wheel_Alloy", level.round(20 if g == 1 else 26))]
    if level.fine:
        made.append(parts.bolt_circle((0, 0, z + 0.027 * g), (0, 0, 1), r * 0.80, 8, 0.0045 * g, start=0.2, washer=False))
        made.append(kit.lathe([(z + 0.046 * g, r * 0.44), (z + 0.060 * g, r * 0.42), (z + 0.060 * g, 0)], "Metal_Steel", 6, crease_degrees=40))
        made.append(kit.lathe([(z + 0.055 * g, r * 0.25), (z + 0.066 * g, r * 0.25), (z + 0.066 * g, 0)], "Metal_Steel", 14))
    return kit.join(made)


def _rotors(size, level):
    """Carbon discs that turn with the wheel, seen through its windows."""
    outer, inner = size.rim_radius - 0.040 * size.gauge, size.rim_radius * 0.50
    made = []
    for index in range(2 if level.fine else 1):
        z = -0.018 + index * 0.027
        disc = [(z, inner), (z, outer), (z + 0.017, outer), (z + 0.017, inner), (z, inner)]
        made.append(kit.lathe(disc, "Brake_Carbon", level.round(28)))
    return kit.join(made)
