//! The gun. Its rounds take their time, so one has to aim ahead.
use crate::air::GRAVITY;
use crate::fight::Side;
use crate::ground::Ground;
use crate::jet::Jet;
use crate::missile::nearest_pass;
use crate::random::Random;
use glam::Vec3;

pub const ROUNDS: u32 = 180;
/// The page has the same one, to show where to aim. So no server may change it.
pub const MUZZLE_METERS_PER_SECOND: f32 = 1_050.0;
const LIVES_SECONDS: f32 = 1.4;
/// How near to its middle a round hits a jet.
const JET_RADIUS_METERS: f32 = 9.0;
/// Where it leaves the jet, beyond what it could hit of its own.
const MUZZLE_METERS_AHEAD: f32 = 8.0;

/// What a server may change: see `arms.rs`.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct GunSettings {
    pub rounds_per_second: f32,
    /// How far off its aim a round goes at most, up or down and to either side
    pub spread_radians: f32,
    /// Points that a round takes from what it strikes
    pub damage: f32,
}

impl Default for GunSettings {
    fn default() -> Self {
        Self { rounds_per_second: 28.0, spread_radians: 0.0025, damage: 28.0 }
    }
}

pub struct Round {
    pub by: Side,
    position: Vec3,
    /// Where it was a step ago
    before: Vec3,
    velocity: Vec3,
    seconds_left: f32,
}

impl Round {
    pub fn fire(by: Side, jet: &Jet, spread_radians: f32, random: &mut Random) -> Self {
        let spread =
            Vec3::new(random.either_way() * spread_radians, random.either_way() * spread_radians, -1.0);
        let along = (jet.attitude * spread).normalize();

        Self {
            by,
            position: jet.position + along * MUZZLE_METERS_AHEAD,
            before: jet.position + along * MUZZLE_METERS_AHEAD,
            velocity: jet.velocity + along * MUZZLE_METERS_PER_SECOND,
            seconds_left: LIVES_SECONDS,
        }
    }

    pub fn step(&mut self, seconds: f32) {
        self.before = self.position;
        self.velocity.y -= GRAVITY * seconds;
        self.position += self.velocity * seconds;
        self.seconds_left -= seconds;
    }

    /// Where it hit a jet in its last step: the way that it went by the jet's middle.
    pub fn way_by(&self, target: &Jet, seconds: f32) -> Option<[Vec3; 2]> {
        let before = self.before - (target.position - target.velocity * seconds);
        let after = self.position - target.position;

        nearest_pass(before, after, JET_RADIUS_METERS).map(|_| [before, after])
    }

    /// How fast it meets a jet, metres a second.
    pub fn pace_past(&self, target: &Jet) -> f32 {
        self.velocity.distance(target.velocity)
    }

    /// Whether its time is up, or it is in the ground.
    pub fn is_spent(&self, ground: &Ground) -> bool {
        self.seconds_left <= 0.0 || ground.holds(self.position)
    }
}
