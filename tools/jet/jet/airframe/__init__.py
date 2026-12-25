"""The jet's outside: skins, control surfaces, doors, canopy and fittings."""

from .. import rig
from . import body, canopy, doors, fittings, skins, textures

# What is only ever put on closed parts, or on skins seen from their own side
ONE_SIDED = (
    "Airframe_RAM_Grey", "Sensor_Window", "Light_Nav_Red", "Light_Nav_Green", "Light_White", "Light_Formation",
)


def build(root, detail=0):
    """Make the airframe under a root node at a level of detail."""
    groups = {
        name: rig.empty(f"AIRFRAME_{name}", root)
        for name in ("FwdFuselage_C", "CenterBody_C", "AftBody_C", "Wing_L", "Wing_R")
    }
    wings = {1: groups["Wing_R"], -1: groups["Wing_L"]}
    textures.attach()
    cut = skins.Skins(detail)
    body.build_body(cut, root)
    body.build_radome(cut, root)
    body.build_surfaces(cut, wings)
    doors.build_doors(cut, groups["FwdFuselage_C"], groups["CenterBody_C"])
    doors.build_airbrakes(cut, wings)
    canopy.build(cut, groups["FwdFuselage_C"])
    fittings.build(groups, root, detail)
    for name in ONE_SIDED:
        rig.material(name).use_backface_culling = True
    return groups
