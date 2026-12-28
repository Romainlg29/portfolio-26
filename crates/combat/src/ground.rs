//! The ground under the fight: the Gulf of Porto, in Corsica, as `tools/ground` fetched
//! it. Fine heights where the arena is, and coarse ones round them.
use glam::{Vec2, Vec3};
use std::sync::OnceLock;

/// Cells a side, in both squares. There is a height at each of their corners.
const CELLS: usize = 512;
pub const CORNERS: usize = CELLS + 1;
pub const NEAR_CELL_METERS: f32 = 50.0;
pub const FAR_CELL_METERS: f32 = 200.0;
/// What the heights are counted in. `Rules.ts` has these three too.
pub const STEP_METERS: f32 = 2.0;
/// Between the places at which a line of sight is held against the ground.
const SIGHT_STEP_METERS: f32 = 60.0;
/// The same for where a jet will be, so that no ridge is missed.
const PATH_STEP_SECONDS: f32 = 0.25;

/// A square of heights about the middle, row by row from the north-west.
struct Square {
    heights: Vec<i16>,
    cell_meters: f32,
}

impl Square {
    /// Undoes `pack` of `tools/ground/ground/heights.py`: each height is written as what
    /// it is off a guess from its neighbours, all the low bytes before the high ones.
    fn unpack(packed: &[u8], cell_meters: f32) -> Self {
        let (low, high) = packed.split_at(CORNERS * CORNERS);
        let mut heights = vec![0_i16; CORNERS * CORNERS];

        for (at, (low, high)) in low.iter().zip(high).enumerate() {
            let (row, column) = (at / CORNERS, at % CORNERS);
            let left = if column > 0 { heights[at - 1] } else { 0 };
            let above = if row > 0 { heights[at - CORNERS] } else { 0 };
            let corner = if row > 0 && column > 0 { heights[at - CORNERS - 1] } else { 0 };
            let guess = (left + above - corner).clamp(left.min(above), left.max(above));
            let folded = u16::from_le_bytes([*low, *high]);
            let off = (folded >> 1) as i16 ^ -((folded & 1) as i16);

            heights[at] = guess + off;
        }

        Self { heights, cell_meters }
    }

    /// The height of a place, straight between the four corners round it, or nothing
    /// outside of the square.
    fn height(&self, x: f32, z: f32) -> Option<f32> {
        let half = CELLS as f32 / 2.0;
        let (across, down) = (x / self.cell_meters + half, z / self.cell_meters + half);
        let is_inside = |place: f32| (0.0..CELLS as f32).contains(&place);

        if !is_inside(across) || !is_inside(down) {
            return None;
        }

        let (column, row) = (across as usize, down as usize);
        let (east, south) = (across - column as f32, down - row as f32);
        let at = row * CORNERS + column;
        let read = |at: usize| f32::from(self.heights[at]);
        let north_side = read(at) * (1.0 - east) + read(at + 1) * east;
        let south_side = read(at + CORNERS) * (1.0 - east) + read(at + CORNERS + 1) * east;

        Some((north_side * (1.0 - south) + south_side * south) * STEP_METERS)
    }
}

pub struct Ground {
    near: Square,
    far: Square,
    summit_meters: f32,
}

impl Ground {
    /// The one there is, unpacked when it is first asked for.
    pub fn get() -> &'static Self {
        static GROUND: OnceLock<Ground> = OnceLock::new();

        GROUND.get_or_init(|| {
            let near = Square::unpack(include_bytes!("../ground/near.bin"), NEAR_CELL_METERS);
            let far = Square::unpack(include_bytes!("../ground/far.bin"), FAR_CELL_METERS);
            let summit = near.heights.iter().chain(&far.heights).max().copied().unwrap_or(0);

            Self { near, far, summit_meters: f32::from(summit) * STEP_METERS }
        })
    }

    /// The heights at the corners, in steps, for the page to draw: near, then far.
    pub fn squares(&self) -> [&[i16]; 2] {
        [&self.near.heights, &self.far.heights]
    }

    /// Metres over the sea of the ground at a place, and 0 where the sea is.
    pub fn height(&self, x: f32, z: f32) -> f32 {
        self.near.height(x, z).or_else(|| self.far.height(x, z)).unwrap_or(0.0).max(0.0)
    }

    /// Whether something is in the ground, or in the sea.
    pub fn holds(&self, position: Vec3) -> bool {
        position.y <= 0.0
            || position.y <= self.summit_meters && position.y <= self.height(position.x, position.z)
    }

    /// Whether nothing stands between two places.
    pub fn is_clear(&self, from: Vec3, to: Vec3) -> bool {
        if from.y.min(to.y) > self.summit_meters {
            return true;
        }

        let way = to - from;
        let steps = (Vec2::new(way.x, way.z).length() / SIGHT_STEP_METERS) as u32;

        let place = |step: u32| from + way * (step as f32 / steps as f32);

        // From the lower end up, as nothing stands over the highest summit
        (1..steps)
            .map(|step| place(if way.y < 0.0 { steps - step } else { step }))
            .take_while(|place| place.y <= self.summit_meters)
            .all(|place| !self.holds(place))
    }

    /// The highest ground on the way of whoever flies straight on for some seconds.
    pub fn highest_ahead(&self, position: Vec3, velocity: Vec3, seconds: f32) -> f32 {
        let steps = (seconds / PATH_STEP_SECONDS) as u32;

        (0..=steps)
            .map(|step| position + velocity * (step as f32 * PATH_STEP_SECONDS))
            .map(|place| self.height(place.x, place.z))
            .fold(0.0, f32::max)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::fight::ARENA_METERS;

    /// East and south of the middle, by what is there on a map.
    const GULF: (f32, f32) = (-6_000.0, 0.0);
    /// Capo d'Orto, over the village of Porto
    const CAPO_D_ORTO: (f32, f32) = (3_050.0, 3_150.0);

    #[test]
    fn is_the_gulf_of_porto() {
        let ground = Ground::get();
        let highest_near = |(x, z): (f32, f32)| {
            (-10..=10)
                .flat_map(|east| (-10..=10).map(move |south| (east, south)))
                .map(|(east, south)| ground.height(x + east as f32 * 50.0, z + south as f32 * 50.0))
                .fold(0.0, f32::max)
        };

        assert_eq!(ground.height(GULF.0, GULF.1), 0.0);
        // 1,294 m, less what 50 m of ground even out
        assert!((1_150.0..1_300.0).contains(&highest_near(CAPO_D_ORTO)));
        // Monte Cinto has 2,706 m
        assert!((2_400.0..2_706.0).contains(&ground.summit_meters), "{}", ground.summit_meters);
    }

    #[test]
    fn has_no_step_where_the_coarse_heights_go_on() {
        let ground = Ground::get();
        let edge = CELLS as f32 / 2.0 * NEAR_CELL_METERS;

        assert!(edge > ARENA_METERS);

        for along in -500..500 {
            let along = along as f32 * 25.0;

            for (inside, outside) in
                [((edge - 0.1, along), (edge + 0.1, along)), ((along, 0.1 - edge), (along, -0.1 - edge))]
            {
                let step = ground.height(inside.0, inside.1) - ground.height(outside.0, outside.1);
                assert!(step.abs() < 2.5, "{step} m at {inside:?}");
            }
        }
    }

    #[test]
    fn hides_what_is_behind_a_mountain() {
        let ground = Ground::get();
        let (x, z) = CAPO_D_ORTO;
        let (north, south) = (Vec3::new(x, 700.0, z - 3_000.0), Vec3::new(x, 700.0, z + 3_000.0));

        assert!(!ground.is_clear(north, south));
        assert!(!ground.is_clear(south, north));
        assert!(ground.is_clear(north.with_y(2_500.0), south.with_y(2_500.0)));
        assert!(ground.highest_ahead(north, Vec3::Z * 250.0, 20.0) > 700.0);
    }

    #[test]
    fn is_the_sea_far_out_and_wherever_a_number_leads() {
        let ground = Ground::get();

        assert_eq!(ground.height(1e9, -1e9), 0.0);
        assert_eq!(ground.height(f32::NAN, 0.0), 0.0);
        assert!(ground.holds(Vec3::new(1e9, -0.1, 0.0)));
    }
}
