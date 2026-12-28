//! How a jet flies: a point with an attitude, lift, drag and thrust, and a computer
//! between the stick and the wings that never lets it stall or pull too much. Its
//! numbers are of the class of a Rafale, and `flies_like_its_class` holds them to what
//! is published of that and of the F-16.
use crate::air::{GRAVITY, density, relative_density, speed_of_sound};
use crate::airframe::{Airframe, Part};
use glam::{Quat, Vec3};
use libm::{atan2f, powf};
use serde::Deserialize;

/// With half its fuel and nothing hung on it.
pub const CLEAN_MASS_KILOGRAMS: f32 = 18_000.0;
const WING_SQUARE_METERS: f32 = 60.0;

/// Both engines at sea level, newtons.
const DRY_THRUST: f32 = 140_000.0;
const REHEAT_THRUST: f32 = 212_000.0;
/// Of dry thrust, with the lever at its stop.
const IDLE_SHARE: f32 = 0.05;
const SPOOL_SECONDS: f32 = 0.8;
/// The lever as in aeronautic: dry up to 1, then the reheat up to here.
pub const MAXIMUM_THROTTLE: f32 = 1.1;

const LIFT_SLOPE_PER_RADIAN: f32 = 3.4;
const MOST_ALPHA_RADIANS: f32 = 0.41;
const LEAST_ALPHA_RADIANS: f32 = -0.2;
const PARASITIC_DRAG: f32 = 0.019;
/// What shock waves add, once it is faster than sound.
const WAVE_DRAG: f32 = 0.032;
const INDUCED_DRAG: f32 = 0.145;
const AIRBRAKE_DRAG: f32 = 0.06;
const SIDE_SLOPE_PER_RADIAN: f32 = 1.0;

const MOST_LOAD_FACTOR: f32 = 9.0;
const LEAST_LOAD_FACTOR: f32 = -3.2;
const ROLL_RATE: f32 = 4.2;
const PEDAL_SIDESLIP_RADIANS: f32 = 0.1;
/// How far one engine alone turns the nose, and one wing alone, as the elevons are too
/// far in to hold all of it. Pedals do.
const ENGINE_SIDESLIP_RADIANS: f32 = 0.09;
const WING_SIDESLIP_RADIANS: f32 = 0.09;
/// How fast it would roll at its most lift, were there a wing on one side only.
const LEAN_ROLL_RATE: f32 = 4.0;
/// How much of that the computer takes out by itself.
const TRIMMED_ROLL_RATE: f32 = 0.25;
/// And how fast at any angle: a torn jet wants to roll even when it flies level, and
/// the pilot has to hold it up.
const DRIFT_ROLL_RATE: f32 = 0.9;
/// The same for engines, were one alone at full thrust.
const ENGINE_ROLL_RATE: f32 = 0.15;
const MOST_PITCH_RATE: f32 = 1.4;
/// Pascals from which the surfaces have all their force.
const FULL_AUTHORITY_PRESSURE: f32 = 12_000.0;
const LEAST_AUTHORITY: f32 = 0.15;
/// How soon it turns as asked, seconds.
const RESPONSE_SECONDS: f32 = 0.14;
/// How fast it closes in on the angle it wants, each second.
const ANGLE_GAIN: f32 = 4.0;
/// Slower than this there is no telling where the air comes from.
const LEAST_AIRSPEED: f32 = 1.0;

/// What a pilot holds, as aeronautic's `PilotInput` has it: stick aft, stick right
/// and right pedal are positive.
#[derive(Clone, Copy, Debug, Default, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Controls {
    pub pitch: f32,
    pub roll: f32,
    #[serde(default)]
    pub yaw: f32,
    pub throttle: f32,
    #[serde(default)]
    pub airbrake: f32,
    /// Fires the gun for as long as it is held
    #[serde(default)]
    pub is_firing: bool,
}

impl Controls {
    /// Within what a stick can do, whatever was sent. No JSON holds a NaN, but a
    /// number too large for an f32 becomes an infinity.
    pub fn within_reach(self) -> Self {
        let clean = |value: f32, least: f32, most: f32| {
            if value.is_finite() { value.clamp(least, most) } else { 0.0 }
        };

        Self {
            pitch: clean(self.pitch, -1.0, 1.0),
            roll: clean(self.roll, -1.0, 1.0),
            yaw: clean(self.yaw, -1.0, 1.0),
            throttle: clean(self.throttle, 0.0, MAXIMUM_THROTTLE),
            airbrake: clean(self.airbrake, 0.0, 1.0),
            is_firing: self.is_firing,
        }
    }
}

impl Airframe {
    /// The stick that holds a torn jet level, in level flight.
    pub(crate) fn roll_trim(&self) -> f32 {
        -self.lean() * DRIFT_ROLL_RATE / (ROLL_RATE * self.roll_share())
    }
}

/// What the load does to the flight.
#[derive(Clone, Copy, Debug)]
pub struct Burden {
    pub mass_kilograms: f32,
    pub drag_area_square_meters: f32,
}

#[derive(Clone, Copy, Debug)]
pub struct Jet {
    pub position: Vec3,
    pub velocity: Vec3,
    pub attitude: Quat,
    /// Nose up, right wing down and nose right, radians a second
    pub pitch_rate: f32,
    pub roll_rate: f32,
    pub yaw_rate: f32,
    /// What the engines have reached of what the lever asks
    pub throttle: f32,
    pub angle_of_attack_radians: f32,
    pub load_factor: f32,
    /// What it still has to fly with
    pub airframe: Airframe,
}

impl Jet {
    pub fn new(position: Vec3, attitude: Quat, meters_per_second: f32) -> Self {
        Self {
            position,
            velocity: attitude * Vec3::NEG_Z * meters_per_second,
            attitude,
            pitch_rate: 0.0,
            roll_rate: 0.0,
            yaw_rate: 0.0,
            throttle: 0.8,
            angle_of_attack_radians: 0.0,
            load_factor: 1.0,
            airframe: Airframe::default(),
        }
    }

    pub fn nose(&self) -> Vec3 {
        self.attitude * Vec3::NEG_Z
    }

    pub fn is_in_reheat(&self) -> bool {
        self.throttle > 1.0 && self.airframe.has_reheat()
    }

    pub fn step(&mut self, controls: &Controls, burden: &Burden, seconds: f32) {
        self.throttle += (controls.throttle - self.throttle) * (seconds / SPOOL_SECONDS).min(1.0);

        let (up, right) = (self.attitude * Vec3::Y, self.attitude * Vec3::X);
        let speed = self.velocity.length().max(LEAST_AIRSPEED);
        let through_air = self.attitude.inverse() * self.velocity;
        let alpha = atan2f(-through_air.y, -through_air.z);
        let sideslip = atan2f(through_air.x, (-through_air.z).max(LEAST_AIRSPEED));
        let pressure = 0.5 * density(self.position.y) * speed * speed;
        let wing_force = pressure * WING_SQUARE_METERS;

        // Lift
        let lift_share = self.airframe.lift_share();
        let lift_coefficient = lift_coefficient(alpha) * lift_share;
        let lift = wing_force * lift_coefficient;
        let along_path = self.velocity / speed;
        let lift_direction = right.cross(along_path).normalize_or(up);

        // Drag
        let mach = speed / speed_of_sound(self.position.y);
        let drag_coefficient = straight_drag(mach)
            + self.airframe.torn_drag()
            // The shorter the wings, the more it costs to be held up by them
            + INDUCED_DRAG * lift_coefficient * lift_coefficient / (lift_share * lift_share)
            + AIRBRAKE_DRAG * controls.airbrake
            + sideslip * sideslip;
        let drag = wing_force * drag_coefficient + pressure * burden.drag_area_square_meters;

        let side = -wing_force * SIDE_SLOPE_PER_RADIAN * sideslip.clamp(-1.0, 1.0);
        let engines = [Part::LeftEngine, Part::RightEngine].map(|engine| {
            let throttle = self.throttle.min(self.airframe.most_throttle(engine));

            self.airframe.thrust_share(engine) * thrust(throttle, self.position.y, mach) / 2.0
        });
        let force = self.nose() * (engines[0] + engines[1]) + lift_direction * lift - along_path * drag
            + right * side;
        let mass = burden.mass_kilograms;
        let weight = mass * GRAVITY;

        self.turn(
            controls,
            &Flow {
                alpha,
                sideslip,
                speed,
                pressure,
                wing_force: wing_force * lift_share,
                lift,
                side,
                weight,
            },
            up.y,
            right.y,
            seconds,
        );

        self.angle_of_attack_radians = alpha;
        self.load_factor = lift / weight;
        self.velocity += (force / mass - Vec3::Y * GRAVITY) * seconds;
        self.position += self.velocity * seconds;
    }

    /// The flight computer: the stick asks for a load, the pedals for a sideslip,
    /// and the nose follows the path as it bends.
    fn turn(&mut self, controls: &Controls, flow: &Flow, up_share: f32, right_share: f32, seconds: f32) {
        let airframe = self.airframe;
        let end =
            airframe.load_share() * if controls.pitch >= 0.0 { MOST_LOAD_FACTOR } else { LEAST_LOAD_FACTOR };
        // A stick let go holds the path, whichever way up
        let load_factor = up_share + (end - up_share) * controls.pitch.abs();
        let wanted_alpha = (load_factor * flow.weight / (flow.wing_force * LIFT_SLOPE_PER_RADIAN).max(1.0))
            .clamp(LEAST_ALPHA_RADIANS, MOST_ALPHA_RADIANS);
        let bend = |share: f32| share * GRAVITY / flow.speed.max(40.0);
        let path_pitch_rate = bend(flow.lift / flow.weight - up_share);
        let path_yaw_rate = bend(flow.side / flow.weight - right_share);

        // What is torn answers later, and turns its nose slower
        let agility = airframe.pitch_share();
        let pitch_rate = path_pitch_rate + ANGLE_GAIN * (wanted_alpha - flow.alpha);
        let engines_lean = airframe.thrust_share(Part::LeftEngine) - airframe.thrust_share(Part::RightEngine);
        let pulled_aside = engines_lean * self.throttle.min(1.0) * ENGINE_SIDESLIP_RADIANS
            + airframe.lean() * WING_SIDESLIP_RADIANS;
        let yaw_rate = path_yaw_rate
            + ANGLE_GAIN
                * airframe.yaw_share()
                * (flow.sideslip + controls.yaw * PEDAL_SIDESLIP_RADIANS + pulled_aside);
        let authority = (flow.pressure / FULL_AUTHORITY_PRESSURE).clamp(LEAST_AUTHORITY, 1.0);
        // The harder it pulls, the more the better wing rolls it over the other one
        let leaning = airframe.lean() * flow.alpha / MOST_ALPHA_RADIANS * LEAN_ROLL_RATE;
        let untrimmed = leaning - leaning.clamp(-TRIMMED_ROLL_RATE, TRIMMED_ROLL_RATE)
            + airframe.lean() * DRIFT_ROLL_RATE
            + engines_lean * self.throttle.min(1.0) * ENGINE_ROLL_RATE;
        let roll_rate = (controls.roll * ROLL_RATE * airframe.roll_share() + untrimmed) * authority;
        let response = (seconds / RESPONSE_SECONDS * agility).min(1.0);
        let most_pitch_rate = MOST_PITCH_RATE * agility;

        self.pitch_rate += (pitch_rate.clamp(-most_pitch_rate, most_pitch_rate) - self.pitch_rate) * response;
        self.yaw_rate += (yaw_rate.clamp(-1.0, 1.0) - self.yaw_rate) * response;
        self.roll_rate += (roll_rate - self.roll_rate) * response;

        let turned = Vec3::new(self.pitch_rate, -self.yaw_rate, -self.roll_rate) * seconds;
        self.attitude = (self.attitude * Quat::from_scaled_axis(turned)).normalize();
    }
}

/// The air about the jet, and what it does to it, in newtons and radians.
struct Flow {
    alpha: f32,
    sideslip: f32,
    speed: f32,
    pressure: f32,
    /// With what is left of the wings
    wing_force: f32,
    lift: f32,
    side: f32,
    weight: f32,
}

/// In line with the angle up to the most it holds, then less and less.
fn lift_coefficient(alpha: f32) -> f32 {
    let held = alpha.clamp(-MOST_ALPHA_RADIANS, MOST_ALPHA_RADIANS);
    let beyond = (alpha - held).abs();

    LIFT_SLOPE_PER_RADIAN * held * (1.0 - beyond).max(0.0)
}

/// Without any lift.
fn straight_drag(mach: f32) -> f32 {
    PARASITIC_DRAG + WAVE_DRAG * smooth_step((mach - 0.9) / 0.25)
}

fn thrust(throttle: f32, altitude_meters: f32, mach: f32) -> f32 {
    let dry = IDLE_SHARE + (1.0 - IDLE_SHARE) * throttle.min(1.0);
    let reheat = ((throttle - 1.0) / (MAXIMUM_THROTTLE - 1.0)).clamp(0.0, 1.0);
    let at_sea_level = DRY_THRUST * dry + (REHEAT_THRUST - DRY_THRUST) * reheat;

    at_sea_level * powf(relative_density(altitude_meters), 0.6) * (1.0 + 0.25 * mach.min(2.0))
}

fn smooth_step(share: f32) -> f32 {
    let share = share.clamp(0.0, 1.0);

    share * share * (3.0 - 2.0 * share)
}

#[cfg(test)]
mod tests {
    use super::*;

    const STEP: f32 = 1.0 / 60.0;
    const CLEAN: Burden = Burden { mass_kilograms: 19_000.0, drag_area_square_meters: 0.0 };

    fn level(altitude: f32, speed: f32) -> Jet {
        Jet::new(Vec3::Y * altitude, Quat::IDENTITY, speed)
    }

    fn fly(jet: &mut Jet, controls: Controls, seconds: f32) {
        for _ in 0..(seconds / STEP) as u32 {
            jet.step(&controls, &CLEAN, STEP);
        }
    }

    #[test]
    fn holds_its_path_with_the_stick_let_go() {
        let mut jet = level(3000.0, 230.0);
        fly(&mut jet, Controls { throttle: 0.6, ..Controls::default() }, 20.0);

        assert!((jet.position.y - 3000.0).abs() < 150.0, "{jet:?}");
        assert!((jet.load_factor - 1.0).abs() < 0.05, "{jet:?}");
        assert!(jet.position.x.abs() < 1.0, "{jet:?}");
    }

    #[test]
    fn pulls_nine_g_when_fast_and_never_more() {
        let mut jet = level(1000.0, 300.0);
        let mut most: f32 = 0.0;

        for _ in 0..180 {
            jet.step(&Controls { pitch: 1.0, throttle: 1.1, ..Controls::default() }, &CLEAN, STEP);
            most = most.max(jet.load_factor);
        }

        assert!((8.0..9.9).contains(&most), "{most}");
        assert!(jet.nose().y > 0.5, "{jet:?}");
    }

    #[test]
    fn stays_within_its_angle_when_slow() {
        let mut jet = level(3000.0, 110.0);

        for _ in 0..600 {
            jet.step(&Controls { pitch: 1.0, throttle: 0.2, ..Controls::default() }, &CLEAN, STEP);
            assert!(jet.angle_of_attack_radians < MOST_ALPHA_RADIANS + 0.12, "{jet:?}");
        }
    }

    #[test]
    fn answers_the_stick_the_way_it_is_moved() {
        let mut jet = level(3000.0, 250.0);
        fly(&mut jet, Controls { roll: 1.0, throttle: 0.8, ..Controls::default() }, 0.35);
        assert!((jet.attitude * Vec3::X).y < -0.3, "the right wing goes down: {jet:?}");

        fly(&mut jet, Controls { pitch: 0.6, throttle: 1.0, ..Controls::default() }, 3.0);
        assert!(jet.velocity.x > 60.0, "and it turns right: {jet:?}");

        let mut jet = level(3000.0, 250.0);
        fly(&mut jet, Controls { yaw: 1.0, throttle: 0.8, ..Controls::default() }, 1.0);
        assert!(jet.nose().x > 0.05, "a right pedal turns the nose right: {jet:?}");
    }

    fn without(part: Part) -> Airframe {
        let mut airframe = Airframe::default();
        airframe.0[part as usize] = 0.0;

        airframe
    }

    #[test]
    fn flies_on_with_one_wing_but_far_worse() {
        let mut jet = Jet { airframe: without(Part::LeftWing), ..level(3000.0, 230.0) };
        fly(&mut jet, Controls { throttle: 0.9, ..Controls::default() }, 1.0);
        assert!((jet.attitude * Vec3::X).y > 0.2, "a stick let go lets it roll over the stump: {jet:?}");

        // The pilot holds it up against that
        let mut jet = Jet { airframe: without(Part::LeftWing), ..level(3000.0, 230.0) };

        for _ in 0..60 * 20 {
            let roll = ((jet.attitude * Vec3::X).y * 3.0 + 0.16).clamp(-1.0, 1.0);
            jet.step(&Controls { roll, throttle: 0.9, ..Controls::default() }, &CLEAN, STEP);
        }

        assert!((jet.position.y - 3000.0).abs() < 400.0, "and can fly on: {jet:?}");
        assert!((jet.attitude * Vec3::X).y.abs() < 0.2, "{jet:?}");

        let turned = |airframe: Airframe| {
            let mut jet = Jet { airframe, ..level(3000.0, 230.0) };
            let mut most: f32 = 0.0;

            for _ in 0..90 {
                jet.step(&Controls { pitch: 1.0, throttle: 1.1, ..Controls::default() }, &CLEAN, STEP);
                most = most.max(jet.load_factor);
            }

            (most, (jet.attitude * Vec3::X).y, jet.velocity.length())
        };
        let ((whole, _, _), (torn, right_up, _)) =
            (turned(Airframe::default()), turned(without(Part::LeftWing)));
        assert!(torn < whole * 0.8, "{torn} {whole}");
        assert!(right_up > 0.3, "it rolls over the stump: {right_up}");
        let (_, mirrored, _) = turned(without(Part::RightWing));
        assert!((mirrored + right_up).abs() < 0.05, "either way: {mirrored} {right_up}");
    }

    #[test]
    fn what_is_holed_is_felt_before_it_breaks() {
        let mut holed = Airframe::default();
        holed.0[Part::LeftWing as usize] = 0.5;
        let after = |airframe: Airframe, controls: Controls, seconds: f32| {
            let mut jet = Jet { airframe, ..level(3000.0, 230.0) };
            fly(&mut jet, controls, seconds);

            jet
        };
        let let_go = Controls { throttle: 0.9, ..Controls::default() };
        assert!((after(holed, let_go, 2.0).attitude * Vec3::X).y > 0.1, "it drifts that way");
        let pull = Controls { pitch: 1.0, throttle: 1.1, ..Controls::default() };
        let (whole, torn) = (after(Airframe::default(), pull, 2.0), after(holed, pull, 2.0));
        assert!(torn.load_factor < whole.load_factor * 0.85, "{torn:?} {whole:?}");
        assert!(torn.velocity.length() < whole.velocity.length() + 30.0, "{torn:?}");
    }

    #[test]
    fn an_engine_less_costs_speed_and_turns_the_nose() {
        let after = |airframe: Airframe| {
            let mut jet = Jet { airframe, ..level(3000.0, 230.0) };
            fly(&mut jet, Controls { throttle: 1.1, ..Controls::default() }, 15.0);

            jet
        };
        let (both, one) = (after(Airframe::default()), after(without(Part::RightEngine)));
        assert!(one.velocity.length() < both.velocity.length() - 60.0, "{one:?}");
        assert!(one.velocity.length() > 200.0, "it still holds itself up: {one:?}");
        assert!(one.velocity.x > 5.0, "towards the engine that stopped: {one:?}");

        let mut none = without(Part::RightEngine);
        none.0[Part::LeftEngine as usize] = 0.0;
        let glider = after(none);
        assert!(glider.velocity.length() < 200.0 && !glider.is_in_reheat(), "{glider:?}");
    }

    #[test]
    fn has_a_top_speed_that_the_reheat_and_a_clean_wing_raise() {
        let after = |throttle: f32, drag_area_square_meters: f32| {
            let mut jet = level(5000.0, 280.0);
            let burden = Burden { drag_area_square_meters, ..CLEAN };

            for _ in 0..60 * 90 {
                jet.step(&Controls { throttle, ..Controls::default() }, &burden, STEP);
            }

            jet.velocity.length()
        };
        let (dry, reheat, laden) = (after(1.0, 0.0), after(1.1, 0.0), after(1.1, 0.5));

        assert!((250.0..420.0).contains(&dry), "{dry}");
        assert!((dry + 50.0..700.0).contains(&reheat), "{reheat}");
        assert!(laden < reheat - 20.0, "{laden} {reheat}");
    }

    #[test]
    fn survives_whatever_a_page_sends() {
        let controls: Controls =
            serde_json::from_str(r#"{ "pitch": 1e39, "roll": -50, "throttle": 9 }"#).unwrap();

        assert_eq!(controls.within_reach(), Controls { roll: -1.0, throttle: 1.1, ..Controls::default() });
    }

    /// What it does at one height and speed, in full reheat with its missiles aboard.
    struct Point {
        mach: f32,
        /// Degrees a second, for a moment and for as long as one likes
        instant_turn: f32,
        sustained_turn: f32,
        /// Metres a second, straight up at an even speed
        climb: f32,
    }

    fn points(altitude: f32) -> Vec<Point> {
        let weight = CLEAN.mass_kilograms * GRAVITY;

        (80..700)
            .map(|speed| {
                let speed = speed as f32;
                let mach = speed / speed_of_sound(altitude);
                let wing_force = 0.5 * density(altitude) * speed * speed * WING_SQUARE_METERS;
                let thrust = thrust(MAXIMUM_THROTTLE, altitude, mach);
                let turn = |lift: f32| {
                    let load_factor = (lift * wing_force / weight).min(MOST_LOAD_FACTOR);

                    (load_factor * load_factor - 1.0).max(0.0).sqrt() * GRAVITY / speed.to_radians()
                };
                let most_lift = lift_coefficient(MOST_ALPHA_RADIANS);
                let spare_drag = thrust / wing_force - straight_drag(mach);
                let held_lift = (spare_drag.max(0.0) / INDUCED_DRAG).sqrt().min(most_lift);
                let level_lift = weight / wing_force;
                let level_drag = straight_drag(mach) + INDUCED_DRAG * level_lift * level_lift;

                Point {
                    mach,
                    instant_turn: turn(most_lift),
                    sustained_turn: turn(held_lift),
                    climb: (thrust - level_drag * wing_force) * speed / weight,
                }
            })
            .collect()
    }

    fn most(points: &[Point], of: impl Fn(&Point) -> f32) -> f32 {
        points.iter().map(of).fold(f32::MIN, f32::max)
    }

    #[test]
    fn flies_like_its_class() {
        let (low, middle, high) = (points(0.0), points(4_500.0), points(11_000.0));
        let top = |points: &[Point]| most(points, |point| if point.climb > 0.0 { point.mach } else { 0.0 });
        let at = |points: &[Point], mach: f32| points.iter().position(|point| point.mach >= mach).unwrap();

        // Dassault: 750 knots low down, which is Mach 1.13, and Mach 1.8 high up
        assert!((1.08..1.2).contains(&top(&low)), "{}", top(&low));
        assert!((1.6..1.95).contains(&top(&high)), "{}", top(&high));
        // F-16 at sea level and Mach 0.7: 21.7 degrees a second for as long as one likes
        let held = low[at(&low, 0.7)].sustained_turn;
        assert!((19.5..23.0).contains(&held), "{held}");
        // The same at 15,000 feet and Mach 0.8: 14 held, 20 for a moment
        let point = &middle[at(&middle, 0.8)];
        assert!((12.5..15.5).contains(&point.sustained_turn), "{}", point.sustained_turn);
        assert!((18.0..22.0).contains(&point.instant_turn), "{}", point.instant_turn);
        // Some 25 to 30 at its best, and about 300 metres a second straight up
        let best = most(&low, |point| point.instant_turn);
        assert!((25.0..30.0).contains(&best), "{best}");
        let climb = most(&low, |point| point.climb);
        assert!((270.0..340.0).contains(&climb), "{climb}");
    }
}
