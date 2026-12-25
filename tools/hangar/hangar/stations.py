"""Where the visitor's camera stands for each view.

Blender's frame here, glTF's in the file. `motion` is how far the eye may move
each way for a pointer or a tilt, in the camera's own right, up and forward,
while it keeps looking at the target.
"""

import json
import math
from dataclasses import dataclass

from mathutils import Vector

from . import monitors
from .layout import DESK, FLOOR_Z, from_view

ASPECTS = {"wide": 16 / 9, "portrait": 9 / 19.5}


@dataclass(frozen=True)
class Framing:
    eye: Vector
    target: Vector
    fov: float
    motion: tuple


@dataclass(frozen=True)
class Station:
    state: str
    wide: Framing
    portrait: Framing


def _before_screen(name, share_across, share_up, fov, aspect):
    """Square to a screen, so far that it takes at most these shares of the picture."""
    face = DESK @ monitors.face_matrix(name)
    width, height = monitors.SCREEN_SIZE
    slope = math.tan(math.radians(fov / 2))
    away = max(height / share_up, width / share_across / aspect) / (2 * slope)
    eye = face @ Vector((0, 0, away))
    return Framing(eye, face.translation, fov, (0.02, 0.02, 0.03))


def _screen_station(name):
    return Station(
        "lit",
        _before_screen(name, 0.9, 0.80, 32.0, ASPECTS["wide"]),
        _before_screen(name, 0.92, 0.80, 40.0, ASPECTS["portrait"]),
    )


STATIONS = {
    "desk": Station(
        "lit",
        Framing(from_view(0, 0, 1.42), from_view(0, 10, 1.42), 31.5, (0.18, 0.08, 0.15)),
        Framing(from_view(-0.62, -0.95, 1.66), from_view(-0.10, 10, 1.92), 53.0, (0.10, 0.08, 0.10)),
    ),
    "console": Station(
        "lit",
        Framing(from_view(-0.30, 1.05, 1.32), from_view(-0.27, 3.0, 1.135), 35.0, (0.06, 0.05, 0.06)),
        Framing(from_view(-0.56, -0.70, 1.42), from_view(-0.50, 3.0, 1.10), 50.0, (0.04, 0.05, 0.05)),
    ),
    "screen-left": _screen_station("Left"),
    "screen-right": _screen_station("Right"),
    "jet": Station(
        "lit",
        Framing(from_view(1.8, 3.9, 1.45), from_view(1.85, 14.0, 1.60), 37.0, (0.9, 0.35, 0.6)),
        Framing(Vector((-3.0, 20.4, -0.65)), Vector((-0.45, 0, 0.15)), 60.0, (0.6, 0.35, 0.5)),
    ),
    # Low behind the nose gear, looking up between the doors
    "jet-bay": Station(
        "lit",
        Framing(Vector((-0.75, 5.6, -2.05)), Vector((-0.75, 1.5, -0.95)), 50.0, (0.12, 0.06, 0.10)),
        Framing(Vector((-0.60, 5.9, -2.05)), Vector((-0.05, 1.5, -1.45)), 66.0, (0.08, 0.05, 0.08)),
    ),
    # Over the wing, from the nozzles to the tunnel. Upright the two stand one
    # over the other, seen from above the jet's back
    "jet-rear": Station(
        "lit",
        Framing(Vector((-8.6, -4.6, 2.3)), Vector((0.2, -9.7, -0.35)), 38.0, (0.9, 0.35, 0.6)),
        Framing(Vector((-1.2, -1.3, 3.7)), Vector((-0.1, -10.0, -0.6)), 62.0, (0.5, 0.3, 0.5)),
    ),
    # Abeam of the exhausts, from the nozzles to the tunnel's mouth. Upright,
    # from over the right: abeam, a phone holds neither end
    "jet-flames": Station(
        "lit",
        Framing(Vector((-8.2, -10.4, 0.9)), Vector((0.0, -9.9, -0.25)), 36.0, (0.6, 0.3, 0.4)),
        Framing(Vector((1.2, -2.8, 3.4)), Vector((-0.25, -9.4, -0.5)), 64.0, (0.4, 0.25, 0.3)),
    ),
    # Behind, off the left flame: into both nozzles, with the flames whole down
    # to the mouth. Upright, from over them
    "jet-nozzles": Station(
        "lit",
        Framing(Vector((-5.0, -11.7, -0.3)), Vector((0.1, -9.3, -0.1)), 44.0, (0.2, 0.12, 0.15)),
        Framing(Vector((0.0, -12.0, 3.3)), Vector((0.0, -9.0, -0.3)), 66.0, (0.15, 0.1, 0.1)),
    ),
    "doors": Station(
        "daylight",
        Framing(from_view(0, 0, 1.42), from_view(0, 10, 1.42), 31.5, (0.18, 0.08, 0.15)),
        Framing(from_view(-0.02, -0.45, 1.60), from_view(1.05, 10, 2.05), 53.0, (0.10, 0.08, 0.10)),
    ),
    "cockpit": Station(
        "lit",
        Framing(Vector((0, 3.62, 1.02)), Vector((0, 4.70, 0.80)), 62.0, (0.05, 0.04, 0.05)),
        Framing(Vector((0, 3.55, 1.03)), Vector((0, 4.70, 0.74)), 84.0, (0.03, 0.03, 0.04)),
    ),
}


def _gltf(point):
    return [round(point.x, 4), round(point.z, 4), round(-point.y, 4)]


def _framing(framing, aspect):
    right, up, forward = framing.motion
    return {
        "position": _gltf(framing.eye),
        "target": _gltf(framing.target),
        "fov": framing.fov,
        "aspect": round(aspect, 4),
        "motion": {"right": right, "up": up, "forward": forward},
    }


def write(path):
    views = {
        name: {
            "state": station.state,
            **{shape: _framing(getattr(station, shape), aspect) for shape, aspect in ASPECTS.items()},
        }
        for name, station in STATIONS.items()
    }
    document = {
        "units": "metres, glTF axes, the jet's origin at 0, vertical field of view in degrees",
        "floorY": FLOOR_Z,
        "motion": "how far the eye may move each way along the camera's axes, still facing the target",
        "views": views,
    }
    path.write_text(json.dumps(document, indent=2) + "\n")
