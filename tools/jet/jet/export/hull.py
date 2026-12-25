"""Level 4: the jet as two sheets, its upper and its lower skin, that meet at
its outline.

Collapsing edges tears a body of many shells apart long before 600 triangles.
Seen from above, though, this jet is one height a point: its outline is kept to
a few centimetres, and every point after that goes where a sheet is furthest
from the skin.
"""

import bpy
import numpy as np
from mathutils import Vector
from mathutils.geometry import delaunay_2d_cdt

CELL_METERS = 0.03
OUTLINE_ERROR_METERS = 0.045
SPINE_ERROR_METERS = 0.03
# The outline's own heights are read this far inside it
INSET_METERS = 0.05
# Gaps between panels are closed this far each way: a ray that falls down one
# finds the inside of the jet
CLOSED_CELLS = 3
# Thicker than this at the outline is a wall: as at the tail, but also along a
# wing, whose two skins would otherwise lie in one plane where they are narrow
WALL_METERS = 0.015
FAR_METERS = 50
FIT_SAMPLES = 9000


def _heights(tree, points, is_top):
    """The skin's height over each point, not a number where there is none."""
    down = Vector((0, 0, -1 if is_top else 1))
    start = FAR_METERS if is_top else -FAR_METERS
    found = np.full(len(points), np.nan)
    for index, (x, y) in enumerate(points):
        hit = tree.ray_cast(Vector((x, y, start)), down)[0]
        if hit:
            found[index] = hit.z
    return found


def _widest(grid):
    """Each cell's highest neighbour, itself among them."""
    for axis in (0, 1):
        shifts = range(-CLOSED_CELLS, CLOSED_CELLS + 1)
        grid = np.max([np.roll(grid, shift, axis) for shift in shifts], 0)
    return grid


def _closed(heights, is_top):
    """The skin with its gaps closed (raised to its neighbours, then lowered)."""
    out = heights if is_top else -heights
    # The other half's cells, so that the gap down the middle closes too
    whole = np.concatenate([out[::-1], out])
    margin = 2 * CLOSED_CELLS
    whole = np.where(np.isfinite(whole), whole, -np.inf)
    whole = np.pad(whole, margin, constant_values=-np.inf)
    closed = -_widest(-_widest(whole))
    closed = closed[margin:-margin, margin:-margin][len(out) :]
    closed = np.where(np.isfinite(out), np.maximum(closed, out), np.nan)
    return closed if is_top else -closed


def _right_half(tree, low, high):
    """The right half's cells, and the two skins' heights over each."""
    x = np.arange(CELL_METERS / 2, high[0] + 2 * CELL_METERS, CELL_METERS)
    y = np.arange(low[1] - 1.5 * CELL_METERS, high[1] + 2 * CELL_METERS, CELL_METERS)
    centres = np.stack(np.meshgrid(x, y, indexing="ij"), -1)
    skins = {
        is_top: _closed(
            _heights(tree, centres.reshape(-1, 2), is_top).reshape(len(x), len(y)), is_top
        )
        for is_top in (True, False)
    }
    return centres, skins


def _border(inside):
    """The longest loop round the cells that are in, as corner indices."""
    padded = np.pad(inside, 1)
    following = {}
    # Each side of a cell with nothing beyond it, the inside on its left
    for (dx, dy), (from_corner, to_corner) in {
        (0, -1): ((0, 0), (1, 0)),
        (1, 0): ((1, 0), (1, 1)),
        (0, 1): ((1, 1), (0, 1)),
        (-1, 0): ((0, 1), (0, 0)),
    }.items():
        beyond = np.roll(padded, (-dx, -dy), (0, 1))
        for i, j in np.argwhere(padded & ~beyond) - 1:
            start = (i + from_corner[0], j + from_corner[1])
            following.setdefault(start, []).append((i + to_corner[0], j + to_corner[1]))
    loops = []
    while following:
        first = at = next(iter(following))
        loop = []
        while at in following:
            loop.append(at)
            ends = following[at]
            onward = ends.pop()
            if not ends:
                del following[at]
            at = onward
            if at == first:
                break
        loops.append(loop)
    return max(loops, key=len)


def _simplified(points, tolerance):
    """The fewest of these points that stay this close to them all (Douglas and
    Peucker)."""
    if len(points) < 3:
        return list(points)
    start, end = points[0], points[-1]
    along = end - start
    length = max(np.hypot(*along), 1e-9)
    offsets = points - start
    off = np.abs(along[0] * offsets[:, 1] - along[1] * offsets[:, 0]) / length
    worst = int(np.argmax(off))
    if off[worst] <= tolerance:
        return [start, end]
    before = _simplified(points[: worst + 1], tolerance)
    return before[:-1] + _simplified(points[worst:], tolerance)


def _outline(centres, heights):
    """The right half's outline from the tail to the nose, off the centre line."""
    loop = np.array(_border(np.isfinite(heights)), float)
    points = centres[0, 0] - CELL_METERS / 2 + loop * CELL_METERS
    middle = points[:, 0] < CELL_METERS / 2
    if not middle.any():
        raise ValueError("the body does not reach the centre line: a part of it is missing")
    tail = int(np.flatnonzero(middle)[np.argmin(points[middle][:, 1])])
    points = np.roll(points, -tail, 0)
    nose = int(np.argmax(np.where(points[:, 0] < CELL_METERS / 2, points[:, 1], -np.inf)))
    kept = np.array(_simplified(points[: nose + 1], OUTLINE_ERROR_METERS))
    kept[[0, -1], 0] = 0
    return kept


def _spine(centres, skins, outline):
    """Points down the centre line from nose to tail, where either skin bends."""
    y = centres[0, :, 1]
    is_between = (y > outline[0, 1] + INSET_METERS) & (y < outline[-1, 1] - INSET_METERS)
    profiles = [skins[is_top][0] for is_top in (True, False)]
    kept = set()
    for profile in profiles:
        points = np.stack([y, profile], 1)[is_between & np.isfinite(profile)]
        kept |= {float(at) for at, _ in _simplified(points, SPINE_ERROR_METERS)}
    along = np.array(sorted(kept, reverse=True))
    top, bottom = (
        np.interp(along, y[np.isfinite(each)], each[np.isfinite(each)]) for each in profiles
    )
    return np.stack([np.zeros(len(along)), along], 1), top, bottom


def _triangulated(outline, inner):
    """Triangles over the right half, the outline's edges kept."""
    points = [Vector(point) for point in [*outline, *inner]]
    count = len(outline)
    made = delaunay_2d_cdt(points, [], [list(range(count))], 1, 1e-6)
    return np.array([tuple(point) for point in made[0]]), np.array(made[2])


def _sheet_errors(points, heights, triangles, samples, truth):
    """How far the sheet is from the skin at each sample."""
    errors = np.zeros(len(samples))
    for corners in triangles:
        a, b, c = points[corners]
        area = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])
        if abs(area) < 1e-9:
            continue
        x, y = samples[:, 0], samples[:, 1]
        u = ((b[0] - x) * (c[1] - y) - (c[0] - x) * (b[1] - y)) / area
        v = ((c[0] - x) * (a[1] - y) - (a[0] - x) * (c[1] - y)) / area
        inside = (u >= 0) & (v >= 0) & (u + v <= 1)
        flat = u * heights[corners[0]] + v * heights[corners[1]] + (1 - u - v) * heights[corners[2]]
        errors[inside] = np.abs(flat - truth)[inside]
    return errors


def _sheet(outline, edge_heights, centres, skin, triangle_count):
    """One skin's points, heights and triangles, for the right half."""
    is_over = np.isfinite(skin)
    every = max(np.count_nonzero(is_over) // FIT_SAMPLES, 1)
    samples, truth = centres[is_over][::every], skin[is_over][::every]
    inner, inner_heights = [], []
    while True:
        points, triangles = _triangulated(outline, inner)
        heights = np.concatenate([edge_heights, inner_heights])
        if len(points) != len(heights):
            raise ValueError("the outline crosses itself")
        errors = _sheet_errors(points, heights, triangles, samples, truth)
        # Each point put in adds two
        if len(triangles) + 2 > triangle_count:
            return points, heights, triangles, float(np.sqrt(np.mean(errors**2)))
        worst = int(np.argmax(errors))
        inner.append(samples[worst])
        inner_heights.append(truth[worst])


def _edge_heights(outline, centres, skins):
    """Both skins' heights at the outline, one where the edge is sharp."""
    is_over = np.isfinite(skins[True]) & np.isfinite(skins[False])
    cells = centres[is_over]
    top, bottom = [], []
    for point in outline:
        gap = np.hypot(*(cells - point).T)
        near = (gap > INSET_METERS) & (gap < INSET_METERS + 2 * CELL_METERS)
        high, low = (np.median(skins[is_top][is_over][near]) for is_top in (True, False))
        if high - low < WALL_METERS:
            high = low = (high + low) / 2
        top.append(high)
        bottom.append(low)
    return np.array(top), np.array(bottom)


def _walls(count, below, is_open):
    """What closes the outline where the skins do not meet."""
    faces = []
    for index in range(count - 1):
        if is_open[index + 1]:
            faces.append((index, below[index + 1], index + 1))
        if is_open[index]:
            faces.append((index, below[index], below[index + 1]))
    return faces


def _mirrored(vertices, faces):
    """Both halves, sharing the points on the centre line."""
    offset = {}
    made = list(vertices)
    for index, (x, y, z) in enumerate(vertices):
        if abs(x) < 1e-6:
            offset[index] = index
        else:
            offset[index] = len(made)
            made.append((-x, y, z))
    return made, faces + [tuple(offset[index] for index in reversed(face)) for face in faces]


def build(tree, low, high, name, triangle_count):
    """A closed hull of at most this many triangles."""
    centres, skins = _right_half(tree, low, high)
    outline = _outline(centres, skins[True])
    top_edge, bottom_edge = _edge_heights(outline, centres, skins)
    walls = 2 * int(np.count_nonzero(top_edge - bottom_edge > 1e-6))
    # The halves meet along the spine, so no wall is built there
    wall_points = len(outline)
    spine, spine_top, spine_bottom = _spine(centres, skins, outline)
    outline = np.vstack([outline, spine])
    top_edge = np.concatenate([top_edge, spine_top])
    bottom_edge = np.concatenate([bottom_edge, spine_bottom])
    each = (triangle_count // 2 - walls) // 2
    top = _sheet(outline, top_edge, centres, skins[True], each)
    bottom = _sheet(outline, bottom_edge, centres, skins[False], each)

    # Never one point for both skins: near a tip two of their triangles are alike,
    # and one would be taken for a copy
    vertices = [(*point, z) for sheet in (top, bottom) for point, z in zip(sheet[0], sheet[1])]
    below = [len(top[0]) + index for index in range(len(bottom[0]))]
    faces = [_wound(vertices, corners, True) for corners in top[2]]
    faces += [
        _wound(vertices, [below[index] for index in corners], False) for corners in bottom[2]
    ]
    faces += _walls(wall_points, below, top_edge - bottom_edge > 1e-6)
    vertices, faces = _mirrored(vertices, faces)
    print(f"hull: {len(outline)} outline points, off by {top[3]:.3f} m above, {bottom[3]:.3f} below")

    data = bpy.data.meshes.new(name)
    data.from_pydata([tuple(map(float, each)) for each in vertices], [], faces)
    data.validate()
    node = bpy.data.objects.new(name, data)
    bpy.context.scene.collection.objects.link(node)
    return node


def _wound(vertices, corners, is_up):
    """A triangle turned to face up, or down."""
    a, b, c = (np.array(vertices[index]) for index in corners)
    turns_up = (b[0] - a[0]) * (c[1] - a[1]) > (c[0] - a[0]) * (b[1] - a[1])
    face = tuple(int(index) for index in corners)
    return face if turns_up == is_up else face[::-1]
