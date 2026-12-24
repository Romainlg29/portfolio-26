"""One mesh for what never moves apart: a draw call a material, not a part."""

import bpy
import numpy as np

from ..cockpit import occlusion

# What becomes one, and its name. The docs tell the skin's parts by the first word
FIXED = {
    "AIRFRAME_EngineBay_C": (
        "AIRFRAME_Duct_",
        "AIRFRAME_NozzleSeal_",
        "AIRFRAME_NozzleTrough_",
        "AIRFRAME_NozzleSoot_",
    ),
    "NOZ_Core_C": ("NOZ_Face_", "NOZ_FlameHolder_", "ENG_Face_"),
}


def fixed(root):
    """Join both sides' fixed parts, which all stand right under the root."""
    for name, prefixes in FIXED.items():
        nodes = [node for node in root.children if node.type == "MESH" and node.name.startswith(prefixes)]
        for node in nodes:
            # A part without shades would come out of the join black
            if occlusion.LAYER not in node.data.color_attributes:
                occlusion.paint(node.data, np.ones(len(node.data.vertices)))
        bpy.ops.object.select_all(action="DESELECT")
        for node in nodes:
            node.select_set(True)
        bpy.context.view_layer.objects.active = nodes[0]
        bpy.ops.object.join()
        nodes[0].name = nodes[0].data.name = name
