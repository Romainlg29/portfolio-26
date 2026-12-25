"""Landing gear, its wells, the weapon bay, the gun and the clips that move them."""

import bpy

from . import bay, chocks, clips, doors, finish, gun, kit, links, main, materials, nose, wells


def build(root, detail=0):
    """Make the module's parts under a root node at a level of detail."""
    links.clear()
    kit.chamfer(detail == 0)
    forward, centre = (_group(root, name) for name in ("AIRFRAME_FwdFuselage_C", "AIRFRAME_CenterBody_C"))
    wells.build(forward, centre, detail)
    bay.build(forward, detail)
    main.build(centre, detail)
    nose.build(forward, detail)
    chocks.build(root, detail)
    gun.build(forward, detail)
    doors.build(forward, centre, detail)
    finish.shade(root, detail)
    materials.dress()
    materials.fit_primer(root, finish.is_own)
    clips.build()


def _group(root, name):
    """The airframe's group the reference puts a part under, or the root."""
    found = bpy.data.objects.get(name)
    return found if found else root
