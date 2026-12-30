//! What carries a jet on an airfield: three wheels on legs that give way, roll, brake and
//! steer. As long as the gear is in, or no airfield is below, nothing here does anything.
//! It is worked out anew at every step from where the jet is, so that nothing has to be
//! kept, sent or recorded beside it.
use crate::air::GRAVITY;
use crate::airfield::Airfield;
use crate::ground::Ground;
use crate::jet::{Controls, Jet};
use glam::Vec3;
use libm::{asinf, atanf, cosf, sinf, sqrtf, tanf};

/// From here on the legs are locked, and carry.
const OUT: f32 = 0.95;
/// Where the wheels meet the ground when the jet stands, in its own frame, as its model has
/// them: the nose wheel, then the left and the right one.
const FEET: [Vec3; 3] =
    [Vec3::new(0.0, -2.426, -6.35), Vec3::new(-1.44, -2.426, 2.55), Vec3::new(1.44, -2.426, 2.55)];
const WHEELBASE_METERS: f32 = 8.9;
/// How far behind the middle of its mass the main wheels bear it. That lies behind the middle
/// of the model, or no elevon could lift the nose.
const BEARS_BEHIND_METERS: f32 = 1.0;
/// Of its weight, what each of them bears when it stands.
const BEARS: [f32; 3] = [0.136, 0.432, 0.432];
/// What it weighs then, and how far the legs give way under that.
const STANDING_KILOGRAMS: f32 = 18_000.0;
const GIVES_WAY_METERS: [f32; 3] = [0.05, 0.15, 0.15];
/// How far they go in before they break: at some 8 m/s straight down.
const STROKE_METERS: f32 = 0.5;
/// How much of the bounce they take out.
const DAMPING_SHARE: f32 = 0.6;

/// Of what presses a wheel down, what it holds aside, and what it loses rolling.
const GRIP: f32 = 0.8;
const ROLLS_WITH: f32 = 0.015;
const BRAKES_WITH: f32 = 0.45;
/// And on grass.
const GRASS_GRIP: f32 = 0.5;
const GRASS_ROLLS_WITH: f32 = 0.06;
const GRASS_BRAKES_WITH: f32 = 0.3;
/// How far aside it goes before it holds all it can: metres a second, and of its speed.
const SLIPS_AT: f32 = 0.7;
const SLIPS_SHARE: f32 = 0.12;
/// Slower than this, brakes and tyres come to a stop softly.
const CREEPS_AT: f32 = 0.4;

/// How far the nose wheel turns, and how hard the jet may corner on it, m/s².
const MOST_STEER_RADIANS: f32 = 0.8;
const CORNERS_AT: f32 = 2.5;
/// A lever this near to its stop brakes, as nobody lands to roll on.
const IDLE_THROTTLE: f32 = 0.03;
/// How far a full stick lifts the nose before the jet leaves the ground.
const LIFTS_NOSE_RADIANS: f32 = 0.2;
const LIFTS_NOSE_GAIN: f32 = 2.0;
const LIFTS_NOSE_RATE: f32 = 0.3;
/// Of its weight, what the wheels bear when the flight computer goes by them alone.
const GOES_BY_WHEELS: f32 = 0.4;
/// Slower than this it stands.
const STANDS_AT: f32 = 1.0;

/// What must not touch the ground: the wings' tips, the tail and the nose.
const SCRAPES: [Vec3; 4] = [
    Vec3::new(-5.6, -0.2, 5.5),
    Vec3::new(5.6, -0.2, 5.5),
    Vec3::new(0.0, -0.6, 7.4),
    Vec3::new(0.0, -0.4, -7.6),
];

/// What the ground does to a jet that rolls on it.
#[derive(Clone, Copy, Debug)]
pub(crate) struct Rolling {
    /// Newtons
    pub force: Vec3,
    /// About the jet's own axes: right, up and back. Newton metres
    pub moment: Vec3,
    /// How far the flight computer goes by the wheels, from 0 to 1
    pub share: f32,
    /// How fast the pilot wants it to turn, about the same axes
    pub wanted: Vec3,
}

/// Where a jet with its gear out is over an airfield.
struct Field {
    airfield: &'static Airfield,
    ground: &'static Ground,
}

/// How far a wheel goes in and what holds it, on what it rolls on.
struct Surface {
    grip: f32,
    rolls_with: f32,
    brakes_with: f32,
}

fn surface(is_paved: bool) -> Surface {
    if is_paved {
        Surface { grip: GRIP, rolls_with: ROLLS_WITH, brakes_with: BRAKES_WITH }
    } else {
        Surface { grip: GRASS_GRIP, rolls_with: GRASS_ROLLS_WITH, brakes_with: GRASS_BRAKES_WITH }
    }
}

impl Field {
    /// None in flight, which is nearly always.
    fn under(jet: &Jet) -> Option<Self> {
        if jet.systems.gear < OUT {
            return None;
        }

        Airfield::at(jet.position).map(|airfield| Self { airfield, ground: Ground::get() })
    }

    /// How deep in the ground a place is, and in none where the sea is.
    fn depth(&self, place: Vec3) -> f32 {
        let height = self.ground.height(place.x, place.z);

        if height > 0.0 { height - place.y } else { f32::NEG_INFINITY }
    }

    /// The way up from the ground there.
    fn normal(&self, place: Vec3) -> Vec3 {
        let height = |east: f32, south: f32| self.ground.height(place.x + east, place.z + south);

        Vec3::new(height(-1.0, 0.0) - height(1.0, 0.0), 2.0, height(0.0, -1.0) - height(0.0, 1.0)).normalize()
    }

    fn is_paved(&self, place: Vec3) -> bool {
        self.airfield.is_paved(self.airfield.spot(place.x, place.z))
    }
}

/// The feet when nothing presses on them.
fn let_down() -> [Vec3; 3] {
    std::array::from_fn(|index| FEET[index] - Vec3::Y * GIVES_WAY_METERS[index])
}

/// Where what holds a wheel turns the jet.
fn borne_at(foot: Vec3) -> Vec3 {
    foot.with_z(foot.z.min(BEARS_BEHIND_METERS))
}

/// How far the nose wheel is turned to the right: less the faster it goes.
fn steered(controls: &Controls, speed: f32) -> f32 {
    let most = atanf(WHEELBASE_METERS * CORNERS_AT / (speed * speed).max(1.0)).min(MOST_STEER_RADIANS);

    // Who has no pedals leans the stick
    (controls.yaw + controls.roll).clamp(-1.0, 1.0) * most
}

/// What the wheels do to a jet with its gear out, if any of them touches an airfield.
pub(crate) fn roll(jet: &Jet, controls: &Controls, turning: Vec3, weight: f32) -> Option<Rolling> {
    let field = Field::under(jet)?;
    let normal = field.normal(jet.position);
    let steer = steered(controls, jet.velocity.length());
    let brake = if controls.throttle < IDLE_THROTTLE { 1.0 } else { controls.airbrake };
    let (mut force, mut moment, mut carried) = (Vec3::ZERO, Vec3::ZERO, 0.0);

    for (index, foot) in let_down().into_iter().enumerate() {
        let place = jet.position + jet.attitude * foot;
        let depth = field.depth(place) * normal.y;

        if depth <= 0.0 {
            continue;
        }

        let velocity = jet.velocity + jet.attitude * turning.cross(foot);
        let bears = BEARS[index] * STANDING_KILOGRAMS;
        let stiffness = bears * GRAVITY / GIVES_WAY_METERS[index];
        let damping = 2.0 * DAMPING_SHARE * sqrtf(stiffness * bears);
        let pressed = (stiffness * depth - damping * velocity.dot(normal)).max(0.0);

        let Surface { grip, rolls_with, brakes_with } = surface(field.is_paved(place));
        let turned = if index == 0 { steer } else { 0.0 };
        let ahead = jet.attitude * Vec3::new(sinf(turned), 0.0, -cosf(turned));
        let ahead = ahead.reject_from_normalized(normal).normalize_or_zero();
        let aside = ahead.cross(normal);
        let (rolling, slipping) = (velocity.dot(ahead), velocity.dot(aside));
        let held_back = rolls_with + if index == 0 { 0.0 } else { brakes_with * brake };
        let held = ahead * -held_back * (rolling / CREEPS_AT).clamp(-1.0, 1.0)
            - aside * grip * (slipping / (SLIPS_AT + SLIPS_SHARE * rolling.abs())).clamp(-1.0, 1.0);
        let pushed = normal * pressed + held.clamp_length_max(grip) * pressed;

        force += pushed;
        moment += borne_at(foot).cross(jet.attitude.inverse() * pushed);
        carried += pressed;
    }

    if carried <= 0.0 {
        return None;
    }

    let speed = jet.velocity.dot(jet.nose());
    let raised = asinf(jet.nose().dot(normal).clamp(-1.0, 1.0));
    let lifting = LIFTS_NOSE_GAIN * (controls.pitch.max(0.0) * LIFTS_NOSE_RADIANS - raised);

    Some(Rolling {
        force,
        moment,
        share: (carried / (GOES_BY_WHEELS * weight)).min(1.0),
        wanted: Vec3::new(
            lifting.clamp(-LIFTS_NOSE_RATE, LIFTS_NOSE_RATE),
            -speed * tanf(steer) / WHEELBASE_METERS,
            0.0,
        ),
    })
}

/// Whether it came down too hard, or on something else than its wheels.
pub(crate) fn has_crashed(jet: &Jet) -> bool {
    Field::under(jet).is_some_and(|field| {
        let is_deeper = |place: Vec3, meters: f32| field.depth(jet.position + jet.attitude * place) > meters;

        let_down().into_iter().any(|foot| is_deeper(foot, STROKE_METERS))
            || SCRAPES.into_iter().any(|place| is_deeper(place, 0.0))
    })
}

/// The airfield that a jet stands on, with its lever at idle.
pub(crate) fn parked_at(jet: &Jet, controls: &Controls) -> Option<&'static Airfield> {
    let field = Field::under(jet).filter(|_| {
        jet.velocity.length_squared() < STANDS_AT * STANDS_AT && controls.throttle < IDLE_THROTTLE
    })?;
    let is_down = let_down().into_iter().all(|foot| field.depth(jet.position + jet.attitude * foot) > 0.0);

    is_down.then_some(field.airfield)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::jet::Burden;
    use crate::loadout::Loadout;
    use crate::systems::Switches;
    use crate::wind::Breeze;
    use glam::Quat;

    const STEP: f32 = 1.0 / 60.0;

    fn burden() -> Burden {
        Loadout::default().burden(3_000.0)
    }

    /// So far along the runway from its first end, on its middle line and heading down it.
    fn over(airfield: &Airfield, along: f32, height: f32, speed: f32) -> Jet {
        let place = airfield.ends[0].place() + airfield.way() * along;
        let ahead = Vec3::new(airfield.way().x, 0.0, airfield.way().y);
        let ground = Ground::get().height(place.x, place.y);
        let turn = Quat::from_rotation_arc(Vec3::NEG_Z, ahead);
        let mut jet = Jet::new(Vec3::new(place.x, ground + height, place.y), turn, speed);
        jet.systems.gear = 1.0;

        jet
    }

    fn down(throttle: f32) -> Controls {
        Controls { throttle, switches: Switches::GEAR_DOWN, ..Controls::default() }
    }

    /// Flies until it has crashed or the time is over, and tells whether it is whole.
    fn go_on(jet: &mut Jet, controls: &Controls, seconds: f32) -> bool {
        (0..(seconds / STEP) as u32).all(|_| {
            jet.step(controls, &burden(), STEP);

            !has_crashed(jet)
        })
    }

    #[test]
    fn stands_still_on_every_airfield() {
        for airfield in Airfield::all() {
            let mut jet = over(airfield, 600.0, 2.5, 0.0);
            assert!(go_on(&mut jet, &down(0.0), 3.0));
            let place = jet.position;
            assert!(go_on(&mut jet, &down(0.0), 20.0));

            assert!(jet.position.distance(place) < 1.5, "{} {}", airfield.name, jet.position.distance(place));
            assert!(jet.nose().angle_between((jet.nose()).with_y(0.0)) < 0.04, "{jet:?}");
            assert!((jet.load_factor - 1.0).abs() < 0.05, "{jet:?}");
            assert_eq!(parked_at(&jet, &down(0.0)).map(|found| &found.name), Some(&airfield.name));
            assert!(parked_at(&jet, &down(0.5)).is_none());
        }
    }

    /// A wind from behind comes at a wing from nowhere it could fly: that is no stall.
    #[test]
    fn stands_in_any_wind_without_a_stall() {
        for turned in 0..8 {
            let mut jet = over(&Airfield::all()[0], 600.0, 2.5, 0.0);
            let way = Quat::from_rotation_y(turned as f32 * std::f32::consts::FRAC_PI_4);
            let breeze = Breeze { wind: way * Vec3::new(0.0, 0.3, -13.0), ..Breeze::default() };

            for step in 0..60 * 10 {
                jet.step_in(&breeze, &down(0.0), &burden(), STEP);
                assert!(!has_crashed(&jet));
                assert!(step < 180 || jet.angle_of_attack_radians.abs() < 0.02, "{turned} {jet:?}");
            }
            assert!(jet.velocity.length() < 0.5, "{turned} {jet:?}");
        }
    }

    #[test]
    fn bears_a_hard_landing_and_breaks_at_a_harder_one() {
        let lands_at = |sinks: f32| {
            let mut jet = over(&Airfield::all()[0], 600.0, 4.0, 75.0);
            jet.velocity.y = -sinks;
            jet.attitude *= Quat::from_rotation_x(0.12);

            go_on(&mut jet, &down(0.0), 3.0)
        };

        assert!(lands_at(6.0) && !lands_at(11.0));
    }

    #[test]
    fn takes_off_by_a_pull_and_folds_its_wheels() {
        for airfield in Airfield::all() {
            for pull in [0.3, 1.0] {
                let mut jet = over(airfield, 100.0, 2.42, 0.0);
                assert!(go_on(&mut jet, &down(1.0), 6.0));
                let (mut rolled, mut speed) = (0.0, 0.0);
                while roll(&jet, &down(1.0), Vec3::ZERO, 2e5).is_some() {
                    let is_fast = jet.velocity.length() > 70.0;
                    let controls = Controls { pitch: if is_fast { pull } else { 0.0 }, ..down(1.0) };
                    assert!(go_on(&mut jet, &controls, STEP * 1.5), "{} {jet:?}", airfield.name);
                    rolled += jet.velocity.length() * STEP;
                    speed = jet.velocity.length();
                }
                assert!(go_on(&mut jet, &Controls { pitch: 0.2, ..down(1.0) }, 3.0), "{jet:?}");
                assert!(rolled < 1_500.0, "{} {rolled} m, {speed} m/s", airfield.name);
                let up = Controls { switches: Switches::default(), throttle: 1.0, ..Controls::default() };
                assert!(go_on(&mut jet, &up, 5.0));
                assert_eq!(jet.systems.gear, 0.0);
            }
        }
    }

    #[test]
    fn lands_without_a_flare_and_stops_on_the_runway() {
        for airfield in Airfield::all() {
            let mut jet = over(airfield, -400.0, 28.0, 85.0);
            jet.velocity.y = -3.5;

            for step in 0..60 * 45 {
                let throttle = if jet.velocity.length() < 78.0 && step < 600 { 0.5 } else { 0.0 };
                assert!(go_on(&mut jet, &down(throttle), STEP * 1.5), "{} {jet:?}", airfield.name);
            }
            assert!(parked_at(&jet, &down(0.0)).is_some());
        }
    }

    #[test]
    fn steers_to_the_right_by_either_foot_or_hand() {
        for controls in [Controls { yaw: 1.0, ..down(0.3) }, Controls { roll: 1.0, ..down(0.3) }] {
            let airfield = &Airfield::all()[0];
            let mut jet = over(airfield, 600.0, 2.42, 8.0);
            let right = jet.attitude * Vec3::X;
            assert!(go_on(&mut jet, &controls, 4.0), "{jet:?}");

            assert!(jet.nose().dot(right) > 0.4, "{jet:?}");
            assert!((jet.attitude * Vec3::X).y.abs() < 0.1, "{jet:?}");
        }
    }

    #[test]
    fn carries_nothing_without_its_gear_or_off_an_airfield() {
        let airfield = &Airfield::all()[0];
        let mut jet = over(airfield, 600.0, 2.0, 60.0);
        jet.systems.gear = 0.5;
        assert!(roll(&jet, &down(0.0), Vec3::ZERO, 2e5).is_none(), "half out");

        let mut jet = over(airfield, 600.0, 2.0, 60.0);
        jet.position.x += 3_000.0;
        jet.position.y = Ground::get().height(jet.position.x, jet.position.z) + 2.0;
        assert!(roll(&jet, &down(0.0), Vec3::ZERO, 2e5).is_none(), "in the fields");
    }

    #[test]
    fn a_wing_that_scrapes_is_a_crash() {
        let mut jet = over(&Airfield::all()[0], 600.0, 2.42, 60.0);
        assert!(!has_crashed(&jet));
        jet.attitude *= Quat::from_rotation_z(-0.6);
        assert!(has_crashed(&jet));
    }
}
