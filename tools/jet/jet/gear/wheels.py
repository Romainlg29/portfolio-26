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


# Across a groove: where in its width, and whether at its floor
GROOVE = ((-0.5, 0), (-0.32, 1), (0.32, 1), (0.5, 0))

MAIN = WheelSize(0.292, 0.112, 0.172, (-0.066, -0.024, 0.024, 0.066), 9, 18, 0.008)
NOSE = WheelSize(0.232, 0.062, 0.128, (-0.021, 0.021), 8, 8, 0.006)


def tire(size, level):
    """A ribbed tyre with a flat foot on the ground."""
    segments = {0: 56, 1: 30, 2: 14}[level.detail]
    if size.tire_radius < 0.25:
        segments = {56: 44, 30: 24}.get(segments, segments)
    body = kit.lathe(_tire_profile(size, level), "Rubber", segments, lambda v: _loaded(v, size), 42)
    if not level.fine:
        return body
    return kit.join([body, _sidewall_marks(size)])


def _crown(size, x):
    return size.tire_radius - 0.010 * np.abs(x / size.half_width) ** 2.6


def _tire_profile(size, level):
    w, radius, rim = size.half_width, size.tire_radius, size.rim_radius
    deep = radius - rim
    groove_width, groove_depth = 0.0075, 0.0065
    tread = []
    if level.fair:
        for g in size.grooves:
            for offset, depth in GROOVE if level.fine else GROOVE[::2]:
                x = g + offset * groove_width
                tread.append((x, _crown(size, x) - depth * groove_depth))
    else:
        tread = [(x, _crown(size, x)) for x in (-0.5 * w, 0.5 * w)]
    side = [
        (0.80 * w, radius - 0.007), (0.905 * w, radius - 0.021), (0.965 * w, radius - 0.30 * deep),
        (1.0 * w, radius - 0.50 * deep), (0.985 * w, radius - 0.70 * deep), (0.90 * w, radius - 0.86 * deep),
        (0.80 * w, rim + 0.006), (0.76 * w, rim - 0.006),
    ]
    if level.fine:
        # A raised buffing rib moulded round the side
        side[3:3] = [(0.998 * w, radius - 0.325 * deep), (1.0 * w, radius - 0.36 * deep),
                     (0.980 * w, radius - 0.38 * deep)]
    elif level.fair:
        side = [side[index] for index in (0, 1, 3, 5, 7)]
    else:
        side = [side[index] for index in (1, 3, 7)]
    return [(-x, r) for x, r in side[::-1]] + tread + side


def _loaded(vertices, size):
    """The foot pressed flat and the sides bulged above it."""
    out = vertices.copy()
    radius = np.hypot(out[:, 0], out[:, 1])
    angle = np.arctan2(out[:, 1], -out[:, 0])
    high = np.clip((radius - size.rim_radius) / (size.tire_radius - size.rim_radius), 0, 1)
    out[:, 2] *= 1 + 0.07 * np.exp(-((angle / 0.36) ** 2)) * np.sin(np.pi * high ** 0.8)
    out[:, 0] = np.maximum(out[:, 0], -size.axle_height)
    return out


def _sidewall_marks(size):
    """Moulded characters round the side, too small to read as any."""
    radius = size.tire_radius - 0.60 * (size.tire_radius - size.rim_radius)
    marks = []
    random = np.random.default_rng(4)
    pattern = ((0.25, 9), (1.9, 6), (3.6, 12), (5.3, 5))
    for start, count in pattern:
        for index in range(count):
            if random.random() < 0.12:
                continue
            angle = start + index * 0.0135 / radius
            bar = kit.box((0.0125, 0.0035 + 0.003 * random.integers(0, 2), 0.0022), "Rubber", 0.0)
            turn = kit.along(
                (radius * np.cos(angle), radius * np.sin(angle), size.half_width * 0.998),
                (0, 0, 1), (np.cos(angle), np.sin(angle), 0),
            )
            marks.append(bar.at(turn))
    return kit.join(marks)


def wheel(size, level, brakes):
    """A forged wheel: a white rim, a windowed web, tie bolts and a hub."""
    rim, w = size.rim_radius, size.half_width * 0.80
    lip = rim + 0.016
    barrel = [
        (-w - 0.010, lip), (-w, lip), (-w + 0.004, rim + 0.002), (-w * 0.45, rim - 0.022), (w * 0.45, rim - 0.022),
        (w - 0.004, rim + 0.002), (w, lip), (w + 0.010, lip), (w + 0.012, lip - 0.008), (w * 0.72, rim - 0.018),
        (w * 0.40, rim - 0.034), (-w * 0.40, rim - 0.034), (-w * 0.72, rim - 0.016), (-w - 0.012, lip - 0.008),
        (-w - 0.010, lip),
    ]
    if not level.fair:
        barrel = [barrel[index] for index in (0, 3, 4, 7, 9, 12, 0)]
    shell = kit.lathe(barrel, "Gear_White", {0: 40 if size.tire_radius > 0.25 else 34, 1: 24, 2: 10}[level.detail], crease_degrees=40)
    return kit.join([shell, _web(size, level), _hub(size, level), _rotors(size, level) if brakes and level.fair else None])


def _web(size, level):
    rim, w = size.rim_radius, size.half_width * 0.80
    outer, inner = rim - 0.030, rim * 0.42
    z = w * 0.42
    if not level.fair:
        return kit.lathe([(z, outer), (z + 0.002, 0)], "Wheel_Alloy", 10)
    pitch = 2 * np.pi / size.windows
    holes = [
        kit.rounded(_window(inner + 0.012, outer - 0.016, index * pitch, pitch * 0.30), 0.008, 2 if level.fine else 0, closed=True)
        for index in range(size.windows)
    ]
    web = kit.prism(kit.circle(outer, {0: 32, 1: 18}[level.detail]), 0.016, "Wheel_Alloy", holes, 0.003).moved(z=z)
    made = [web]
    if level.fine:
        made.append(parts.bolt_circle((0, 0, z + 0.008), (0, 0, 1), outer - 0.007, size.bolts, 0.0052, washer=False))
        ribs = [
            kit.box((outer - inner - 0.012, 0.007, 0.018), "Wheel_Alloy", 0).at(
                kit.along(
                    ((outer + inner) / 2 * np.cos(a), (outer + inner) / 2 * np.sin(a), z + 0.010), (0, 0, 1),
                    (np.cos(a), np.sin(a), 0),
                )
            )
            for a in (np.arange(size.windows) + 0.5) * pitch
        ]
        made += ribs
        made.append(_valve(outer, z))
    return kit.join(made)


def _window(inner, outer, angle, half):
    corners = [(inner, -half * 0.9), (outer, -half), (outer, 0), (outer, half), (inner, half * 0.9)]
    return [(r * np.cos(angle + a), r * np.sin(angle + a)) for r, a in corners]


def _valve(radius, z):
    points = [(radius * 0.93, 0.004, z), (radius * 0.93, 0.004, z + 0.026)]
    return kit.join([kit.tube(points, 0.0028, "Metal_Steel", 6), parts.bolt(points[1], (0, 0, 1), 0.004)])


def _hub(size, level):
    r, w = size.rim_radius * 0.42, size.half_width * 0.80
    z = w * 0.42
    profile = [
        (-w * 0.9, r * 0.75), (-w * 0.9, r * 0.98), (z - 0.004, r * 1.02), (z + 0.016, r * 1.02), (z + 0.020, r * 0.92),
        (z + 0.028, r * 0.86), (z + 0.030, r * 0.70), (z + 0.046, r * 0.66), (z + 0.050, r * 0.56), (z + 0.050, 0.0),
    ]
    if not level.fair:
        return kit.lathe([(z, r), (z + 0.045, r * 0.7), (z + 0.045, 0)], "Wheel_Alloy", 6)
    cap = kit.lathe(profile, "Wheel_Alloy", level.round(20))
    made = [cap]
    if level.fine:
        made.append(parts.bolt_circle((0, 0, z + 0.027), (0, 0, 1), r * 0.80, 8, 0.0045, start=0.2, washer=False))
        made.append(kit.lathe([(z + 0.046, r * 0.44), (z + 0.060, r * 0.42), (z + 0.060, 0)], "Metal_Steel", 6, crease_degrees=40))
        made.append(kit.lathe([(z + 0.055, r * 0.25), (z + 0.066, r * 0.25), (z + 0.066, 0)], "Metal_Steel", 14))
    return kit.join(made)


def _rotors(size, level):
    """Carbon discs that turn with the wheel, seen through its windows."""
    outer, inner = size.rim_radius - 0.040, size.rim_radius * 0.50
    made = []
    for index in range(2 if level.fine else 1):
        z = -0.030 + index * 0.024
        disc = [(z, inner), (z, outer), (z + 0.013, outer), (z + 0.013, inner), (z, inner)]
        made.append(kit.lathe(disc, "Brake_Carbon", level.round(28)))
    return kit.join(made)
