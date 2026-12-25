"""How much of the open the floor sees: what darkens its reflections.

Two reaches in one map. The near one ties down what touches the floor. The far
one is the jet's alone: its belly hangs as high as the near one reaches, so
without it the floor under the jet would shine like the floor beside it.
"""

import bpy

from . import lightmap, states

NAME = "floor_ao"
NEAR_METERS = 1.5
JET_METERS = 2.7
LAYOUT = lightmap.Map(NAME, 1024, 2048, 64, True)


def _within(nodes, reach, share):
    bpy.context.scene.world.light_settings.distance = reach
    return lightmap.bake(nodes, LAYOUT, share, kind="AO")[..., 0].clip(0, 1)


def bake(floor, share):
    """8 bit linear texels from the top row down: 255 is open."""
    # A visitor sees the floor at a slant, and in it what stands low: near things hide more
    near = _within(floor, NEAR_METERS, share) ** 2
    with states.only_jet_over(floor):
        under_jet = _within(floor, JET_METERS, share)
    return (near * under_jet * 255 + 0.5).astype("uint8")[::-1]


def manifest():
    return {
        "file": f"{NAME}.webp", "encoding": "8 bit linear, 1 is open; same UVs as the floor's lightmap",
        "reach_m": NEAR_METERS, "jet_reach_m": JET_METERS,
    }
