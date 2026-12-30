//! Corsica's airfields, each with one runway, where a jet can land, and be fuelled, armed and
//! mended. The ground under a runway is one even slope, or no wheel would stay on it.
use crate::ground::{STEP_METERS, Square};
use glam::{Vec2, Vec3};
use serde::{Deserialize, Serialize};
use std::sync::OnceLock;

/// How far the even ground goes from the middle line, and past each end. `airfields.py` moves
/// the same corners, for what is drawn.
const PAD_HALF_WIDTH_METERS: f32 = 75.0;
const PAD_PAST_END_METERS: f32 = 60.0;
/// Where wheels still carry a jet: on the taxiways and the grass beside the runway.
const FIELD_HALF_WIDTH_METERS: f32 = 600.0;
const FIELD_PAST_END_METERS: f32 = 300.0;
/// How far any of the even ground is from the line between the two ends, at most.
const PAD_REACHES_METERS: f32 = 600.0;

/// Where a runway begins, for who lands on it that way.
#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct End {
    /// The number painted there
    pub runway: String,
    /// Metres from the middle of the map
    pub east: f32,
    pub south: f32,
    pub height_meters: f32,
}

impl End {
    pub fn place(&self) -> Vec2 {
        Vec2::new(self.east, self.south)
    }
}

#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Airfield {
    pub name: String,
    pub width_meters: f32,
    pub ends: [End; 2],
    /// What else is even beside the runway: under its taxiways and where jets are parked
    pub pads: Vec<Pad>,
}

/// Some even ground, in metres along a runway from its middle and to the right of it.
#[derive(Clone, Debug, Deserialize, Serialize)]
pub struct Pad {
    pub along: [f32; 2],
    pub across: [f32; 2],
}

/// Where something is beside a runway.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Spot {
    /// From its middle towards its second end, and to the right of that way
    pub along: f32,
    pub across: f32,
}

impl Airfield {
    /// All there are, read when first asked for.
    pub fn all() -> &'static [Self] {
        static AIRFIELDS: OnceLock<Vec<Airfield>> = OnceLock::new();

        AIRFIELDS.get_or_init(|| {
            serde_json::from_str(include_str!("../ground/airfields.json")).expect("a sound list of airfields")
        })
    }

    /// The one that a place is on, with its grass and its taxiways.
    pub fn at(place: Vec3) -> Option<&'static Self> {
        Self::all().iter().find(|airfield| {
            let Spot { along, across } = airfield.spot(place.x, place.z);

            across.abs() < FIELD_HALF_WIDTH_METERS
                && along.abs() < airfield.length_meters() / 2.0 + FIELD_PAST_END_METERS
        })
    }

    pub fn length_meters(&self) -> f32 {
        self.ends[0].place().distance(self.ends[1].place())
    }

    /// From its first end to its second one.
    pub fn way(&self) -> Vec2 {
        (self.ends[1].place() - self.ends[0].place()) / self.length_meters()
    }

    pub fn middle(&self) -> Vec2 {
        self.ends[0].place().midpoint(self.ends[1].place())
    }

    pub fn spot(&self, x: f32, z: f32) -> Spot {
        let (way, from_middle) = (self.way(), Vec2::new(x, z) - self.middle());

        Spot { along: from_middle.dot(way), across: way.perp_dot(from_middle) }
    }

    /// Whether a place is on the asphalt, and not on the grass beside it.
    pub fn is_paved(&self, spot: Spot) -> bool {
        spot.across.abs() < self.width_meters / 2.0
            && spot.along.abs() < self.length_meters() / 2.0 + PAD_PAST_END_METERS
    }

    /// The slope of the runway, held on in every direction.
    fn plane_height(&self, x: f32, z: f32) -> f32 {
        let [low, high] = [0, 1].map(|end| self.ends[end].height_meters);

        low.midpoint(high) + self.spot(x, z).along / self.length_meters() * (high - low)
    }

    /// All of the even ground: about the runway, and then beside it.
    fn even_ground(&self) -> impl Iterator<Item = Pad> {
        let half_length = self.length_meters() / 2.0 + PAD_PAST_END_METERS;
        let around = Pad {
            along: [-half_length, half_length],
            across: [-PAD_HALF_WIDTH_METERS, PAD_HALF_WIDTH_METERS],
        };

        std::iter::once(around).chain(self.pads.iter().cloned())
    }

    /// Whether the even ground is on a cell of a square, turned any way against it.
    fn is_on_cell(&self, cell_middle: Vec2, cell_meters: f32) -> bool {
        self.even_ground().any(|pad| self.is_pad_on_cell(&pad, cell_middle, cell_meters))
    }

    fn is_pad_on_cell(&self, pad: &Pad, cell_middle: Vec2, cell_meters: f32) -> bool {
        let half_cell = cell_meters / 2.0;
        let [half_length, half_width] = [pad.along, pad.across].map(|[from, to]| (to - from) / 2.0);
        let [ahead, aside] = [pad.along, pad.across].map(|[from, to]| from.midpoint(to));
        let pad_middle = self.middle() + self.way() * ahead + self.way().perp() * aside;
        let way = self.way().abs();
        let reach = half_cell * (way.x + way.y);
        let from_middle = cell_middle - pad_middle;
        let away = from_middle.abs();

        self.way().dot(from_middle).abs() < half_length + reach
            && self.way().perp_dot(from_middle).abs() < half_width + reach
            && away.x < half_cell + half_length * way.x + half_width * way.y
            && away.y < half_cell + half_length * way.y + half_width * way.x
    }
}

/// The ground about one runway, to the centimetre where it was made even: the map itself
/// counts in steps of two metres, over which nothing rolls.
pub struct Levelled {
    /// The north-western corner, by the number of its row and its column in the map
    first: [usize; 2],
    /// Corners a side
    corners: [usize; 2],
    heights: Vec<f32>,
}

impl Levelled {
    pub(crate) fn of(airfield: &Airfield, far: &Square) -> Self {
        let half_cells = far.cells as f32 / 2.0;
        let corner = |meters: f32| (meters / far.cell_meters + half_cells) as usize;
        let [one, two] = [0, 1].map(|end| airfield.ends[end].place());
        let around = Vec2::splat(PAD_REACHES_METERS + 2.0 * far.cell_meters);
        let (north_west, south_east) = (one.min(two) - around, one.max(two) + around);
        let first = [corner(north_west.y), corner(north_west.x)];
        let corners = [corner(south_east.y) - first[0] + 1, corner(south_east.x) - first[1] + 1];
        let place = |index: usize| (index as f32 - half_cells) * far.cell_meters;
        let half_cell = far.cell_meters / 2.0;
        let height = |at: usize| {
            let (row, column) = (first[0] + at / corners[1], first[1] + at % corners[1]);
            let corner = Vec2::new(place(column), place(row));
            let is_even = [(-1.0, -1.0), (-1.0, 1.0), (1.0, -1.0), (1.0, 1.0)]
                .into_iter()
                .any(|aside| airfield.is_on_cell(corner + Vec2::from(aside) * half_cell, far.cell_meters));

            if is_even {
                airfield.plane_height(corner.x, corner.y)
            } else {
                f32::from(far.heights[row * (far.cells + 1) + column]) * STEP_METERS
            }
        };

        Self { first, corners, heights: (0..corners[0] * corners[1]).map(height).collect() }
    }

    /// The height of a place that is given in cells of the map, if it is near this runway.
    pub(crate) fn height(&self, across: f32, down: f32) -> Option<f32> {
        let (east, south) = (across - self.first[1] as f32, down - self.first[0] as f32);

        if !(0.0..self.corners[1] as f32 - 1.0).contains(&east)
            || !(0.0..self.corners[0] as f32 - 1.0).contains(&south)
        {
            return None;
        }

        let (column, row) = (east as usize, south as usize);
        let at = row * self.corners[1] + column;
        let (east, south) = (east - column as f32, south - row as f32);
        let read = |at: usize| self.heights[at];
        let north_side = read(at) * (1.0 - east) + read(at + 1) * east;
        let south_side = read(at + self.corners[1]) * (1.0 - east) + read(at + self.corners[1] + 1) * east;

        Some(north_side * (1.0 - south) + south_side * south)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::ground::Ground;

    #[test]
    fn every_runway_is_an_even_slope_as_long_as_the_real_one() {
        let ground = Ground::get();

        for airfield in Airfield::all() {
            let (way, middle, half) =
                (airfield.way(), airfield.middle(), airfield.length_meters() / 2.0 + PAD_PAST_END_METERS);
            assert!((2_300.0..2_650.0).contains(&airfield.length_meters()), "{}", airfield.name);

            for step in 0..=200 {
                for across in [-74.0, 0.0, 74.0] {
                    let along = (step as f32 / 100.0 - 1.0) * half;
                    let place = middle + way * along + way.perp() * across;
                    let off = ground.height(place.x, place.y) - airfield.plane_height(place.x, place.y);

                    assert!(off.abs() < 0.01, "{} is {off} m off at {along} {across}", airfield.name);
                }
            }
            for pad in &airfield.pads {
                for (along, across) in
                    pad.along.into_iter().flat_map(|along| pad.across.map(|across| (along, across)))
                {
                    let place = middle + way * along + way.perp() * across;
                    let off = ground.height(place.x, place.y) - airfield.plane_height(place.x, place.y);

                    assert!(off.abs() < 0.01, "{} is {off} m off at {along} {across}", airfield.name);
                }
            }
        }
    }

    /// What is drawn comes from the map, so the two may only differ by how that is rounded.
    #[test]
    fn stands_where_the_map_has_it() {
        let ground = Ground::get();
        let [_, far] = ground.squares();
        let half = far.cells as f32 / 2.0;

        for airfield in Airfield::all() {
            let levelled = Levelled::of(airfield, far);

            for (at, height) in levelled.heights.iter().enumerate() {
                let row = levelled.first[0] + at / levelled.corners[1];
                let column = levelled.first[1] + at % levelled.corners[1];
                let mapped = f32::from(far.heights[row * (far.cells + 1) + column]) * STEP_METERS;

                assert!((mapped - height).abs() < 1.1, "{} {mapped} {height}", airfield.name);
                let (x, z) = ((column as f32 - half) * 100.0, (row as f32 - half) * 100.0);
                assert!((ground.height(x, z) - height.max(0.0)).abs() < 1.1, "{} {height}", airfield.name);
            }
        }
    }

    #[test]
    fn knows_who_is_on_it() {
        for airfield in Airfield::all() {
            let end = &airfield.ends[0];
            let there = Vec3::new(end.east, end.height_meters, end.south);
            let found = Airfield::at(there).expect("an airfield");

            assert_eq!(found.name, airfield.name);
            assert!(found.is_paved(found.spot(there.x, there.z)));
            assert!(!found.is_paved(Spot { along: 0.0, across: 40.0 }));
        }

        assert!(Airfield::at(Vec3::ZERO).is_none());
    }
}
