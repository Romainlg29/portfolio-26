"""Second UVs, and the light baked through them.

A texel holds the light a white surface there would send back, which is the
irradiance over pi. It is written as sRGB in 8 bits, divided by the map's scale.
"""

from dataclasses import dataclass

import bpy
import numpy

LIGHTMAP_UV = "Lightmap"
PADDING_TEXELS = 2
# The brightest share of texels is cut, so that a few lamps do not cost the dark its steps
KEPT_SHARE = 0.995


@dataclass(frozen=True)
class Map:
    """One baked image and the nodes that read it."""

    name: str
    width: int
    height: int
    samples: int
    is_denoised: bool
    is_laid_by_hand: bool = False


MAPS = (
    Map("floor", 1024, 2048, 12, True, is_laid_by_hand=True),
    Map("hangar", 1024, 1024, 16, True),
    Map("desk", 1024, 1024, 32, True),
    # The panel's small lamp leaves its door speckled at fewer, and grain in its shadows at any number
    Map("cables", 1024, 512, 512, True),
)


def _charts_of(node):
    data = node.data
    face_charts = numpy.empty(len(data.polygons), dtype=numpy.int32)
    data.attributes["chart"].data.foreach_get("value", face_charts)
    laid = numpy.empty(len(data.loops) * 2, dtype=numpy.float32)
    data.attributes["chart_uv"].data.foreach_get("vector", laid)
    sizes = numpy.empty(len(data.polygons), dtype=numpy.int32)
    data.polygons.foreach_get("loop_total", sizes)
    return numpy.repeat(face_charts, sizes), laid.reshape(-1, 2).astype(numpy.float64)


def _shelves(sizes, width):
    """Rows of rectangles, tallest first. Returns corners and the height used."""
    corners = numpy.zeros_like(sizes)
    x = y = row_height = 0
    for index in numpy.lexsort((-sizes[:, 0], -sizes[:, 1])):
        wide, tall = sizes[index]
        if x + wide > width:
            x, y, row_height = 0, y + row_height, 0
        corners[index] = x, y
        x += wide
        row_height = max(row_height, tall)
    return corners, y + row_height


def _texel_sizes(extents, texels_per_meter):
    return numpy.ceil(extents * texels_per_meter).astype(int) + 1 + 2 * PADDING_TEXELS


def _best_scale(extents, width, height):
    low, high = 0.01, 4000.0
    for _ in range(34):
        middle = (low * high) ** 0.5
        sizes = _texel_sizes(extents, middle)
        fits = sizes[:, 0].max() <= width and _shelves(sizes, width)[1] <= height
        low, high = (middle, high) if fits else (low, middle)
    return low


def lay_out(nodes, width, height):
    """Pack every chart of some nodes into one image. Returns texels a metre."""
    parts = [(node, *_charts_of(node)) for node in nodes]
    keys, points = [], []
    for index, (_, charts, laid) in enumerate(parts):
        keys.append(charts.astype(numpy.int64) + index * 10_000_000)
        points.append(laid)
    unique, owner = numpy.unique(numpy.concatenate(keys), return_inverse=True)
    points = numpy.concatenate(points)
    low = numpy.full((len(unique), 2), numpy.inf)
    high = -low
    numpy.minimum.at(low, owner, points)
    numpy.maximum.at(high, owner, points)
    extents = high - low
    # On its side a tall chart wastes less of a shelf
    is_turned = extents[:, 1] > extents[:, 0]
    extents[is_turned] = extents[is_turned][:, ::-1]
    scale = _best_scale(extents, width, height)
    corners, _ = _shelves(_texel_sizes(extents, scale), width)
    local = points - low[owner]
    turned = is_turned[owner]
    local[turned] = local[turned][:, ::-1]
    placed = corners[owner] + PADDING_TEXELS + 0.5 + local * scale
    placed /= (width, height)
    first = 0
    for node, charts, _ in parts:
        _write_layer(node, placed[first : first + len(charts)])
        first += len(charts)
    return scale


def _write_layer(node, uv):
    data = node.data
    layer = data.uv_layers.get(LIGHTMAP_UV) or data.uv_layers.new(name=LIGHTMAP_UV)
    layer.uv.foreach_set("vector", uv.astype(numpy.float32).ravel())


def lay_by_hand(nodes):
    """Take the charts as they were given: already from 0 to 1."""
    for node in nodes:
        _write_layer(node, _charts_of(node)[1])


def drop_charts(nodes):
    for node in nodes:
        for name in ("chart", "chart_uv"):
            if name in node.data.attributes:
                node.data.attributes.remove(node.data.attributes[name])


def _aim(nodes, image):
    """Point the bake at an image, in every material of the nodes."""
    for material in {slot.material for node in nodes for slot in node.material_slots}:
        tree = material.node_tree
        target = tree.nodes.get("Bake Target") or tree.nodes.new("ShaderNodeTexImage")
        target.name = "Bake Target"
        target.image = image
        for node in tree.nodes:
            node.select = False
        target.select = True
        tree.nodes.active = target


def _pixels(image):
    values = numpy.empty(len(image.pixels), dtype=numpy.float32)
    image.pixels.foreach_get(values)
    return values.reshape(image.size[1], image.size[0], 4)[..., :3].copy()


def _filled(values, is_baked):
    """Spread the charts over the empty texels, for filters and small mipmaps."""
    values, known = values * is_baked[..., None], is_baked.astype(numpy.float32)
    levels = [(values, known)]
    while min(levels[-1][1].shape) > 1:
        color, weight = levels[-1]
        rows, columns = weight.shape[0] // 2 * 2, weight.shape[1] // 2 * 2
        shape = (rows // 2, 2, columns // 2, 2)
        total = weight[:rows, :columns].reshape(shape).sum(axis=(1, 3))
        summed = (color * weight[..., None])[:rows, :columns].reshape(*shape, 3).sum(axis=(1, 3))
        levels.append((summed / numpy.maximum(total, 1e-6)[..., None], (total > 0).astype(numpy.float32)))
    below = levels[-1][0]
    for color, weight in reversed(levels[:-1]):
        grown = below.repeat(2, axis=0).repeat(2, axis=1)
        grown = numpy.pad(grown, ((0, 1), (0, 1), (0, 0)), mode="edge")[: weight.shape[0], : weight.shape[1]]
        below = numpy.where(weight[..., None] > 0, color, grown)
    return below


def bake(nodes, layout, share_of_samples=1.0, kind="DIFFUSE"):
    """The light on some nodes as linear values, from the bottom row up."""
    scene = bpy.context.scene
    scene.cycles.samples = max(4, int(layout.samples * share_of_samples))
    image = bpy.data.images.new(f"bake_{layout.name}", layout.width, layout.height, alpha=True, float_buffer=True)
    image.generated_color = (0, 0, 0, 0)
    _aim(nodes, image)
    bpy.ops.object.select_all(action="DESELECT")
    for node in nodes:
        node.select_set(True)
        node.data.uv_layers.active = node.data.uv_layers[LIGHTMAP_UV]
    bpy.context.view_layer.objects.active = nodes[0]
    options = {"pass_filter": {"DIRECT", "INDIRECT"}} if kind == "DIFFUSE" else {}
    bpy.ops.object.bake(type=kind, margin=0, use_clear=True, **options)
    flat = numpy.empty(len(image.pixels), dtype=numpy.float32)
    image.pixels.foreach_get(flat)
    is_baked = flat.reshape(layout.height, layout.width, 4)[..., 3] > 0.5
    values = _filled(_pixels(image), is_baked)
    bpy.data.images.remove(image)
    if layout.is_denoised:
        from . import denoise

        values = denoise.denoised(values)
    return numpy.maximum(values, 0)


def encoded(values):
    """8 bit sRGB texels from the top row down, and the scale they were divided by."""
    scale = float(numpy.quantile(values.max(axis=2), KEPT_SHARE))
    linear = numpy.clip(values / scale, 0, 1)
    curved = numpy.where(linear <= 0.0031308, linear * 12.92, 1.055 * linear ** (1 / 2.4) - 0.055)
    grain = numpy.random.default_rng(1).uniform(-0.5, 0.5, curved.shape[:2])[..., None]
    levels = numpy.clip(curved * 255 + grain + 0.5, 0, 255).astype(numpy.uint8)
    return levels[::-1], round(scale, 5)
