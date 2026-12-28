//! A target for the range: it flies a level circle, slowly enough to be caught for a
//! gun pass, and heeds nobody.
use crate::air::GRAVITY;
use crate::fight::{Fight, Side};
use crate::jet::{Controls, MAXIMUM_THROTTLE};
use crate::view::{Motion, PhaseName};
use glam::Vec3;
use libm::{atan2f, atanf};

const HEIGHT_METERS: f32 = 4_000.0;
const SPEED: f32 = 210.0;
const RADIUS_METERS: f32 = 2_500.0;
/// How far off its circle it takes to have it fly straight at it, or away.
const CLOSES_WITHIN_METERS: f32 = 1_000.0;
/// It climbs and sinks to its height no faster than this.
const MOST_CLIMB: f32 = 40.0;
const MOST_BANK_RADIANS: f32 = 1.25;
const MOST_LOAD_FACTOR: f32 = 4.0;

#[derive(Clone, Copy)]
struct Circle {
    center: Vec3,
    /// 1 to the right, -1 to the left
    turn: f32,
}

pub struct Drone {
    side: Side,
    circle: Option<Circle>,
    /// The step that it last flew by
    step: u32,
}

impl Drone {
    pub fn new(side: Side) -> Self {
        Self { side, circle: None, step: 0 }
    }

    /// Does its part, before each step of the fight.
    pub fn act(&mut self, fight: &mut Fight) {
        let view = fight.view(self.side);

        match view.phase {
            PhaseName::Waiting => return fight.be_ready(self.side),
            PhaseName::Live => {}
            _ => return,
        }

        // Nothing flew it for a while: this is the next jet, somewhere else
        if view.step > self.step + 1 {
            self.circle = None;
        }
        self.step = view.step;

        let own = view.you.motion;
        let circle = *self.circle.get_or_insert_with(|| circle_from(&own));
        fight.control(self.side, view.step, fly(&own, circle));
    }
}

fn heading(own: &Motion) -> Vec3 {
    own.velocity.with_y(0.0).normalize_or(Vec3::NEG_Z)
}

/// Turns towards the middle of the map, which keeps all of the circle on it.
fn circle_from(own: &Motion) -> Circle {
    let right = heading(own).cross(Vec3::Y);
    let turn = if right.dot(own.position) > 0.0 { -1.0 } else { 1.0 };

    Circle { center: own.position + right * turn * RADIUS_METERS, turn }
}

fn fly(own: &Motion, Circle { center, turn }: Circle) -> Controls {
    let ahead = heading(own);
    let out = (own.position - center).with_y(0.0);
    let off = ((out.length() - RADIUS_METERS) / CLOSES_WITHIN_METERS).clamp(-1.0, 1.0);
    let out = out.normalize_or(Vec3::X);
    let wanted = out.cross(Vec3::Y) * turn - out * off;
    let error = atan2f(wanted.dot(ahead.cross(Vec3::Y)), wanted.dot(ahead));
    let speed = own.velocity.length();
    let bank = (turn * atanf(speed * speed / (RADIUS_METERS * GRAVITY)) + error * 1.5)
        .clamp(-MOST_BANK_RADIANS, MOST_BANK_RADIANS);

    let (up, right) = (own.attitude * Vec3::Y, own.attitude * Vec3::X);
    let climb = ((HEIGHT_METERS - own.position.y) * 0.1).clamp(-MOST_CLIMB, MOST_CLIMB);
    let lift = (1.0 + (climb - own.velocity.y) * 0.5 / GRAVITY) / up.y.max(0.3);
    // The stick asks for a load: none of it holds the path
    let pitch = (lift.clamp(0.0, MOST_LOAD_FACTOR) - up.y) / (9.0 - up.y);

    Controls {
        pitch,
        roll: ((bank - atan2f(-right.y, up.y)) * 2.0).clamp(-1.0, 1.0),
        yaw: 0.0,
        throttle: (0.6 + (SPEED - speed) * 0.04).clamp(0.0, MAXIMUM_THROTTLE),
        airbrake: ((speed - SPEED - 20.0) / 30.0).clamp(0.0, 1.0),
        ..Controls::default()
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::fight::{ARENA_METERS, STEPS_PER_SECOND};
    use crate::jet::Jet;
    use crate::loadout::Loadout;
    use glam::Quat;

    const SETTLES_WITHIN_SECONDS: u32 = 60;
    const WATCHED_SECONDS: u32 = 360;

    #[test]
    fn circles_slow_and_level_over_the_island_from_wherever_it_comes_in() {
        // Where the pilot is, and which way they fly, in quarter turns: the target
        // comes in ahead of that, over the sea, low in the mountains, and by the map's end
        let starts = [
            (Vec3::new(0.0, 4_500.0, 0.0), 0),
            (Vec3::new(0.0, 2_000.0, -6_000.0), 0),
            (Vec3::new(6_000.0, 7_000.0, 0.0), 1),
            (Vec3::new(-7_000.0, 4_000.0, 3_000.0), 2),
            (Vec3::new(4_000.0, 3_000.0, 6_000.0), 3),
            (Vec3::new(-10_000.0, 5_000.0, 0.0), 1),
            (Vec3::new(18_000.0, 2_700.0, -8_000.0), 0),
            (Vec3::new(40_000.0, 2_500.0, 20_000.0), 3),
            (Vec3::new(ARENA_METERS - 500.0, 4_000.0, 0.0), 3),
        ];

        for (position, quarters) in starts {
            let mut fight = Fight::range(Loadout::default(), true, 1);
            let mut drone = Drone::new(Side::Two);
            let attitude = Quat::from_rotation_y(f32::from(quarters as u8) * std::f32::consts::FRAC_PI_2);
            let held = Jet::new(position, attitude, 250.0);
            fight.be_ready(Side::One);
            let mut flown = 0;

            while flown < WATCHED_SECONDS * STEPS_PER_SECOND {
                // The pilot stays where they are, far from any harm
                fight.combatants[0].jet = held;

                if fight.has_target() {
                    drone.act(&mut fight);
                }
                fight.step();
                assert!(fight.outcome().is_none());

                if !fight.has_target() {
                    assert_eq!(flown, 0, "it left from {position}");
                    continue;
                }
                flown += 1;

                let jet = fight.combatants[1].jet;
                let from_middle = jet.position.with_y(0.0).length();
                assert!(from_middle < ARENA_METERS, "{from_middle} m out, from {position}");

                if flown > SETTLES_WITHIN_SECONDS * STEPS_PER_SECOND {
                    let (height, speed) = (jet.position.y, jet.velocity.length());
                    assert!((height - HEIGHT_METERS).abs() < 300.0, "{height} m up, from {position}");
                    assert!((195.0..230.0).contains(&speed), "{speed} m/s, from {position}");
                }
            }
        }
    }
}
