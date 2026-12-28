//! The gun. Its rounds take their time, so one has to aim ahead.
use crate::air::GRAVITY;
use crate::fight::Side;
use crate::ground::Ground;
use crate::jet::Jet;
use crate::missile::nearest_pass;
use crate::random::Random;
use glam::Vec3;

pub const ROUNDS: u32 = 180;
pub const SECONDS_BETWEEN_ROUNDS: f32 = 1.0 / 28.0;
pub const DAMAGE: f32 = 14.0;
pub const MUZZLE_METERS_PER_SECOND: f32 = 1_050.0;
const LIVES_SECONDS: f32 = 1.4;
const SPREAD: f32 = 0.0025;
/// How near to its middle a round hits a jet.
const JET_RADIUS_METERS: f32 = 9.0;
/// Where it leaves the jet, beyond what it could hit of its own.
const MUZZLE_METERS_AHEAD: f32 = 8.0;

pub struct Round {
    pub by: Side,
    position: Vec3,
    velocity: Vec3,
    seconds_left: f32,
}

impl Round {
    pub fn fire(by: Side, jet: &Jet, random: &mut Random) -> Self {
        let spread = Vec3::new(random.either_way() * SPREAD, random.either_way() * SPREAD, -1.0);
        let along = (jet.attitude * spread).normalize();

        Self {
            by,
            position: jet.position + along * MUZZLE_METERS_AHEAD,
            velocity: jet.velocity + along * MUZZLE_METERS_PER_SECOND,
            seconds_left: LIVES_SECONDS,
        }
    }

    /// Goes on, and tells where it hit: the way that it went by the target's middle.
    pub fn step(&mut self, target: &Jet, seconds: f32) -> Option<[Vec3; 2]> {
        let before = self.position - (target.position - target.velocity * seconds);
        self.velocity.y -= GRAVITY * seconds;
        self.position += self.velocity * seconds;
        self.seconds_left -= seconds;

        let after = self.position - target.position;

        nearest_pass(before, after, JET_RADIUS_METERS).map(|_| [before, after])
    }

    /// Whether its time is up, or it is in the ground.
    pub fn is_spent(&self, ground: &Ground) -> bool {
        self.seconds_left <= 0.0 || ground.holds(self.position)
    }
}
