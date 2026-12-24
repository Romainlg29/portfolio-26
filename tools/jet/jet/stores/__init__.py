"""What the jet carries, and the trolley the small stores come on.

All of them are made up. Each is modelled at the origin with its lugs there,
hanging along -Z and pointing along +Y, so that an app puts one on a hardpoint
as it is. A pylon hangs from a wing's hardpoint the same way, and holds the
hardpoint of its own store. The trolley stands on the ground at the origin.
"""

from .. import rig
from ..gear import finish, kit, materials, parts
from . import cruise_missile, fuel_tank, pylon, small, trolley
from .pieces import LUG_DROP

BAY_KINDS = "aam_long_range,aam_short_range,gbu_small"
WING_KINDS = f"{BAY_KINDS},fuel_tank,cruise_missile"

# name: its `store_kind`, its mass, what models it
STORES = {
    "Missile_LongRange": ("aam_long_range", 160, small.long_range),
    "Missile_ShortRange": ("aam_short_range", 90, small.short_range),
    "Bomb_Small": ("gbu_small", 130, small.bomb),
    "Fuel_Tank": ("fuel_tank", 1100, fuel_tank.build),
    "Cruise_Missile": ("cruise_missile", 1000, cruise_missile.build),
    "Pylon": ("pylon", 110, pylon.build),
    "Trolley": ("trolley", 95, trolley.trolley),
}


def _hardpoint(name, node, height, kind, stores):
    """Where a store's lugs go on what carries it."""
    rig.empty(
        name, node, (0, 0, height),
        {"hp_id": kind, "hp_kind": kind, "has_pylon": False, "pylon_object": "", "loaded_store": "",
         "store_kinds": stores},
    )


def build(root, detail=0):
    """Every store under a root, each its own node at the origin."""
    level = parts.Level(detail)
    kit.chamfer(detail == 0)
    for name, (kind, mass, make) in STORES.items():
        geometry, numbers = make(level)
        node = rig.empty(f"STORE_{name}", root, extras={"store_kind": kind, "mass_kg": mass, **numbers})
        body = kit.place(f"STORE_{name}_Body", geometry, node)
        finish.shade_alone(body, detail)
        if name == "Trolley":
            _hardpoint("HP_Trolley_C", node, trolley.CRADLE_AXIS_Z + trolley.CRADLE_RADIUS + LUG_DROP, kind, BAY_KINDS)
        elif name == "Pylon":
            _hardpoint("HP_Pylon_C", node, -pylon.HEIGHT, kind, WING_KINDS)

    materials.dress()
