//! Targets for the range, which fly level circles and never shoot. The drone is slow
//! enough to be caught for a gun pass, and heeds nobody. The rival comes head-on first, and
//! turns as hard as a fight does once it has passed.
use crate::air::GRAVITY;
use crate::fight::{Fight, Side};
use crate::jet::{Controls, MAXIMUM_THROTTLE};
use crate::view::{Motion, PhaseName};
use glam::Vec3;
use libm::{atan2f, atanf};

/// The way that a target flies.
#[derive(Clone, Copy)]
struct Habits {
    speed: f32,
    radius_meters: f32,
    most_bank_radians: f32,
}

const DRONE: Habits = Habits { speed: 210.0, radius_meters: 2_500.0, most_bank_radians: 1.25 };
/// Some four g, which a pilot who pulls harder gains on.
const RIVAL: Habits = Habits { speed: 225.0, radius_meters: 1_350.0, most_bank_radians: 1.36 };

const HEIGHT_METERS: f32 = 4_000.0;
/// How far off its circle it takes to have it fly straight at it, or away, of its radius.
const CLOSES_WITHIN_SHARE: f32 = 0.4;
/// How far beside the pilot the rival aims. It comes nearer than that
const PASSES_ASIDE_METERS: f32 = 500.0;
/// How far ahead it takes a pilot to be whom it cannot see yet.
const CLOSES_FROM_METERS: f32 = 5_000.0;
/// It climbs and sinks to its height no faster than this.
const MOST_CLIMB: f32 = 40.0;
const MOST_LOAD_FACTOR: f32 = 5.5;

#[derive(Clone, Copy)]
struct Circle {
    center: Vec3,
    height: f32,
    /// 1 to the right, -1 to the left
    turn: f32,
}

pub struct Drone {
    side: Side,
    habits: Habits,
    /// Whether it meets the pilot before it turns
    is_rival: bool,
    has_seen: bool,
    circle: Option<Circle>,
    /// The step that it last flew by
    step: u32,
}

impl Drone {
    pub fn new(side: Side) -> Self {
        Self { side, habits: DRONE, is_rival: false, has_seen: false, circle: None, step: 0 }
    }

    /// Comes head-on, and turns to its own left once it has passed.
    pub fn rival(side: Side) -> Self {
        Self { habits: RIVAL, is_rival: true, ..Self::new(side) }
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
            self.has_seen = false;
        }
        self.step = view.step;

        let own = view.you.motion;
        let pilot = view.foe.as_ref().map(|foe| foe.motion.position);

        if self.circle.is_none() {
            let to_pilot = pilot.map(|pilot| pilot - own.position);
            // Whom it has not seen yet is still ahead
            let to_pilot = to_pilot.or((!self.has_seen).then(|| heading(&own) * CLOSES_FROM_METERS));
            self.has_seen |= pilot.is_some();

            match to_pilot.filter(|to_pilot| self.is_rival && to_pilot.dot(heading(&own)) > 0.0) {
                Some(to_pilot) => {
                    // Right shoulder to right shoulder, so that its left turn leads away
                    let beside = heading(&own).cross(Vec3::Y) * PASSES_ASIDE_METERS;
                    let wanted = (to_pilot - beside).with_y(0.0).normalize_or(heading(&own));
                    let height = own.position.y + to_pilot.y;
                    fight.control(self.side, view.step, steer(&own, wanted, 0.0, height, self.habits));

                    return;
                }
                None if self.is_rival => {
                    self.circle = Some(circle_to(&own, -1.0, own.position.y, self.habits));
                }
                None => self.circle = Some(circle_from(&own, self.habits)),
            }
        }

        if let Some(circle) = self.circle {
            fight.control(self.side, view.step, fly(&own, circle, self.habits));
        }
    }
}

fn heading(own: &Motion) -> Vec3 {
    own.velocity.with_y(0.0).normalize_or(Vec3::NEG_Z)
}

/// Turns towards the middle of the map, which keeps all of the circle on it.
fn circle_from(own: &Motion, habits: Habits) -> Circle {
    let right = heading(own).cross(Vec3::Y);

    circle_to(own, if right.dot(own.position) > 0.0 { -1.0 } else { 1.0 }, HEIGHT_METERS, habits)
}

fn circle_to(own: &Motion, turn: f32, height: f32, habits: Habits) -> Circle {
    let right = heading(own).cross(Vec3::Y);

    Circle { center: own.position + right * turn * habits.radius_meters, height, turn }
}

fn fly(own: &Motion, Circle { center, height, turn }: Circle, habits: Habits) -> Controls {
    let radius = habits.radius_meters;
    let out = (own.position - center).with_y(0.0);
    let off = ((out.length() - radius) / (radius * CLOSES_WITHIN_SHARE)).clamp(-1.0, 1.0);
    let out = out.normalize_or(Vec3::X);
    let wanted = out.cross(Vec3::Y) * turn - out * off;
    let speed = own.velocity.length();
    let bank = turn * atanf(speed * speed / (radius * GRAVITY));

    steer(own, wanted, bank, height, habits)
}

/// Turns to where it wants to go, about a bank that it holds anyway.
fn steer(own: &Motion, wanted: Vec3, bank: f32, height: f32, habits: Habits) -> Controls {
    let ahead = heading(own);
    let error = atan2f(wanted.dot(ahead.cross(Vec3::Y)), wanted.dot(ahead));
    let speed = own.velocity.length();
    let bank = (bank + error * 1.5).clamp(-habits.most_bank_radians, habits.most_bank_radians);

    let (up, right) = (own.attitude * Vec3::Y, own.attitude * Vec3::X);
    let climb = ((height - own.position.y) * 0.1).clamp(-MOST_CLIMB, MOST_CLIMB);
    let lift = (1.0 + (climb - own.velocity.y) * 0.5 / GRAVITY) / up.y.max(0.2);
    // The stick asks for a load: none of it holds the path
    let pitch = (lift.clamp(0.0, MOST_LOAD_FACTOR) - up.y) / (9.0 - up.y);

    Controls {
        pitch,
        roll: ((bank - atan2f(-right.y, up.y)) * 2.0).clamp(-1.0, 1.0),
        yaw: 0.0,
        throttle: (0.6 + (habits.speed - speed) * 0.04).clamp(0.0, MAXIMUM_THROTTLE),
        airbrake: ((speed - habits.speed - 20.0) / 30.0).clamp(0.0, 1.0),
        ..Controls::default()
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::fight::{ARENA_METERS, Entry, STEPS_PER_SECOND};
    use crate::jet::Jet;
    use crate::loadout::Loadout;
    use glam::Quat;

    const SETTLES_WITHIN_SECONDS: u32 = 60;
    const WATCHED_SECONDS: u32 = 360;

    #[test]
    fn a_rival_passes_near_and_then_turns_left() {
        let mut fight = Fight::range(Loadout::default(), true, 1).with_entry(Entry::HeadOn);
        let mut rival = Drone::rival(Side::Two);
        fight.be_ready(Side::One);
        let mut nearest = f32::INFINITY;
        let mut turned = 0.0;
        let mut before = None;

        for _ in 0..60 * STEPS_PER_SECOND {
            if fight.has_target() {
                rival.act(&mut fight);
            }
            fight.step();

            if !fight.has_target() {
                continue;
            }
            let [own, foe] = [0, 1].map(|side| fight.combatants[side].jet);
            let meters = own.position.distance(foe.position);
            let way = foe.velocity.with_y(0.0).normalize();

            // Only what it turns once it has passed
            if meters > nearest + 100.0 {
                let from: Vec3 = before.unwrap_or(way);
                turned += from.cross(way).y;
                assert!(foe.velocity.length() > 190.0, "{} m/s", foe.velocity.length());
            }
            nearest = nearest.min(meters);
            before = Some(way);
        }

        assert!((100.0..350.0).contains(&nearest), "{nearest} m");
        // Counted against the clock from above, which is to its left
        assert!(turned > std::f32::consts::PI * 2.0, "{turned} rad");
    }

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
