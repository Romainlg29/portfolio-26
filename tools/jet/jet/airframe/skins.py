"""The outer skins: two sheets over the planform, cut into every part."""

from dataclasses import dataclass

import numpy as np

from .. import openings, shape, tail
from . import atlas, layout, panels, sheet, solids, tail_deck

DOORS_BELOW = ("NoseGear", "NoseGearAft", "MainGear", "MainGearIn", "Bay")
DECK_FRONT_Y, DECK_HALF_WIDTH = -6.0, 1.95
UPPER_MATERIAL = "Airframe_RAM_Grey"


@dataclass(frozen=True)
class Density:
    """How finely a level of detail follows the shape, metres."""

    tolerance: float
    largest: float
    smallest: float
    longest_edge: float
    bevel_steps: int
    round_steps: int
    outline_bend: float
    # On the tail deck, whose shade turns within a hand's breadth
    deck_cell: float

    @property
    def cells(self):
        return self.tolerance, self.largest, self.smallest


DENSITIES = (
    Density(0.0005, 0.30, 0.012, 0.06, 3, 6, 0.0002, 0.075),
    Density(0.0030, 0.60, 0.050, 0.18, 1, 6, 0.0015, 0.15),
    Density(0.010, 0.60, 0.15, 0.50, 0, 3, 0.012, 0.60),
)


# How much a place in the texture counts against one in space: a triangle may
# be flat and still bend the seams drawn across it
DRAWN_SHARE = 0.18


def _position(height, upper):
    """A skin as the mesh must follow it: its places, then the texture's."""

    def at(x, y):
        drawn = atlas.drawn_at(x, y, upper) * DRAWN_SHARE
        return np.concatenate([np.stack([x, y, height(x, y)], -1), drawn], -1)

    return at


upper_position = _position(shape.upper_z, True)
lower_position = _position(shape.lower_z, False)


class Skins:
    """Both sheets at one level of detail, and what each cut is."""

    def __init__(self, detail):
        self.density = DENSITIES[detail]
        self.detail = detail
        self.bevel = layout.BEVEL if self.density.bevel_steps else 0.0
        self.margin = layout.HALF_GAP + self.bevel
        self.surfaces = layout.surfaces()
        self.airbrakes = layout.airbrakes()
        self.labels = []
        # Nothing shares the outline's own samples but the cuts through it
        self.outline = self._sampled(layout.outline(), "outline", bend=True)
        self.upper = self._cut_upper()
        self.lower = self._cut_lower()

    def _heights(self, both=True, upper=True):
        chosen = [shape.nacelle_deck_z] if both or upper else []
        return chosen + ([shape.lower_z] if both or not upper else [])

    def _sampled(self, polygon, label, both=True, upper=True, bend=False, margin=0.0, hinged=False):
        """A loop sampled to follow the skins, its edges remembered by label."""
        if margin:
            polygon = sheet.offset_polygon(polygon, margin)
        density = self.density
        longest = density.longest_edge if not bend else density.longest_edge * 1.5
        heights = [shape.upper_z, shape.lower_z] if bend else self._heights(both, upper)
        points = sheet.sample_edges(polygon, heights, density.tolerance, longest)
        if bend:
            points = _thinned(points, density.outline_bend, density.longest_edge)
        ends = np.roll(polygon, -1, axis=0)
        if hinged:
            self.labels.append((f"{label}:hinge", polygon[:1], ends[:1]))
            self.labels.append((label, polygon[1:], ends[1:]))
        else:
            self.labels.append((label, polygon, ends))
        return points

    def _through(self, sign):
        """Every surface's polygon: inside its gap (-1), or the wing's cut (+1)."""
        return {
            each.key: self._sampled(each.polygon, each.key, margin=sign * layout.HALF_GAP, hinged=True)
            for each in self.surfaces
        }

    def _cut_upper(self):
        regions, holes = self._through(-1), list(self._through(1).values())
        for each in self.airbrakes:
            regions[each.key] = self._sampled(each.polygon, "rim", False, True, margin=-self.margin)
            holes.append(self._sampled(each.polygon, "rim", False, True, margin=self.margin))
        gun = openings.door_outline("Gun")
        regions["Gun"] = self._sampled(gun, "rim", False, True, margin=-self.margin)
        holes.append(self._sampled(gun, "rim", False, True, margin=self.margin))
        # Behind the opening the spine starts at once: never cut on that very step
        holes.append(self._sampled(self.sill(), "sill", False, True, margin=layout.BEVEL))
        self._add_radome(regions, holes)
        self._add_gaps(regions, holes, True)
        end = layout.nacelle_end()
        self.labels.append(("nacelle", end[:1], end[1:]))
        line = sheet.sample_edges(end, [shape.nacelle_deck_z, shape.tail_deck_z], self.density.tolerance, 0.06, False)
        lines = [line, self._nose_ridge(shape.upper_z), *self._creases_above()]
        return sheet.Sheet(upper_position, self.outline, regions, holes, lines, self.density.cells, self._ignored_above, self._largest_above)

    def _creases_above(self):
        for line in tail_deck.lines(self.detail):
            yield from (line, line * (-1, 1))
        if self.detail < 2:
            yield from self._both_sides(shape.crease_lines())
            yield from self._traced(True)
        else:
            yield from self._both_sides(shape.spine_foot_lines((0.5, 0.92, 1.0)))

    def _creases_below(self):
        if self.detail < 2:
            yield from self._both_sides(shape.crease_lines_below())
            yield from self._traced(False)

    def _traced(self, upper):
        """The long seams, close up."""
        if self.detail == 0:
            yield from self._both_sides(panels.traced(upper))

    def _both_sides(self, lines):
        for line in lines:
            thinned = line[:: (1, 2, 6)[self.detail]]
            yield from (thinned, thinned * (-1, 1))

    def _nose_ridge(self, height):
        """The nose's centre line: too near the outline for the free points."""
        ridge = np.array([(0.0, 6.05), (0.0, self.outline[:, 1].max() - 0.008)])
        return sheet.sample_edges(ridge, [height], self.density.tolerance / 3, 0.5, False)

    def _ignored_above(self, points):
        x, y = points.T
        step = (np.abs(y - shape.NACELLE_END_Y) < 0.03) & (np.abs(x) < 1.6)
        folded = step | tail.on_crease(x, y)
        return ~shape.inside_outline(x, y) | folded | sheet.inside(self.sill(), points) | shape.on_spine_foot(x, y)

    def _largest_above(self, x, y):
        on_deck = (y < DECK_FRONT_Y) & (np.abs(x) < DECK_HALF_WIDTH) & shape.inside_outline(x, y + 0.15)
        return np.where(on_deck, self.density.deck_cell, np.inf)

    def _ignored_below(self, points):
        x, y = points.T
        away = ~shape.inside_outline(x, y)
        for side in (1, -1):
            away |= sheet.inside(layout.mouth(side), points)
        return away

    def sill(self):
        right = openings.CANOPY_SILL[1:-1]
        if self.detail == 2:
            right = np.vstack([right[:-1:4], right[-1:]])
        return np.vstack([right, right[::-1] * (-1, 1)])

    def _add_radome(self, regions, holes):
        polygon = layout.radome()
        for sign, store in ((-1, regions), (1, holes)):
            made = self._sampled(polygon, "joint", margin=sign * self.margin)
            if sign < 0:
                store["Radome"] = made
            else:
                store.append(made)

    def _add_gaps(self, regions, holes, upper):
        """The long seams, close up: drawn, they would waver and step. Each is
        a region too, for its floor."""
        if self.detail > 0:
            return
        height = shape.nacelle_deck_z if upper else shape.lower_z
        for line in panels.gaps(upper):
            for each in (line, line * (-1, 1)):
                polygon = self._sampled(panels.slot(each, self.margin, height), "gap", False, upper)
                regions[f"Gap_{len(regions)}"] = polygon
                holes.append(polygon)

    def _cut_lower(self):
        regions, holes = self._through(-1), list(self._through(1).values())
        for name in DOORS_BELOW:
            for side, letter in ((1, "R"), (-1, "L")):
                polygon = openings.door_outline(name, side)
                key = f"{name}_{letter}"
                regions[key] = self._sampled(polygon, "rim", False, False, margin=-self.margin)
        ladder = openings.door_outline("Ladder")
        regions["Ladder_L"] = self._sampled(ladder, "rim", False, False, margin=-self.margin)
        for polygon in (
            openings.well_outline("Nose"),
            openings.well_outline("Main", 1),
            openings.well_outline("Main", -1),
            openings.well_outline("Bay"),
            ladder,
        ):
            holes.append(self._sampled(polygon, "rim", False, False, margin=self.margin))
        for side in (1, -1):
            # Not by the skin's height, which steps from forebody to cowl here
            lip = layout.mouth(side)
            holes.append(sheet.sample_edges(lip, [], 1.0, self.density.longest_edge))
            self.labels.append(("mouth", lip, np.roll(lip, -1, axis=0)))
        self._add_radome(regions, holes)
        self._add_gaps(regions, holes, False)
        lines = [self._nose_ridge(shape.lower_z), *self._creases_below()]
        return sheet.Sheet(lower_position, self.outline, regions, holes, lines, self.density.cells, self._ignored_below)

    def runs(self, region):
        """A region's edge in runs of one kind: their points and label."""
        for chain in region.boundary():
            points = region.points[chain]
            middle = 0.5 * (points + np.roll(points, -1, axis=0))
            names = self._nearest_label(middle)
            for run, flag, closed in solids.chain_runs(chain, names):
                kept = region.points[run[:-1] if closed else run]
                yield kept, self.labels[flag][0], closed

    def _nearest_label(self, points):
        best = np.full(len(points), np.inf)
        which = np.zeros(len(points), int)
        for index, (_, start, end) in enumerate(self.labels):
            direction = end - start
            offset = points[:, None] - start[None]
            t = np.clip((offset * direction).sum(-1) / np.maximum((direction**2).sum(-1), 1e-18), 0, 1)
            distance = np.linalg.norm(offset - t[..., None] * direction, axis=-1).min(1)
            nearer = distance < best - 1e-7
            best[nearer], which[nearer] = distance[nearer], index
        first = {}
        same = np.array([first.setdefault(label, i) for i, (label, _, _) in enumerate(self.labels)])
        return same[which]


def _thinned(points, tolerance, longest_at_nose):
    """A closed polyline without the points that hardly bend it. The nose keeps
    more: across so narrow a part the skin bends between two of them. The
    intakes' corners always stay: the lips are cut from the outline there."""
    keep, tip = [0], points[:, 1].max()
    right = np.column_stack([np.abs(points[:, 0]), points[:, 1]])
    needed = np.linalg.norm(right[:, None] - openings.INTAKE_MOUTH[:2, :2], axis=2).min(1) < 1e-6
    for index in range(1, len(points)):
        after = points[(index + 1) % len(points)]
        last, here = points[keep[-1]], points[index]
        run = after - last
        off = abs(run[0] * (here - last)[1] - run[1] * (here - last)[0]) / max(np.linalg.norm(run), 1e-9)
        longest = min(longest_at_nose, 0.02 + tip - after[1]) if here[1] > 7.0 else 0.8
        if needed[index] or off > tolerance or np.linalg.norm(after - last) > longest:
            keep.append(index)
    return points[keep]
