//! How the air moves: a wind that is stronger the higher one gets, and gusts in it. All of
//! it is worked out from a number that both pilots are told, from where they are and from
//! when it is. So both fly in the same air, and a page can work it out ahead of the server.
use crate::ground::Ground;
use crate::random::Random;
use crate::sky::{DECK_BASE_METERS, DECK_TOP_METERS, Sky};
use glam::{IVec3, Vec3};
use libm::{cosf, floorf, sinf};
use std::f32::consts::TAU;

/// The numbers there are, for a page to keep one in an f32 as it is.
pub const SEEDS: u32 = 1 << 24;

/// Metres a second, from the least to the most there is: over the sea, and high up.
const LOW_WINDS: [f32; 2] = [2.0, 8.0];
const HIGH_WINDS: [f32; 2] = [12.0, 28.0];
/// From where it blows no harder.
const HIGH_METERS: f32 = 10_000.0;
/// How much harder it blows in a storm.
const STORM_BLOWS: f32 = 1.5;
/// How far it turns on the way up, at most and either way.
const VEERS_RADIANS: f32 = 0.7;
/// The gusts go along with the wind of this height.
const CARRIED_AT_METERS: f32 = 4_000.0;

/// How strong gusts are, as a root mean square, in metres a second: in calm air, what the
/// ground stirs up by day and by night, and what a storm adds up to its top and in its cloud.
const CALM_GUSTS: f32 = 0.35;
const DAY_GUSTS: f32 = 0.95;
const NIGHT_GUSTS: f32 = 0.45;
const STORM_GUSTS: f32 = 3.0;
const CLOUD_GUSTS: f32 = 1.5;
/// Over the ground, from where it stirs nothing up any more.
const STIRRED_METERS: f32 = 1_500.0;
/// How soon a storm's air calms down over its cloud, and out of it.
const STORM_FADES_METERS: f32 = 600.0;
/// Under this no gust goes up or down as freely, as the ground is in its way.
const FLOOR_METERS: f32 = 80.0;

/// How large the gusts are, in metres, and what share of their strength each size has. The
/// largest are slow draughts, and the smallest a rattle.
const SIZES: [(f32, f32); 4] = [(1_200.0, 0.65), (350.0, 0.56), (100.0, 0.42), (30.0, 0.28)];
/// The root mean square of `noise`, along each axis.
const NOISE_STRENGTH: f32 = 0.34;
/// Where the wind is felt on each wing.
const WING_METERS: f32 = 4.0;

/// The air of one fight.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Winds {
    seed: u32,
    sky: Sky,
}

/// The air about one jet, for a moment.
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct Breeze {
    /// How it moves there, metres a second along the world's axes
    pub wind: Vec3,
    /// How fast it turns about the jet's length, right wing up, radians a second
    pub rolls: f32,
    /// Whether there is water in it that freezes on what it meets
    pub is_icy: bool,
}

impl Winds {
    /// Of a seed under `SEEDS`.
    pub fn new(seed: u32, sky: Sky) -> Self {
        Self { seed, sky }
    }

    /// The number tells nothing of what else comes from the fight's seed.
    pub fn of_fight(seed: u64, sky: Sky) -> Self {
        let mut random = Random::new(seed ^ 0x57_49_4E_44);

        Self::new((random.share() * SEEDS as f32) as u32, sky)
    }

    pub fn seed(&self) -> u32 {
        self.seed
    }

    /// The wind without its gusts, at a height. It never goes up or down.
    pub fn steady(&self, altitude_meters: f32) -> Vec3 {
        let mut random = Random::new(u64::from(self.seed));
        let mut between = |[least, most]: [f32; 2]| least + (most - least) * random.share();
        let (low, high) = (between(LOW_WINDS), between(HIGH_WINDS));
        let (from, veers) = (between([0.0, TAU]), between([-VEERS_RADIANS, VEERS_RADIANS]));
        let up = (altitude_meters / HIGH_METERS).clamp(0.0, 1.0);
        let speed = (low + (high - low) * up) * if self.sky.is_stormy() { STORM_BLOWS } else { 1.0 };
        let way = from + veers * up;

        Vec3::new(sinf(way), 0.0, -cosf(way)) * speed
    }

    /// How strong the gusts are at a place, metres a second.
    pub fn roughness(&self, position: Vec3) -> f32 {
        let over_ground = position.y - Ground::get().height(position.x, position.z);
        let stirred = (1.0 - over_ground / STIRRED_METERS).clamp(0.0, 1.0);
        let by_ground = stirred * if self.sky.is_dark() { NIGHT_GUSTS } else { DAY_GUSTS };

        if !self.sky.is_stormy() {
            return CALM_GUSTS + by_ground;
        }

        let fading = |meters_past: f32| (1.0 - meters_past / STORM_FADES_METERS).clamp(0.0, 1.0);
        let over_top = fading(position.y - DECK_TOP_METERS);
        let in_cloud = over_top.min(fading(DECK_BASE_METERS - position.y));

        CALM_GUSTS + by_ground + over_top * STORM_GUSTS + in_cloud * CLOUD_GUSTS
    }

    /// The gust alone at a place, for how strong they are there.
    fn gust(&self, position: Vec3, seconds: f32, roughness: f32) -> Vec3 {
        let place = position - self.steady(CARRIED_AT_METERS) * seconds;
        let gust = (0..).zip(SIZES).fold(Vec3::ZERO, |gust, (index, (meters, share))| {
            gust + noise(place / meters, self.seed.wrapping_mul(4).wrapping_add(index)) * share
        });

        gust * (roughness / NOISE_STRENGTH)
    }

    /// What a jet there feels, with its right wing along `right`.
    pub fn about(&self, position: Vec3, right: Vec3, seconds: f32) -> Breeze {
        let roughness = self.roughness(position);
        let [left_gust, right_gust] =
            [-WING_METERS, WING_METERS].map(|aside| self.gust(position + right * aside, seconds, roughness));
        let over_ground = position.y - Ground::get().height(position.x, position.z);
        let freely = (over_ground / FLOOR_METERS).clamp(0.0, 1.0);
        let gust = (left_gust + right_gust) / 2.0 * Vec3::new(1.0, freely, 1.0);
        let up = right.cross(Vec3::Y).cross(right).normalize_or(Vec3::Y);

        Breeze {
            wind: self.steady(position.y) + gust,
            rolls: (right_gust - left_gust).dot(up) * freely / (2.0 * WING_METERS),
            is_icy: self.sky.is_stormy() && (DECK_BASE_METERS..DECK_TOP_METERS).contains(&position.y),
        }
    }
}

/// How the air about a jet moves by itself as it breaks away from the wing. It goes by where
/// the jet is, so that it is the same wherever the flight is worked out: along each axis
/// from -1 to 1.
pub(crate) fn unrest(position: Vec3, meters: f32) -> Vec3 {
    noise(position / meters, 0x55_4E)
}

/// Goes smoothly from one number to another over each metre, every way. The numbers are from
/// -1 to 1, others along each axis, and always the same.
fn noise(place: Vec3, seed: u32) -> Vec3 {
    let cell = Vec3::new(floorf(place.x), floorf(place.y), floorf(place.z));
    let within = place - cell;
    let share = within * within * (Vec3::splat(3.0) - 2.0 * within);
    let cell = cell.as_ivec3();
    let along = |y: i32, z: i32| {
        let [near, far] = [0, 1].map(|x| drawn(cell + IVec3::new(x, y, z), seed));

        near + (far - near) * share.x
    };
    let level = |z: i32| {
        let (low, high) = (along(0, z), along(1, z));

        low + (high - low) * share.y
    };
    let (near, far) = (level(0), level(1));

    near + (far - near) * share.z
}

/// Three numbers from -1 to 1 for the corner of a cell.
fn drawn(corner: IVec3, seed: u32) -> Vec3 {
    let mut bits = seed.wrapping_mul(0x9E37_79B1);

    for part in corner.to_array() {
        bits = (bits ^ part as u32).wrapping_mul(0x85EB_CA6B);
        bits ^= bits >> 15;
    }
    bits = bits.wrapping_mul(0xC2B2_AE35);
    bits ^= bits >> 16;

    let part = |shift: u32| (bits >> shift & 1023) as f32 / 511.5 - 1.0;

    Vec3::new(part(0), part(10), part(20))
}

/// The angle of a wing at which the air begins to break away from it, and how much further
/// it shakes the jet all it can.
const SHAKES_FROM_RADIANS: f32 = 0.28;
const SHAKES_OVER_RADIANS: f32 = 0.12;

/// How hard that shakes the jet, from 0 to 1.
pub(crate) fn buffet(angle_of_attack_radians: f32) -> f32 {
    let share = ((angle_of_attack_radians.abs() - SHAKES_FROM_RADIANS) / SHAKES_OVER_RADIANS).clamp(0.0, 1.0);

    share * share * (3.0 - 2.0 * share)
}

#[cfg(test)]
mod tests {
    use super::*;
    use libm::sqrtf;

    /// Along a flight of a minute at 250 m/s: how strong its gusts are, and the wind's
    /// greatest change from one step to the next.
    fn flown_through(winds: Winds, altitude: f32) -> (f32, f32) {
        let steps = 60 * 60;
        let mut squares = 0.0;
        let mut greatest: f32 = 0.0;
        let mut last = None;

        for step in 0..steps {
            let seconds = step as f32 / 60.0;
            let position = Vec3::new(-40_000.0, altitude, 250.0 * seconds);
            let Breeze { wind, .. } = winds.about(position, Vec3::X, seconds);
            squares += (wind - winds.steady(altitude)).length_squared() / 3.0;
            greatest = greatest.max(last.map_or(0.0, |last: Vec3| last.distance(wind)));
            last = Some(wind);
        }

        (sqrtf(squares / steps as f32), greatest)
    }

    #[test]
    fn gusts_are_as_strong_as_they_are_said_to_be() {
        for (sky, altitude) in [(Sky::Day, 9_000.0), (Sky::Day, 500.0), (Sky::Storm, 6_500.0)] {
            let mean =
                (0..20).map(|seed| flown_through(Winds::new(seed, sky), altitude).0).sum::<f32>() / 20.0;
            let said = Winds::new(0, sky).roughness(Vec3::new(-40_000.0, altitude, 0.0));

            assert!((mean / said - 1.0).abs() < 0.2, "{sky:?} at {altitude}: {mean}, not {said}");
        }
    }

    #[test]
    fn never_jumps() {
        for seed in 0..20 {
            let (_, greatest) = flown_through(Winds::new(seed, Sky::NightStorm), 6_500.0);

            assert!(greatest < 3.0, "{greatest}");
        }
    }

    #[test]
    fn a_storm_is_rough_up_to_its_top_only() {
        let at = |sky, altitude| Winds::new(1, sky).roughness(Vec3::new(-40_000.0, altitude, 0.0));

        assert!(at(Sky::Storm, 4_000.0) > 5.0 * at(Sky::Day, 4_000.0));
        assert!(at(Sky::Storm, 6_500.0) > at(Sky::Storm, 4_000.0), "worst in the cloud");
        assert_eq!(at(Sky::Storm, 9_000.0), at(Sky::Day, 9_000.0));
        assert!(at(Sky::Day, 100.0) > 2.0 * at(Sky::Day, 4_000.0), "the ground stirs it up");
        assert!(at(Sky::Night, 100.0) < at(Sky::Day, 100.0));
    }

    #[test]
    fn blows_harder_high_up_and_another_way_in_each_fight() {
        let mut ways = Vec::new();

        for seed in 0..100 {
            let winds = Winds::of_fight(seed, Sky::Day);
            let (low, high) = (winds.steady(0.0), winds.steady(10_000.0));
            assert!(winds.seed() < SEEDS);
            assert!((2.0..=8.01).contains(&low.length()) && (12.0..=28.01).contains(&high.length()));
            assert!(low.angle_between(high) < VEERS_RADIANS + 0.01 && high.y == 0.0);
            ways.push(high.normalize());
        }

        let mean = ways.iter().sum::<Vec3>() / ways.len() as f32;
        assert!(mean.length() < 0.25, "from everywhere: {mean}");
    }
}
