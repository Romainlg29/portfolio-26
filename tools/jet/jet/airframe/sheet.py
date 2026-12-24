"""Triangulated sheets over a plane: exact cut lines, density where it curves."""

import numpy as np
from mathutils import Vector, kdtree
from mathutils.geometry import delaunay_2d_cdt


def offset_polygon(polygon, distance):
    """A closed polygon moved outwards by a distance, corners mitred."""
    points = np.asarray(polygon, float)
    before = points - np.roll(points, 1, axis=0)
    after = np.roll(points, -1, axis=0) - points
    normal_before, normal_after = _right_of(before), _right_of(after)
    turn = -np.sign(signed_area(points))
    corner = normal_before + normal_after
    corner /= np.maximum(np.linalg.norm(corner, axis=1), 1e-9)[:, None]
    reach = np.maximum((corner * normal_after).sum(1), 0.35)
    return points - corner * (turn * distance / reach)[:, None]


def signed_area(points):
    x, y = points[:, 0], points[:, 1]
    return 0.5 * np.sum(x * np.roll(y, -1) - np.roll(x, -1) * y)


def _right_of(direction):
    normal = np.stack([direction[:, 1], -direction[:, 0]], 1)
    return normal / np.maximum(np.linalg.norm(normal, axis=1), 1e-12)[:, None]


def inside(polygon, points):
    """Whether each point is in a closed polygon."""
    x, y = points[:, 0], points[:, 1]
    result = np.zeros(len(points), bool)
    low, high = polygon.min(0) - 1e-9, polygon.max(0) + 1e-9
    near = np.flatnonzero((x > low[0]) & (x < high[0]) & (y > low[1]) & (y < high[1]))
    x, y = x[near], y[near]
    held = np.zeros(len(near), bool)
    for (x0, y0), (x1, y1) in zip(polygon, np.roll(polygon, -1, axis=0)):
        if y0 == y1:
            continue
        crosses = (y0 > y) != (y1 > y)
        held ^= crosses & (x < (x1 - x0) * (y - y0) / (y1 - y0) + x0)
    result[near] = held
    return result


def sample_edges(points, heights, tolerance, longest, closed=True):
    """A polyline split until it follows every surface it is cut in."""
    points = np.asarray(points, float)
    ends = np.vstack([points, points[:1]]) if closed else points
    start, stop = ends[:-1], ends[1:]
    out = []
    for a, b in zip(start, stop):
        length = np.linalg.norm(b - a)
        count = max(1, int(np.ceil(length / longest)))
        while count < 256:
            t = np.linspace(0, 1, 2 * count + 1)[:, None]
            along = a + (b - a) * t
            worst = 0.0
            for height in heights:
                z = height(along[:, 0], along[:, 1])
                worst = max(worst, np.abs(z[1::2] - 0.5 * (z[:-1:2] + z[2::2])).max())
            if worst <= tolerance:
                break
            count *= 2
        t = np.linspace(0, 1, count + 1)[:-1, None]
        out.append(a + (b - a) * t)
    if not closed:
        out.append(ends[-1:])
    return np.vstack(out)


def _cell_samples():
    """A cell's corners, then a lattice over it, and each one's weights on the
    corners: what a flat cell would have there."""
    corners = np.array([(0, 0), (1, 0), (1, 1), (0, 1)], float)
    ticks = np.linspace(0, 1, 5)
    lattice = np.stack(np.meshgrid(ticks, ticks), -1).reshape(-1, 2)
    steps = np.vstack([corners, lattice])
    u, v = steps.T
    return steps, np.stack([(1 - u) * (1 - v), u * (1 - v), u * v, (1 - u) * v], 1)


CELL_STEPS, CELL_WEIGHTS = _cell_samples()


def adaptive_points(position, low, high, density, ignored):
    """Corners of square cells, split until a cell lies on the surface.

    `ignored` marks points whose heights do not count: past the outline, in a
    hole, across a step. Returns the points and the finest cell round each.
    """
    tolerance, largest, smallest = density
    span = max(high[0] - low[0], high[1] - low[1])
    count = int(np.ceil(span / largest))
    size = largest
    # Centred, so that the two halves of a symmetrical part match
    middle = (np.asarray(low) + high) / 2
    grid = (np.arange(count + 1) - count / 2)[: count + 1] * size
    cells = np.stack(np.meshgrid(grid[:-1], grid[:-1], indexing="ij"), -1).reshape(-1, 2) + middle
    points, sizes = [], []
    while len(cells):
        at = cells[:, None] + CELL_STEPS[None] * size
        placed = position(at[..., 0], at[..., 1])
        placed[ignored(at.reshape(-1, 2)).reshape(at.shape[:2])] = np.nan
        flat = np.einsum("sc,ncd->nsd", CELL_WEIGHTS, placed[:, :4])
        miss = np.linalg.norm(placed - flat, axis=-1)
        error = np.nan_to_num(miss).max(1)
        split = (error > tolerance) & (size / 2 >= smallest)
        keep = at[~split][:, :4].reshape(-1, 2)
        points.append(keep)
        sizes.append(np.full(len(keep), size))
        cells = (cells[split][:, None] + np.array([(0, 0), (1, 0), (0, 1), (1, 1)])[None] * size / 2).reshape(-1, 2)
        size /= 2
    points, sizes = np.vstack(points), np.concatenate(sizes)
    order = np.argsort(sizes, kind="stable")
    keys = np.round(points[order] * 1e6).astype(np.int64)
    _, first = np.unique(keys, axis=0, return_index=True)
    return points[order][first], sizes[order][first]


class Sheet:
    """One triangulation of a plane, cut along loops and sorted into regions.

    `regions` maps a name to its closed polygon. What is inside `outline` and
    in none of the `holes` is the region `""`, the skin that stays.
    """

    def __init__(self, position, outline, regions, holes, lines, density, ignored):
        self.position = position
        loops = [outline, *regions.values(), *holes]
        vertices, edges = [], []
        count = 0
        for loop in loops:
            index = np.arange(len(loop)) + count
            vertices.append(loop)
            edges.append(np.stack([index, np.roll(index, -1)], 1))
            count += len(loop)
        for line in lines:
            index = np.arange(len(line)) + count
            vertices.append(line)
            edges.append(np.stack([index[:-1], index[1:]], 1))
            count += len(line)
        constrained = np.vstack(vertices)
        edges = np.vstack(edges)
        free, sizes = adaptive_points(
            position, outline.min(0) - 1e-3, outline.max(0) + 1e-3, density, ignored
        )
        held = inside(outline, free)
        free, sizes = free[held], sizes[held]
        free = free[self._clearance(constrained, edges, free) > 0.42 * sizes]
        everything = np.vstack([constrained, free])
        made = delaunay_2d_cdt([Vector(p) for p in everything], edges.tolist(), [], 0, 1e-6, False)
        self.points = np.array([tuple(p) for p in made[0]])
        self.triangles = np.array(made[2], int)
        flip = np.array([signed_area(self.points[t]) for t in self.triangles]) < 0
        self.triangles[flip] = self.triangles[flip][:, ::-1]
        self.on_outline = self._clearance(outline, _ring_edges(len(outline)), self.points) < 2e-5
        self._sort(outline, regions, holes)

    @staticmethod
    def _clearance(points, edges, queries):
        """Distance to the nearest constraint, through points 1 cm apart."""
        a, b = points[edges[:, 0]], points[edges[:, 1]]
        parts = np.maximum(np.ceil(np.linalg.norm(b - a, axis=1) / 0.01).astype(int), 1)
        owner = np.repeat(np.arange(len(parts)), parts)
        tree = kdtree.KDTree(len(owner))
        starts = np.concatenate([[0], np.cumsum(parts)[:-1]])
        share = (np.arange(len(owner)) - starts[owner] + 0.5) / parts[owner]
        dense = a[owner] + (b - a)[owner] * share[:, None]
        for index, (x, y) in enumerate(dense):
            tree.insert((x, y, 0), index)
        tree.balance()
        nearest = np.array([owner[tree.find((x, y, 0))[1]] for x, y in queries])
        direction = b[nearest] - a[nearest]
        t = ((queries - a[nearest]) * direction).sum(1) / np.maximum((direction**2).sum(1), 1e-18)
        foot = a[nearest] + direction * np.clip(t, 0, 1)[:, None]
        return np.linalg.norm(queries - foot, axis=1)

    def _sort(self, outline, regions, holes):
        middle = self.points[self.triangles].mean(1)
        fixed = inside(outline, middle)
        for hole in holes:
            fixed &= ~inside(hole, middle)
        within = inside(outline, middle)
        self.parts = {"": self.triangles[fixed]}
        for name, polygon in regions.items():
            self.parts[name] = self.triangles[inside(polygon, middle) & within]

    def region(self, name):
        """A region's own points, its triangles and which points are on the outline."""
        used, triangles = np.unique(self.parts[name], return_inverse=True)
        return Region(self.points[used], triangles.reshape(-1, 3), self.on_outline[used])


class Region:
    """A cut-out piece of a sheet, still flat."""

    def __init__(self, points, triangles, on_outline):
        self.points, self.triangles, self.on_outline = points, triangles, on_outline

    def boundary(self):
        """Its edge as chains of point indices, the piece on their left."""
        edges = np.vstack([self.triangles[:, [0, 1]], self.triangles[:, [1, 2]], self.triangles[:, [2, 0]]])
        keys = np.sort(edges, axis=1)
        _, inverse, counts = np.unique(keys, axis=0, return_inverse=True, return_counts=True)
        border = edges[counts[inverse.ravel()] == 1]
        following = {}
        for a, b in border.tolist():
            following.setdefault(a, []).append(b)
        chains = []
        while following:
            start = next(iter(following))
            chain, at = [start], start
            while True:
                choices = following[at]
                to = choices.pop()
                if not choices:
                    del following[at]
                if to == start:
                    break
                chain.append(to)
                at = to
                if at not in following:
                    break
            chains.append(np.array(chain))
        return chains

    def select(self, keep):
        """The part of it whose triangles' centres pass a test."""
        chosen = self.triangles[keep(self.points[self.triangles].mean(1))]
        used, triangles = np.unique(chosen, return_inverse=True)
        return Region(self.points[used], triangles.reshape(-1, 3), self.on_outline[used])


def _ring_edges(count):
    index = np.arange(count)
    return np.stack([index, np.roll(index, -1)], 1)
