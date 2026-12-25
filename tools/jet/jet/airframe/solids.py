"""Skins given their edges: bevels, walls, rounded noses and coves."""

import bpy
import numpy as np

from .. import rig, shape
from . import atlas

UP = np.array([0.0, 0.0, 1.0])
STEP = 1e-3
# How far a skin's edge is rounded where upper and lower skins meet
EDGE_RADIUS = 0.007
# Of a quarter turn, how far the light rolls over the nose's chine: all of it is a
# line of the dark walls a pixel wide, which steps
CHINE_TURN = 0.3


def unit(vectors):
    return vectors / np.maximum(np.linalg.norm(vectors, axis=-1, keepdims=True), 1e-12)


def height_position(height):
    """A height function as a surface."""
    return lambda x, y: np.stack([x, y, height(x, y)], -1)


def height_normals(height, points):
    """Upward normals of a height field, from its own slopes."""
    x, y = points[:, 0], points[:, 1]
    here = height(x, y)
    dx = _slope(height, x, y, here, STEP, 0.0)
    dy = _slope(height, x, y, here, 0.0, STEP)
    return unit(np.stack([-dx, -dy, np.ones_like(dx)], -1))


def _slope(height, x, y, here, dx, dy):
    """A central difference, one-sided where it would step off the planform."""
    ahead = shape.inside_outline(x + dx, y + dy)
    behind = shape.inside_outline(x - dx, y - dy)
    rise = np.where(ahead, height(x + dx, y + dy) - here, 0) + np.where(
        behind, here - height(x - dx, y - dy), 0
    )
    return rise / np.maximum(ahead + behind.astype(float), 1) / (dx + dy)


class Shell:
    """Vertices with their normals and texture places, gathered into one mesh."""

    def __init__(self):
        self.vertices, self.normals, self.uvs, self.faces, self.materials = [], [], [], [], []
        self.count = 0

    def add(self, vertices, normals, uvs, faces, material=0):
        """Triangles or quads; their winding is turned to agree with the normals."""
        vertices, faces = np.asarray(vertices, float), np.asarray(faces, int)
        if not len(faces):
            return
        normals = unit(np.asarray(normals, float))
        corner = vertices[faces]
        facing = np.cross(corner[:, 2] - corner[:, 0], corner[:, -1] - corner[:, 1])
        if faces.shape[1] == 3:
            facing = np.cross(corner[:, 1] - corner[:, 0], corner[:, 2] - corner[:, 0])
        wrong = (facing * normals[faces].mean(1)).sum(1) < 0
        faces = np.where(wrong[:, None], faces[:, ::-1], faces)
        solid = np.linalg.norm(facing, axis=1) > 1e-11
        faces = faces[solid]
        self.vertices.append(vertices)
        self.normals.append(normals)
        self.uvs.append(np.asarray(uvs, float))
        self.faces.append(faces + self.count)
        self.materials.append(np.full(len(faces), material))
        self.count += len(vertices)

    def triangles(self):
        return sum(len(f) * (f.shape[1] - 2) for f in self.faces)

    def object(self, name, materials, parent):
        """The mesh, standing where it was modelled, under a parent."""
        vertices, normals, uvs = map(np.vstack, (self.vertices, self.normals, self.uvs))
        loops = np.concatenate([f.ravel() for f in self.faces])
        sizes = np.concatenate([np.full(len(f), f.shape[1]) for f in self.faces])
        data = bpy.data.meshes.new(name)
        data.vertices.add(len(vertices))
        data.vertices.foreach_set("co", vertices.astype(np.float32).ravel())
        data.loops.add(len(loops))
        data.loops.foreach_set("vertex_index", loops.astype(np.int32))
        data.polygons.add(len(sizes))
        data.polygons.foreach_set("loop_start", (np.cumsum(sizes) - sizes).astype(np.int32))
        data.polygons.foreach_set("material_index", np.concatenate(self.materials).astype(np.int32))
        layer = data.uv_layers.new(name="UVMap")
        layer.data.foreach_set("uv", uvs[loops].astype(np.float32).ravel())
        for each in materials:
            data.materials.append(rig.material(each))
        data.update(calc_edges=True)
        data.shade_smooth()
        data.normals_split_custom_set_from_vertices(normals.astype(np.float32).tolist())
        node = bpy.data.objects.new(name, data)
        bpy.context.scene.collection.objects.link(node)
        return rig.adopt(node, parent) if parent else node


def strip(shell, rings, normals, uvs, closed, material=0):
    """Quads between rings of points that run along a chain.

    `rings` and `normals` are (rings, points, 3), `uvs` (rings, points, 2).
    """
    count = rings.shape[1]
    ring = np.arange(count if closed else count - 1)
    after = (ring + 1) % count
    faces = [
        np.stack([ring + k * count, after + k * count, after + (k + 1) * count, ring + (k + 1) * count], 1)
        for k in range(len(rings) - 1)
    ]
    shell.add(rings.reshape(-1, 3), normals.reshape(-1, 3), uvs.reshape(-1, 2), np.vstack(faces), material)


def outward(points, closed):
    """Unit normals to the right of a chain in plan: out of a piece on its left."""
    if closed:
        before, after = points - np.roll(points, 1, axis=0), np.roll(points, -1, axis=0) - points
    else:
        after = np.vstack([np.diff(points, axis=0), points[-1:] - points[-2:-1]])
        before = np.vstack([after[:1], after[:-1]])
    before, after = unit(before[:, :2]), unit(after[:, :2])
    direction = unit(before + after)
    normal = np.stack([direction[:, 1], -direction[:, 0]], 1)
    straight = np.stack([after[:, 1], -after[:, 0]], 1)
    reach = (normal * straight).sum(1)
    # A needle's tip would mitre far out: leave it round
    reach = np.where(reach < 0.6, 1.0, reach)
    return np.column_stack([normal, np.zeros(len(points))]), 1 / reach


def add_skin(shell, region, height, upper, material=0):
    """A region laid on a height field, facing up or down."""
    x, y = region.points.T
    vertices = np.column_stack([x, y, height(x, y)])
    normals = height_normals(height, region.points) * (1 if upper else -1)
    shell.add(vertices, normals, atlas.uv(x, y, upper), region.triangles, material)
    return vertices, normals


def unrolled(points, out, travelled, upper):
    """Texture places for a wall: the skin's, carried on past its edge."""
    base = atlas.uv(points[:, 0], points[:, 1], upper)
    ahead = atlas.uv(points[:, 0] + out[:, 0] * 0.01, points[:, 1] + out[:, 1] * 0.01, upper)
    return base[None] + (ahead - base)[None] * (travelled[..., None] / 0.01)


def add_rim(shell, points, normals, bevel, depth, upper, closed=True, steps=3, material=0):
    """A skin's cut edge: rounded over, then a wall straight into the jet."""
    out, reach = outward(points, closed)
    inward = -UP if upper else UP
    angles = np.linspace(0, np.pi / 2, steps + 1) if bevel else np.array([np.pi / 2])
    side = unit(out - normals * (out * normals).sum(1)[:, None])
    rings, facings, travelled = [], [], []
    for angle in angles:
        rings.append(points + side * (bevel * np.sin(angle) * reach)[:, None] - normals * bevel * (1 - np.cos(angle)))
        facings.append(normals * np.cos(angle) + side * np.sin(angle))
        travelled.append(np.full(len(points), bevel * angle))
    rings.append(rings[-1] + inward * (depth - bevel))
    facings.append(out)
    travelled.append(travelled[-1] + depth - bevel)
    if bevel:
        # A crease where the bevel ends would shade the wall as if it curved
        rings.insert(-1, rings[-2])
        facings.insert(-1, facings[-1] * 1.0)
        travelled.insert(-1, travelled[-2])
    travelled = np.array(travelled)
    strip(shell, np.array(rings), np.array(facings), unrolled(points, out, travelled, upper), closed, material)
    return rings[-1]


def add_outline(shell, points, upper_height, lower_height, steps, closed):
    """The rounded strip that closes the upper skin to the lower one."""
    out, reach = outward(points, closed)
    x, y = points[:, 0], points[:, 1]
    top, bottom = upper_height(x, y), lower_height(x, y)
    flat = points[:, :2]
    above = height_normals(upper_height, flat - out[:, :2] * 2 * STEP)
    below = -height_normals(lower_height, flat - out[:, :2] * 2 * STEP)
    half_height = np.maximum((top - bottom) / 2, 1e-4)
    middle = (top + bottom) / 2
    # A thin edge is round, a thick one a flat plate with its corners broken
    radius = np.minimum(half_height, EDGE_RADIUS)
    turn = np.where(y > shape.NOTCH_Y, CHINE_TURN, 1.0)
    for sign, lean, half in ((1, above, True), (-1, below, False)):
        rings, facings, travelled = [], [], []
        for angle in np.linspace(0, np.pi / 2, steps + 1):
            leaning = (angle * turn)[:, None]
            ring = points + out * (radius * np.sin(angle) * reach)[:, None]
            ring[:, 2] = middle + sign * (half_height - radius * (1 - np.cos(angle)))
            rings.append(ring)
            facings.append(unit(lean * np.cos(leaning) + out * np.sin(leaning)))
            travelled.append(radius * angle)
        rings.append(np.column_stack([rings[-1][:, :2], middle]))
        facings.append(facings[-1])
        travelled.append(travelled[-1] + half_height - radius)
        uvs = unrolled(points, out, np.array(travelled), half)
        strip(shell, np.array(rings), np.array(facings), uvs, closed)


def add_web(shell, points, upper_height, lower_height, bulge, steps, clearance=0.0, material=0):
    """The wall between two skins along a cut through both.

    `bulge` 1 rounds it out into a nose of the skins' half thickness, -1 hollows
    it into the cove a nose turns in, 0 leaves it flat.
    """
    out, _ = outward(points, False)
    x, y = points[:, 0], points[:, 1]
    top, bottom = upper_height(x, y), lower_height(x, y)
    radius, middle = (top - bottom) / 2, (top + bottom) / 2
    angles = np.linspace(0, np.pi, steps + 1) if bulge else np.array([0, np.pi])
    rings, facings, travelled = [], [], []
    for angle in angles:
        ring = points + out * ((radius + clearance) * np.sin(angle) * bulge)[:, None]
        ring[:, 2] = middle + radius * np.cos(angle)
        rings.append(ring)
        lean = UP * np.cos(angle) * bulge + out * np.sin(angle)
        facings.append(lean if bulge else out)
        travelled.append(radius * angle)
    rings, facings = np.array(rings), np.array(facings)
    uvs = unrolled(points, out, np.array(travelled), True)
    strip(shell, rings, facings, uvs, False, material)
    if bulge:
        for end, facing in ((0, points[0] - points[1]), (-1, points[-1] - points[-2])):
            _add_cap(shell, rings[:, end], uvs[:, end], facing * bulge, material)


def _add_cap(shell, arc, uvs, facing, material):
    """The half disc at a nose's or a cove's end."""
    count = len(arc)
    faces = np.stack([np.zeros(count - 2, int), np.arange(1, count - 1), np.arange(2, count)], 1)
    facing = np.array([facing[0], facing[1], 0.0])
    shell.add(arc, np.repeat(facing[None], count, 0), uvs, faces, material)


def chain_runs(chain, flags):
    """A closed chain split where a flag on its edges changes.

    `flags` is per edge, edge i running from point i to the next. Yields the
    points of each run and its flag.
    """
    count = len(chain)
    changes = np.flatnonzero(flags != np.roll(flags, 1))
    if not len(changes):
        yield np.append(chain, chain[0]), flags[0], True
        return
    for start, stop in zip(changes, np.append(changes[1:], changes[0] + count)):
        yield chain[np.arange(start, stop + 1) % count], flags[start], False
